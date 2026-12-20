import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabase, getGlobalRestaurantId, setGlobalRestaurantId } from '../api/supabase';
import { COMMERCE_API_BASE } from '../pos/config';
import { resolveCommerceBranchLink } from '../pos/services/branchMapping';
import type { CommerceBranchLink } from '../pos/types/commerce';
import { usePosShift } from '../pos/hooks/usePosShift';
import {
  fetchPosCatalog,
  type PosProduct,
  type PosCategory
} from '../pos/services/posCatalogService';
import {
  fetchPosScreens,
  TILE_COLORS,
  calculateDynamicGrid,
  getGridButtonDensity
} from '../pos/services/posScreenService';
import type { PosScreen, PosScreenButton } from '../pos/types/posScreen';
import { enqueueSyncTask, executeHoldSyncNow } from '../pos/services/posBackgroundSyncService';
import {
  createDirectOrder,
  updateDirectOrderStatus,
  fetchOrderWithItems
} from '../pos/services/posOrderService';
import {
  buildPreparationPrintJobs,
  buildMainBillPrintJob,
  dispatchPhysicalPrintJobs,
  isCourseHoldItem
} from '../pos/services/ticketRoutingService';
import {
  hasPosPermission,
  loadRestaurantRolePermissions,
  normalizePosRole
} from '../pos/services/posPermissionService';
import {
  PosSupervisorAuthModal,
  type SupervisorAuthRequest
} from '../pos/components/PosSupervisorAuthModal';
import {
  TablesScreen,
  requestBill,
  loadFloorState,
  closeTableSession,
  type PosTable
} from '../pos/tables';
import { ThermalReceiptPreviewModal, type ThermalReceiptData } from '../pos/components/ThermalReceiptPreviewModal';
import { useRestaurantTheme } from '../pos/theme/useRestaurantTheme';
import PosPinScreen from '../pos/components/PosPinScreen';
import { TableTransferModal } from '../pos/components/TableTransferModal';
import { WaiterHandoverModal } from '../pos/components/WaiterHandoverModal';
import { PosModifierModal, partitionCustomizations } from '../pos/components/PosModifierModal';
import { usePos86, type Pos86Item } from '../pos/hooks/usePos86';
import { Pos86Modal } from '../pos/components/Pos86Modal';
import PosProductDetailsModal from '../pos/components/PosProductDetailsModal';
import { useLongPress } from '../pos/hooks/useLongPress';
import { KNOWN_CONCEPT_PROFILES, posWorkspaceService } from '../pos/services/posWorkspaceService';
import {
  Utensils,
  Lock,
  LogOut,
  ArrowLeft,
  Send,
  Flame,
  Receipt,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Layers,
  Edit3,
  X,
  Maximize,
  Minimize,
  ChevronLeft,
  ChevronUp,
  ChevronDown,
  MoveRight,
  Smartphone,
  Loader2,
  RotateCcw,
  Search,
  ArrowRightLeft
} from 'lucide-react';
import { PwaInstallModal } from '../pos/components/PwaInstallModal';
import { ProductSearchModal } from '../pos/components/ProductSearchModal';
import { StaffMealEmployeeModal } from '../pos/components/StaffMealEmployeeModal';
import {
  isStaffMealProduct,
  hasStaffMealItems,
  type StaffMealEmployee
} from '../pos/services/staffMealService';

const safeTimeoutSignal = (ms: number) => typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined;

interface PosWaiterScreenProps {
  user: any;
  onExit?: () => void;
}

interface TicketItem {
  line_item_id: string;
  order_item_id?: string | number;
  product_id: string | number;
  name: string;
  unit_price: number;
  qty: number;
  originalQty?: number;
  selectedCustomizations?: any[];
  note?: string;
  isHoldSeparator?: boolean;
  isOrdered?: boolean;
  item_added_by?: string;
  item_added_by_id?: string;
  concept_id?: string;
  category_name?: string;
  is_staff_meal?: boolean;
}

interface ActiveTableContext {
  orderId: number | string | null;
  tableCode: string;
  sessionId: string | null;
  guestCount: number;
  waiterName: string;
  waiterId?: string;
  tableId?: string | null;
  isNewlyCreated?: boolean;
  isExistingOccupied?: boolean;
  conceptId?: string | null;
}

export default function PosWaiterScreen({ user: initialUser, onExit }: PosWaiterScreenProps) {
  const { primaryColor, primaryHover, primaryText } = useRestaurantTheme();

  // Current active staff user on the tablet
  const [currentUser, setCurrentUser] = useState<any>(initialUser);

  // View state: 'floor' | 'ticket' & Active Table Context (declared at top to prevent TDZ ReferenceError)
  const [view, setView] = useState<'floor' | 'ticket'>('floor');
  const [activeTableContext, setActiveTableContext] = useState<ActiveTableContext | null>(null);

  // Staff Meal special process state (mandatory employee selection + Credit only)
  const [selectedStaffMealEmployee, setSelectedStaffMealEmployee] = useState<StaffMealEmployee | null>(null);
  const [isStaffMealModalOpen, setIsStaffMealModalOpen] = useState<boolean>(false);
  const [pendingStaffMealProduct, setPendingStaffMealProduct] = useState<any>(null);

  // Tablet Lock Screen state (Fast Handover between servers)
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem('flow_pos_locked') === 'true';
    } catch {
      return false;
    }
  });

  // Full Screen API state
  const [isFullscreen, setIsFullscreen] = useState(false);

  // PWA Install Prompt State
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && (window as any).deferredPwaPrompt) {
      setDeferredInstallPrompt((window as any).deferredPwaPrompt);
    }
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      (window as any).deferredPwaPrompt = e;
      setDeferredInstallPrompt(e);
    };
    const handlePwaReady = (e: any) => {
      setDeferredInstallPrompt(e.detail || (window as any).deferredPwaPrompt);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('flow:pwa_install_ready', handlePwaReady);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('flow:pwa_install_ready', handlePwaReady);
    };
  }, []);

  // Dynamic Orientation Detection (adapts layout when tablet is vertical vs horizontal)
  const [isPortrait, setIsPortrait] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerHeight > window.innerWidth;
  });

  useEffect(() => {
    const handleOrientationOrResize = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    window.addEventListener('resize', handleOrientationOrResize);
    window.addEventListener('orientationchange', handleOrientationOrResize);
    return () => {
      window.removeEventListener('resize', handleOrientationOrResize);
      window.removeEventListener('orientationchange', handleOrientationOrResize);
    };
  }, []);

  useEffect(() => {
    const handleFsChange = () => {
      const doc = document as any;
      const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement || doc.webkitCurrentFullScreenElement;
      setIsFullscreen(Boolean(fsEl));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, []);

  // FLOW Branch Mapping State
  const [commerceBranchLink, setCommerceBranchLink] = useState<CommerceBranchLink | null>(null);
  const [previewProduct, setPreviewProduct] = useState<{ product: PosProduct; isUnavailable: boolean } | null>(null);
  const productLongPress = useLongPress<{ product: PosProduct; isUnavailable: boolean }>({
    onLongPress: (entry) => setPreviewProduct(entry),
    delay: 450,
  });

  useEffect(() => {
    let cancelled = false;
    async function resolveBranch() {
      const candidateBranch =
        currentUser?.branch ||
        localStorage.getItem('flow_pos_selected_branch') ||
        'Badaro';
      const { link } = await resolveCommerceBranchLink(candidateBranch, 'ovrload');
      if (!cancelled && link) {
        setCommerceBranchLink(link);
      }
    }
    resolveBranch();
    return () => { cancelled = true; };
  }, [currentUser]);

  // Branch & Restaurant Context (Unified with PosTerminalScreen)
  const restaurantId = useMemo(() => {
    return (
      commerceBranchLink?.restaurant_id ||
      currentUser?.restaurant_id ||
      getGlobalRestaurantId() ||
      localStorage.getItem('flow_pos_selected_restaurant') ||
      '79256f11-a9f8-4fec-901d-69baf929762d'
    );
  }, [commerceBranchLink, currentUser]);

  const branchId = useMemo(() => {
    return (
      commerceBranchLink?.flow_branch_id ||
      currentUser?.branch_id ||
      import.meta.env.VITE_DEFAULT_BRANCH_ID ||
      '9c214659-9cc7-4f33-b115-cbbb8a823a94'
    );
  }, [commerceBranchLink, currentUser]);

  const externalBranchId = useMemo(() => {
    return String(commerceBranchLink?.external_branch_id || '1');
  }, [commerceBranchLink]);

  const branchName = useMemo(() => {
    const raw = commerceBranchLink?.flow_branch_name || currentUser?.branch || localStorage.getItem('flow_pos_selected_branch') || 'Badaro';
    if (!raw || raw.toLowerCase() === 'all' || raw.toLowerCase() === 'main branch') return 'Badaro';
    return raw;
  }, [commerceBranchLink, currentUser]);

  // FLOW Shift Cash State & Bridge
  const { activeShift, isShiftOpen, isOverdueShift } = usePosShift(
    branchName,
    currentUser?.name || 'Waiter',
    undefined, // Waiters inherit the branch's active open shift
    branchId,
    restaurantId
  );

  // Active Concept Context (Unified with PosTerminalScreen)
  const activeConceptId = useMemo(() => {
    if (activeTableContext?.conceptId) return activeTableContext.conceptId;
    try {
      const ws = posWorkspaceService.getInitialWorkspaceState(currentUser);
      if (ws?.activeConcept?.id) return ws.activeConcept.id;
    } catch {}
    try {
      const raw = currentUser?.concept_id || currentUser?.concept;
      if (raw) {
        const found = Object.values(KNOWN_CONCEPT_PROFILES).find(
          c => c.id === raw ||
               c.code.toUpperCase() === String(raw).toUpperCase() ||
               c.name.toUpperCase() === String(raw).toUpperCase() ||
               c.receipt_prefix.toUpperCase() === String(raw).toUpperCase()
        );
        if (found) return found.id;
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)) {
          return raw;
        }
      }
      const savedState = localStorage.getItem('flow_pos_terminal_state');
      if (savedState) {
        const parsed = JSON.parse(savedState);
        if (parsed.activeConcept?.id) return parsed.activeConcept.id;
      }
    } catch {}
    return '00000000-0000-0000-0000-000000000001';
  }, [currentUser, activeTableContext?.conceptId]);

  // FLOW 86 Dynamic Availability Hook
  const { isProduct86d, isCustomization86d, active86Items = [], refetch86 } = usePos86(branchName, activeConceptId);
  const [is86ModalOpen, setIs86ModalOpen] = useState(false);

  // Load custom role permissions
  useEffect(() => {
    if (restaurantId) {
      setGlobalRestaurantId(restaurantId);
      loadRestaurantRolePermissions(restaurantId).catch(() => {});
    }
  }, [restaurantId]);



  // Catalog & Screens State (matching POS Terminal matrix)
  const [categories, setCategories] = useState<PosCategory[]>([]);
  const [products, setProducts] = useState<PosProduct[]>([]);

  // Merge 86 items from menu_86 records AND any catalog products marked Unavailable
  const combined86Items: Pos86Item[] = useMemo(() => {
    const list: Pos86Item[] = [...active86Items];
    const knownNames = new Set(active86Items.map(i => (i.name || '').toLowerCase().trim()));
    (products || []).forEach((p: any) => {
      const pStatus = String((p as any).status || '').toLowerCase();
      const isUnavail = pStatus === 'unavailable today' || pStatus === '86' || pStatus === 'unavailable' || pStatus === 'out_of_stock' || (p as any).is_available === false;
      if (isUnavail) {
        const pName = (p.name || '').trim();
        if (pName && !knownNames.has(pName.toLowerCase())) {
          list.push({
            name: pName,
            type: 'menu',
            department: 'Kitchen'
          });
          knownNames.add(pName.toLowerCase());
        }
      }
    });
    return list;
  }, [active86Items, products]);
  const [posScreens, setPosScreens] = useState<PosScreen[]>([]);
  const [currentScreenId, setCurrentScreenId] = useState<string>('root');
  const [screenStack, setScreenStack] = useState<string[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);

  // Table Ticket Items
  const [ticketItems, setTicketItems] = useState<TicketItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Detect whether the active ticket contains any Staff Meal category item
  const hasStaffMealItem = useMemo(
    () => hasStaffMealItems(ticketItems, products, categories),
    [ticketItems, products, categories]
  );

  // Clear selected employee when all Staff Meal items are removed from the ticket
  useEffect(() => {
    if (!hasStaffMealItem && selectedStaffMealEmployee) {
      setSelectedStaffMealEmployee(null);
    }
  }, [hasStaffMealItem, selectedStaffMealEmployee]);

  // Inline +/- stepper editor state for quantity
  const [activeQtyEditorLineId, setActiveQtyEditorLineId] = useState<string | null>(null);
  const [isTableLoading, setIsTableLoading] = useState(false);

  // Supervisor Authorization Modal State
  const [supervisorAuthRequest, setSupervisorAuthRequest] = useState<SupervisorAuthRequest | null>(null);

  // Table Transfer Modal State
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  // Waiter Shift Handover Modal State
  const [isHandoverModalOpen, setIsHandoverModalOpen] = useState(false);
  const [floorTables, setFloorTables] = useState<PosTable[]>([]);

  // Thermal Receipt Preview Modal State
  const [receiptPreviewData, setReceiptPreviewData] = useState<ThermalReceiptData | null>(null);
  const [isReceiptPreviewOpen, setIsReceiptPreviewOpen] = useState(false);

  // Item modifier / customization modal state
  const [isModifierModalOpen, setIsModifierModalOpen] = useState(false);
  const [modifyingProduct, setModifyingProduct] = useState<any | null>(null);
  const [modifyingItemIndex, setModifyingItemIndex] = useState<number | null>(null);

  // Full Menu Product Search Modal State
  const [isProductSearchModalOpen, setIsProductSearchModalOpen] = useState(false);

  // Toast / Banner notice
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  const showNotification = useCallback((message: string, type: 'success' | 'info' | 'error' = 'info') => {
    setNotification({ message, type });
    setTimeout(() => {
      setNotification(prev => (prev?.message === message ? null : prev));
    }, 3500);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isStandalone = (window.navigator as any).standalone || window.matchMedia('(display-mode: standalone)').matches;

      if (isIOS) {
        if (isStandalone) {
          showNotification("You are already in full screen standalone mode!", "success");
          return;
        }
        alert(
          "📱 iPad Full Screen Mode:\n\n" +
          "Apple restricts third-party browsers (Chrome, Edge) from entering full screen directly.\n\n" +
          "To get permanent 100% full screen without address bars or tabs:\n" +
          "1. Open this POS link in Safari\n" +
          "2. Tap the Share button (square with arrow ↑ at top right)\n" +
          "3. Tap 'Add to Home Screen'\n\n" +
          "Tap the new FLOW POS icon from your iPad Home Screen to run in full kiosk mode!"
        );
        return;
      }

      const doc = document as any;
      const el = document.documentElement as any;
      const currentFs = doc.fullscreenElement || doc.webkitFullscreenElement || doc.webkitCurrentFullScreenElement;

      if (!currentFs) {
        if (typeof el.requestFullscreen === 'function') {
          await el.requestFullscreen().catch(() => {});
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          el.webkitRequestFullscreen();
        } else if (typeof el.webkitRequestFullScreen === 'function') {
          el.webkitRequestFullScreen();
        } else {
          showNotification(
            "💡 Fullscreen is not supported by this browser. Use Safari 'Add to Home Screen' for full screen.",
            'info'
          );
        }
      } else {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen().catch(() => {});
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          doc.webkitExitFullscreen();
        } else if (typeof doc.webkitCancelFullScreen === 'function') {
          doc.webkitCancelFullScreen();
        }
      }
    } catch (e) {
      console.warn('Fullscreen toggle failed:', e);
      showNotification(
        "💡 Fullscreen toggle not supported on this browser.",
        'info'
      );
    }
  }, [showNotification]);

  // Fetch Floor Tables for Transfer destination picking
  const refreshFloorTablesList = useCallback(async () => {
    if (!branchId) return;
    try {
      const res = await loadFloorState(branchId);
      if (res?.tables) {
        setFloorTables(res.tables);
      }
    } catch (e) {
      console.warn('Could not load floor tables:', e);
    }
  }, [branchId]);

  // Fetch Catalog & Screen Layout
  useEffect(() => {
    let mounted = true;
    const loadCatalogAndScreens = async () => {
      try {
        setCatalogLoading(true);
        const data = await fetchPosCatalog(restaurantId, branchId);
        const screens = await fetchPosScreens(restaurantId, data.categories || [], data.products || []);
        if (mounted) {
          setCategories(data.categories || []);
          setProducts(data.products || []);
          setPosScreens(screens || []);
          const root = (screens || []).find(s => s.isRoot) || screens?.[0];
          if (root) setCurrentScreenId(root.id);
        }
      } catch (err) {
        console.warn('Failed to load POS catalog and screens:', err);
      } finally {
        if (mounted) setCatalogLoading(false);
      }
    };
    loadCatalogAndScreens();
    return () => {
      mounted = false;
    };
  }, [restaurantId, branchId]);

  // Screen Matrix Helpers (same as POS)
  const activePosScreen = useMemo(() => {
    if (!posScreens || posScreens.length === 0) return null;
    return posScreens.find(s => s.id === currentScreenId) || posScreens.find(s => s.isRoot) || posScreens[0];
  }, [posScreens, currentScreenId]);

  const activeGridConfig = useMemo(() => {
    const btnCount = activePosScreen?.buttons?.length || 0;

    if (isPortrait) {
      // In Vertical (Portrait) Tablet Orientation:
      // Limit to 2 or 3 columns so buttons remain wide enough for dish titles.
      let cols = 3;
      if (btnCount <= 6) cols = 2;
      else if (btnCount <= 12) cols = 3;
      else cols = 3;

      const rows = Math.ceil(btnCount / cols) || 1;
      return { cols, rows, totalSlots: cols * rows };
    }

    // In Horizontal (Landscape) Orientation:
    return calculateDynamicGrid(
      btnCount,
      activePosScreen?.gridCols,
      activePosScreen?.gridRows
    );
  }, [activePosScreen, isPortrait]);

  const activeGridDensity = useMemo(() => {
    if (isPortrait) {
      // Portrait density: compact padding, controlled font size so text never overflows
      return {
        padding: 'p-2',
        fontSize: 'text-xs sm:text-sm font-black',
        minHeight: 'min-h-[64px]',
        gap: '0.45rem'
      };
    }

    if (activeGridConfig.cols >= 6) {
      return {
        padding: 'p-2',
        fontSize: 'text-xs md:text-sm font-black',
        minHeight: 'min-h-[64px]',
        gap: '0.45rem'
      };
    }
    if (activeGridConfig.cols >= 5) {
      return {
        padding: 'p-2.5',
        fontSize: 'text-sm md:text-base font-black',
        minHeight: 'min-h-[74px]',
        gap: '0.55rem'
      };
    }
    return {
      padding: 'p-3',
      fontSize: 'text-sm md:text-base font-black',
      minHeight: 'min-h-[82px]',
      gap: '0.65rem'
    };
  }, [activeGridConfig, isPortrait]);

  const handleNavigateToSubscreen = (targetScreenId?: string) => {
    if (!targetScreenId) return;
    setScreenStack(prev => [...prev, currentScreenId]);
    setCurrentScreenId(targetScreenId);
  };

  const handleNavigateBack = () => {
    if (screenStack.length === 0) return;
    const prev = [...screenStack];
    const target = prev.pop();
    setScreenStack(prev);
    if (target) setCurrentScreenId(target);
  };

  // Manager check for Waiter App
  const isCurrentUserManager = useMemo(() => {
    const role = (currentUser?.role || '').toLowerCase();
    return (
      role === 'manager' ||
      role === 'admin' ||
      role === 'administrator' ||
      role === 'superadmin' ||
      role === 'owner' ||
      role === 'floor_supervisor' ||
      Boolean(currentUser?.is_manager) ||
      Boolean(currentUser?.is_admin) ||
      hasPosPermission(currentUser, 'authorize_restricted_action') ||
      hasPosPermission(currentUser, 'override_order_restrictions')
    );
  }, [currentUser]);

  const isTableOwnedByOther = useCallback((waiterName?: string | null) => {
    if (!waiterName) return false;
    const cleanWaiter = waiterName.toLowerCase().trim();
    if (['cashier', 'staff', 'unassigned', ''].includes(cleanWaiter)) return false;
    const currentName = (currentUser?.name || '').toLowerCase().trim();
    return cleanWaiter !== currentName;
  }, [currentUser]);

  // Check if active table belongs to someone else
  const isOtherWaiterTable = useMemo(() => {
    if (!activeTableContext) return false;
    return isTableOwnedByOther(activeTableContext.waiterName);
  }, [activeTableContext, isTableOwnedByOther]);

  const isReadOnlyTable = Boolean(isOtherWaiterTable && !isCurrentUserManager);

  // ─────────────────────────────────────────────────────────────
  // Action Handlers
  // ─────────────────────────────────────────────────────────────

  // Table Selection from Floor Plan
  const handleOpenTableOrder = async (
    orderId: number | null,
    tableCode: string,
    sessionId?: string,
    guestCount?: number,
    waiterName?: string,
    tableId?: string,
    isNewlyCreated?: boolean
  ) => {
    // Allow opening another waiter's table in READ-ONLY mode so the waiter can
    // view the basket and print the bill/receipt, while edit/add/transfer remain blocked.
    const tableCtx: ActiveTableContext = {
      orderId: orderId || null,
      tableCode,
      sessionId: sessionId || null,
      guestCount: guestCount || 1,
      waiterName: waiterName || currentUser?.name || 'Waiter',
      tableId: tableId || null,
      isNewlyCreated: Boolean(isNewlyCreated),
      isExistingOccupied: Boolean(orderId)
    };

    setActiveTableContext(tableCtx);
    setTicketItems([]);
    setSelectedStaffMealEmployee(null);
    setView('ticket');
    setIsTableLoading(Boolean(orderId || !isNewlyCreated));

    // Reset screen navigation to root
    const root = posScreens.find(s => s.isRoot) || posScreens[0];
    if (root) {
      setScreenStack([]);
      setCurrentScreenId(root.id);
    }

    // Load existing items if occupied or active order exists
    try {
      const ord = await fetchOrderWithItems(orderId, tableCode, restaurantId);

      if (ord) {
        let ctxChanged = false;
        if (ord.id && !tableCtx.orderId) {
          tableCtx.orderId = ord.id;
          tableCtx.isExistingOccupied = true;
          ctxChanged = true;
        }
        if (ord.concept_id && !tableCtx.conceptId) {
          tableCtx.conceptId = ord.concept_id;
          ctxChanged = true;
        }
        const ordWaiter = (ord.waiter_name || ord.waiter_reference || '').trim();
        if (ordWaiter && !['cashier', 'staff', 'unassigned', 'waiter'].includes(ordWaiter.toLowerCase())) {
          if (tableCtx.waiterName !== ordWaiter) {
            tableCtx.waiterName = ordWaiter;
            ctxChanged = true;
          }
        }
        if (ctxChanged) {
          setActiveTableContext({ ...tableCtx });
        }
        const rawItems = ord.items || ord.pos_order_items || [];
        const mapped: TicketItem[] = rawItems.map((i: any) => {
            const rawName = String(i.product_name || i.name || '').trim();
            const isHold =
              Boolean(i.isHoldSeparator) ||
              String(i.product_id || '').startsWith('hold_') ||
              rawName.toUpperCase() === 'HOLD' ||
              rawName.toUpperCase().includes('HOLD FOR NEXT COURSE') ||
              rawName.toUpperCase() === '--- HOLD ---';

            const itemQty = Number(i.quantity || i.qty) || 1;
            return {
              line_item_id: i.line_item_id || String(i.id || Math.random()),
              order_item_id: i.id,
              product_id: isHold ? (i.product_id || 'hold_separator_' + Date.now()) : (i.product_id || i.id),
              name: isHold ? 'HOLD' : (i.product_name || i.name),
              unit_price: isHold ? 0 : (Number(i.unit_price) || 0),
              qty: itemQty,
              originalQty: !isHold ? itemQty : 0,
              selectedCustomizations: i.customizations || [],
              note: i.comment || i.note || '',
              isHoldSeparator: isHold,
              isOrdered: !isHold,
              item_added_by: i.item_added_by || ord.waiter_reference || 'Waiter',
              item_added_by_id: i.item_added_by_id || null
            };
          });
          setTicketItems(mapped);
          const existingCustName = String(ord.customer_name || '').trim();
          const isGenericCust =
            !existingCustName ||
            existingCustName.toLowerCase().startsWith('table ') ||
            ['direct order', 'walk-in', 'walk in', 'guest', 'pickup customer'].includes(existingCustName.toLowerCase());
          if (!isGenericCust && hasStaffMealItems(mapped, products, categories)) {
            setSelectedStaffMealEmployee({
              id: `existing-${existingCustName.toLowerCase()}`,
              name: existingCustName,
              phone: ord.customer_phone || null,
              source: 'employees',
            });
          }
        }
      } catch (err) {
        console.error('Failed to load table items:', err);
        showNotification('Failed to load table items.', 'error');
      } finally {
        setIsTableLoading(false);
      }
    };

  // Cancel Current Table Operation & Return to Floor Plan
  const handleCancelTableOperation = async () => {
    const unsavedItems = ticketItems.filter(i => !i.isOrdered && !i.isHoldSeparator);
    if (unsavedItems.length > 0) {
      if (!window.confirm('Discard unsaved items and cancel this table operation?')) {
        return;
      }
    }

    if (activeTableContext?.isNewlyCreated && activeTableContext?.sessionId && !activeTableContext?.isExistingOccupied) {
      try {
        await closeTableSession(activeTableContext.sessionId);
      } catch (e) {
        console.warn('Could not release empty table session:', e);
      }
    }

    setView('floor');
    setActiveTableContext(null);
    setTicketItems([]);
    setSelectedStaffMealEmployee(null);
    refreshFloorTablesList().catch(() => {});
  };

  // Add Item to Ticket (triggered from touch matrix button)
  const handleTouchButtonPress = (btn: PosScreenButton) => {
    if (btn.type === 'screen') {
      handleNavigateToSubscreen(btn.targetScreenId);
    } else {
      const prod = products.find(p => String(p.id) === String(btn.productId)) ||
                   products.find(p => (p.name || '').trim().toLowerCase() === (btn.label || '').trim().toLowerCase());
      const is86d = prod ? isProduct86d(prod) : (isProduct86d(btn.productId) || isProduct86d(btn.label));
      if (!prod || (prod as any).is_active === false || ['deleted', 'archived', 'unavailable', 'unavailable today', 'out_of_stock'].includes(String((prod as any).status || '').toLowerCase()) || is86d) {
        showNotification(`⚠️ "${btn.label}" is currently unavailable.`, 'error');
        return;
      }
      handleAddItem(prod);
    }
  };

  const handleAddItem = (product: PosProduct | { id: any; name: string; unit_price_usd: number; customizations?: any[] }) => {
    const is86d = isProduct86d(product);
    if (!product || (product as any).is_active === false || ['deleted', 'archived', 'unavailable', 'unavailable today', 'out_of_stock'].includes(String((product as any).status || '').toLowerCase()) || is86d) {
      showNotification(`⚠️ This product is currently unavailable.`, 'error');
      return;
    }
    if (isOtherWaiterTable && !isCurrentUserManager) {
      showNotification(`🔒 Table ${activeTableContext?.tableCode} belongs to ${activeTableContext?.waiterName}. You can only edit tables you created.`, 'error');
      return;
    }

    // Staff Meal gate: employee MUST be selected before adding any Staff item to the basket
    if (isStaffMealProduct(product, categories, activePosScreen?.name) && !selectedStaffMealEmployee) {
      setPendingStaffMealProduct(product);
      setIsStaffMealModalOpen(true);
      return;
    }

    triggerAddItemOrModifier(product);
  };

  const triggerAddItemOrModifier = (product: PosProduct | { id: any; name: string; unit_price_usd: number; customizations?: any[] }) => {
    // If product has modifier groups, open the Modifier Modal immediately
    if (product.customizations && product.customizations.length > 0) {
      setModifyingProduct(product);
      setModifyingItemIndex(null);
      setIsModifierModalOpen(true);
      return;
    }

    // Direct add or increment if no modifiers
    doAddItem(product);
  };

  const doAddItem = (product: PosProduct | { id: any; name: string; unit_price_usd: number }) => {
    const isStaffMeal = isStaffMealProduct(product, categories, activePosScreen?.name);
    // If user clicks on product menu again, it increments qty!
    const existingIndex = ticketItems.findIndex(
      it => !it.isOrdered && !it.isHoldSeparator && String(it.product_id) === String(product.id) && !it.note
    );

    if (existingIndex > -1) {
      const updated = [...ticketItems];
      updated[existingIndex].qty += 1;
      setTicketItems(updated);
    } else {
      const newLineId = 'line-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
      const finalPrice = typeof (product as any).price === 'number' && (product as any).price > 0
        ? (product as any).price
        : (typeof product.unit_price_usd === 'number' && !isNaN(product.unit_price_usd) ? product.unit_price_usd : 0);
      const newItem: TicketItem = {
        line_item_id: newLineId,
        product_id: product.id,
        name: product.name,
        unit_price: finalPrice,
        qty: 1,
        selectedCustomizations: [],
        note: '',
        isOrdered: false,
        item_added_by: currentUser?.name || 'Waiter',
        item_added_by_id: currentUser?.id || null,
        category_name: (product as any).category_name,
        is_staff_meal: isStaffMeal
      };
      setTicketItems(prev => [...prev, newItem]);
    }

    if (isStaffMeal && !selectedStaffMealEmployee) {
      setIsStaffMealModalOpen(true);
    }
  };

  // Add Hold / Course Break separator
  const handleAddHoldSeparator = () => {
    if (isReadOnlyTable) {
      showNotification(`🔒 Table ${activeTableContext?.tableCode} belongs to ${activeTableContext?.waiterName}. Read-only mode.`, 'error');
      return;
    }
    if (ticketItems.length === 0) {
      showNotification('Add course items before adding a course break.', 'error');
      return;
    }

    const lastItem = ticketItems[ticketItems.length - 1];
    if (lastItem?.isHoldSeparator) {
      showNotification('A Hold break is already placed at this position.', 'error');
      return;
    }

    const holdLine: TicketItem = {
      line_item_id: 'hold_' + Date.now(),
      product_id: 'hold_separator_' + Date.now(),
      name: 'HOLD',
      unit_price: 0,
      qty: 1,
      isHoldSeparator: true,
      note: 'Kitchen waits for fire',
      isOrdered: false
    };

    setTicketItems(prev => [...prev, holdLine]);
  };

  // Remove item from basket
  const handleRemoveItem = (index: number) => {
    const item = ticketItems[index];
    if (!item) return;

    if (isOtherWaiterTable && !isCurrentUserManager) {
      showNotification(`🔒 Table ${activeTableContext?.tableCode} belongs to ${activeTableContext?.waiterName}. You can only edit tables you created.`, 'error');
      return;
    }

    if (item.isHoldSeparator) {
      setTicketItems(prev => prev.filter((_, i) => i !== index));
      return;
    }

    const originalQty = Number(item.originalQty !== undefined ? item.originalQty : (item.isOrdered && activeTableContext?.orderId ? item.qty : 0));

    // Ordered items cannot be deleted from the waiter app!
    if (item.isOrdered && activeTableContext?.orderId && originalQty > 0) {
      showNotification('⚠️ Ordered items cannot be deleted from the Waiter app. They can only be deleted from the POS version by a manager.', 'error');
      return;
    }

    // If it's a draft item (not yet sent to kitchen) or newly added quantity:
    if (!item.isOrdered || !activeTableContext?.orderId || originalQty === 0) {
      setTicketItems(prev => prev.filter((_, i) => i !== index));
      setActiveQtyEditorLineId(null);
      return;
    }

    // If extra draft quantity was added on top of an ordered item:
    if (item.qty > originalQty) {
      const updated = [...ticketItems];
      updated[index].qty = originalQty;
      setTicketItems(updated);
      setActiveQtyEditorLineId(null);
      showNotification(`Discarded unsent draft quantity for ${item.name}`, 'info');
      return;
    }
  };

  // Direct numeric quantity entry
  const handleSetQtyDirect = (index: number) => {
    const item = ticketItems[index];
    if (!item) return;

    if (isOtherWaiterTable && !isCurrentUserManager) {
      showNotification(`🔒 Table ${activeTableContext?.tableCode} belongs to ${activeTableContext?.waiterName}. You can only edit tables you created.`, 'error');
      return;
    }

    const originalQty = Number(item.originalQty !== undefined ? item.originalQty : (item.isOrdered && activeTableContext?.orderId ? item.qty : 0));

    const val = window.prompt(`Enter quantity for "${item.name}":`, String(item.qty));
    if (val === null) return;
    const parsed = parseInt(val.trim(), 10);
    if (isNaN(parsed) || parsed < 0) return;

    if (originalQty > 0 && parsed < originalQty) {
      showNotification('⚠️ Ordered items cannot be reduced from the Waiter app. They can only be deleted or reduced from the POS version by a manager.', 'error');
      return;
    }

    if (parsed === 0) {
      handleRemoveItem(index);
      return;
    }
    const diff = parsed - item.qty;
    if (diff !== 0) {
      handleUpdateQty(index, diff);
    }
  };

  // Reorder items / Move hold up & down
  const handleMoveItem = (index: number, direction: -1 | 1) => {
    if (isReadOnlyTable) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= ticketItems.length) return;
    setTicketItems(prev => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIndex];
      copy[targetIndex] = temp;
      return copy;
    });
  };

  // Adjust item quantity
  const handleUpdateQty = (index: number, delta: number) => {
    const item = ticketItems[index];
    if (!item) return;

    if (isOtherWaiterTable && !isCurrentUserManager) {
      showNotification(`🔒 Table ${activeTableContext?.tableCode} belongs to ${activeTableContext?.waiterName}. You can only edit tables you created.`, 'error');
      return;
    }

    if (item.isHoldSeparator) {
      setTicketItems(prev => prev.filter((_, i) => i !== index));
      return;
    }

    const originalQty = Number(item.originalQty !== undefined ? item.originalQty : (item.isOrdered && activeTableContext?.orderId ? item.qty : 0));

    if (delta < 0) {
      const newQty = item.qty + delta;
      // Ordered items cannot be reduced below originalQty in the Waiter app!
      if (originalQty > 0 && newQty < originalQty) {
        showNotification('⚠️ Ordered items cannot be reduced or deleted from the Waiter app. They can only be deleted from the POS version by a manager.', 'error');
        return;
      }

      // Decrement unplaced draft quantity freely
      applyDraftQtyChange(index, delta);
      return;
    }

    applyDraftQtyChange(index, delta);
  };

  const applyDraftQtyChange = (index: number, delta: number) => {
    const updated = [...ticketItems];
    const newQty = updated[index].qty + delta;
    if (newQty <= 0) {
      updated.splice(index, 1);
      setActiveQtyEditorLineId(null);
    } else {
      updated[index].qty = newQty;
    }
    setTicketItems(updated);
  };

  const executeVoidSentItem = (index: number) => {
    const updated = [...ticketItems];
    if (updated[index].qty > 1) {
      updated[index].qty -= 1;
    } else {
      updated.splice(index, 1);
      setActiveQtyEditorLineId(null);
    }
    setTicketItems(updated);
    showNotification(`Voided item: ${ticketItems[index]?.name}`, 'info');
  };

  // Fire Next Course Chit
  const handleFireCourse = async () => {
    if (!activeTableContext?.orderId) {
      showNotification('Please send the order to kitchen before firing courses.', 'error');
      return;
    }

    if (isOtherWaiterTable && !isCurrentUserManager) {
      showNotification(`🔒 Table ${activeTableContext?.tableCode} belongs to ${activeTableContext?.waiterName}. You can only edit tables you created.`, 'error');
      return;
    }

    try {
      setIsSubmitting(true);
      const printUrl = `http://192.168.18.195:9191/print`;
      const firePayload = {
        isKitchenTicket: true,
        isKitchenFire: true,
        title: '*** FIRE NEXT COURSE ***',
        order_type: 'dine_in',
        table_label: activeTableContext.tableCode,
        guest_count: activeTableContext.guestCount,
        waiter_name: currentUser?.name || 'Waiter',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        items: [{ name: '🔥 FIRE NEXT COURSE', qty: 1, note: `Table ${activeTableContext.tableCode}` }]
      };

      try {
        await fetch(printUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(firePayload),
          signal: safeTimeoutSignal(2000)
        });
      } catch (e) {
        console.warn('Printer fire round network warning:', e);
      }

      showNotification(`🔥 Fire chit sent to kitchen for Table ${activeTableContext.tableCode}!`, 'success');
    } catch (err) {
      console.error('Error firing course:', err);
      showNotification('Failed to fire course.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Print Pre-Check Bill
  const handlePrintBill = async () => {
    if (!hasPosPermission(currentUser, 'print_bill')) {
      showNotification('Your role does not have permission to print customer bills.', 'error');
      return;
    }

    if (!activeTableContext) return;

    try {
      setIsSubmitting(true);
      if (activeTableContext.sessionId) {
        await requestBill(activeTableContext.sessionId).catch(() => {});
      }

      // Load cached receipt settings or fallbacks
      const restoName = localStorage.getItem('flow_pos_restaurant_name') || 'Neo Beirut';
      const legalName = localStorage.getItem('flow_pos_company_legal_name') || 'Neo Beirut S.A.L.';
      const mofNum = localStorage.getItem('flow_pos_mof_number') || '382910-601';
      const footerMsg = localStorage.getItem('flow_pos_receipt_footer') || 'Thank you for dining with us! Come back soon.';
      const rateNum = Number(localStorage.getItem('flow_pos_exchange_rate')) || 89500;

      // Calculate totals and format items with prices, notes, and customizations
      let subtotal = 0;
      const validItems = ticketItems.filter(i => !i.isHoldSeparator).map(i => {
        const lineTotal = (Number(i.unit_price) || 0) * (Number(i.qty) || 1);
        subtotal += lineTotal;
        return {
          name: i.name,
          qty: Number(i.qty) || 1,
          unit_price: Number(i.unit_price) || 0,
          price: Number(i.unit_price) || 0,
          total_price: lineTotal,
          selectedCustomizations: i.selectedCustomizations || [],
          customizations: i.selectedCustomizations || [],
          note: i.note || ''
        };
      });

      const printUrl = `http://192.168.18.195:9191/print`;
      const billPayload = {
        isPreCheck: true,
        title: '*** GUEST CHECK / BILL ***',
        id: activeTableContext.orderId || `Table-${activeTableContext.tableCode}`,
        table_code: activeTableContext.tableCode,
        table_label: activeTableContext.tableCode,
        guest_count: activeTableContext.guestCount || 1,
        waiter_name: activeTableContext.waiterName || currentUser?.name || 'Waiter',
        served_by: activeTableContext.waiterName || currentUser?.name || 'Waiter',
        server_name: activeTableContext.waiterName || currentUser?.name || 'Waiter',
        restaurant_name: restoName,
        company_legal_name: legalName,
        mof_number: mofNum,
        logo_url: localStorage.getItem('flow_pos_logo_url') || '',
        exchange_rate: rateNum,
        subtotal_amount: subtotal,
        total_amount: subtotal,
        order_source: 'Dine In',
        order_type: 'dine_in',
        footer_message: footerMsg,
        items: validItems
      };

      setReceiptPreviewData(billPayload as ThermalReceiptData);

      // Multi-Printer Architecture: Dispatch exclusively to designated Main Bill Printer
      try {
        const billJob = await buildMainBillPrintJob({
          order: {
            id: activeTableContext.orderId || `Table-${activeTableContext.tableCode}`,
            order_id: activeTableContext.orderId || `Table-${activeTableContext.tableCode}`,
            table_label: activeTableContext.tableCode,
            table_code: activeTableContext.tableCode,
            guest_count: activeTableContext.guestCount || 1,
            waiter_name: activeTableContext.waiterName || currentUser?.name || 'Waiter',
            cashier_name: currentUser?.name || 'Waiter',
            subtotal,
            total: subtotal,
            currency: 'USD',
            exchange_rate: rateNum,
            items: validItems
          },
          isPreCheck: true,
          branchId: branchId || undefined,
          restaurantId: restaurantId || undefined,
          footerText: footerMsg
        });

        if (billJob) {
          await dispatchPhysicalPrintJobs([billJob]);
        }
      } catch (e) {
        console.warn('Bill print dispatch warning:', e);
      }

      showNotification(`🧾 Pre-check bill printed for Table ${activeTableContext.tableCode}`, 'success');
    } catch (err) {
      console.error('Failed to print bill:', err);
      showNotification('Failed to print bill.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Print Pre-Check Bill from Floor Table Card
  const handlePrintPreCheckDoc = async (table: PosTable) => {
    if (!hasPosPermission(currentUser, 'print_bill')) {
      showNotification('Your role does not have permission to print customer bills.', 'error');
      return;
    }

    try {
      if (table.current_session_id) {
        await requestBill(table.current_session_id).catch(() => {});
      }

      const restoName = localStorage.getItem('flow_pos_restaurant_name') || 'Neo Beirut';
      const legalName = localStorage.getItem('flow_pos_company_legal_name') || 'Neo Beirut S.A.L.';
      const mofNum = localStorage.getItem('flow_pos_mof_number') || '382910-601';
      const footerMsg = localStorage.getItem('flow_pos_receipt_footer') || 'Thank you for dining with us! Come back soon.';
      const rateNum = Number(localStorage.getItem('flow_pos_exchange_rate')) || 89500;

      let ord: any = null;
      const orderId = table.commerce_order_id;
      if (orderId) {
        const { data } = await supabase
          .from('pos_orders')
          .select('*, items:pos_order_items(*)')
          .eq('id', orderId)
          .maybeSingle();
        ord = data;
      }

      let subtotal = 0;
      let itemsList: any[] = [];

      if (ord?.items && ord.items.length > 0) {
        itemsList = ord.items.map((it: any) => {
          const lineTotal = Number(it.total_price !== undefined ? it.total_price : (Number(it.unit_price || 0) * Number(it.quantity || 1)));
          subtotal += lineTotal;
          let parsedCusts = [];
          try {
            if (it.customizations_json) parsedCusts = JSON.parse(it.customizations_json);
            else if (typeof it.customizations === 'string') parsedCusts = it.customizations.split(',').map((s: string) => s.trim());
            else if (Array.isArray(it.customizations)) parsedCusts = it.customizations;
          } catch (e) {}

          return {
            name: it.product_name || it.name,
            qty: Number(it.quantity || 1),
            unit_price: Number(it.unit_price || 0),
            price: Number(it.unit_price || 0),
            total_price: lineTotal,
            selectedCustomizations: parsedCusts,
            customizations: parsedCusts,
            note: it.comment || it.note || ''
          };
        });
      } else if (activeTableContext?.tableCode === table.table_code && ticketItems.length > 0) {
        itemsList = ticketItems.filter(i => !i.isHoldSeparator).map(i => {
          const lineTotal = (Number(i.unit_price) || 0) * (Number(i.qty) || 1);
          subtotal += lineTotal;
          return {
            name: i.name,
            qty: Number(i.qty) || 1,
            unit_price: Number(i.unit_price) || 0,
            price: Number(i.unit_price) || 0,
            total_price: lineTotal,
            selectedCustomizations: i.selectedCustomizations || [],
            customizations: i.selectedCustomizations || [],
            note: i.note || ''
          };
        });
      }

      const total = Number(ord?.total_amount || ord?.total || subtotal);

      const billPayload = {
        isPreCheck: true,
        title: '*** GUEST CHECK / BILL ***',
        id: ord?.id || `Table-${table.table_code}`,
        table_code: table.table_code,
        table_label: table.table_code,
        guest_count: table.guest_count || 1,
        waiter_name: table.assigned_waiter || currentUser?.name || 'Waiter',
        served_by: table.assigned_waiter || currentUser?.name || 'Waiter',
        server_name: table.assigned_waiter || currentUser?.name || 'Waiter',
        restaurant_name: restoName,
        company_legal_name: legalName,
        mof_number: mofNum,
        logo_url: localStorage.getItem('flow_pos_logo_url') || '',
        exchange_rate: rateNum,
        subtotal_amount: subtotal,
        total_amount: total,
        order_source: 'Dine In',
        order_type: 'dine_in',
        footer_message: footerMsg,
        items: itemsList
      };

      setReceiptPreviewData(billPayload as ThermalReceiptData);

      // Multi-Printer Architecture: Dispatch exclusively to designated Main Bill Printer
      try {
        const billJob = await buildMainBillPrintJob({
          order: {
            id: ord?.id || `Table-${table.table_code}`,
            order_id: ord?.id || `Table-${table.table_code}`,
            table_label: table.table_code,
            table_code: table.table_code,
            guest_count: table.guest_count || 1,
            waiter_name: table.assigned_waiter || currentUser?.name || 'Waiter',
            cashier_name: currentUser?.name || 'Waiter',
            subtotal,
            total,
            currency: ord?.currency || 'USD',
            exchange_rate: rateNum,
            items: itemsList
          },
          isPreCheck: true,
          branchId: branchId || undefined,
          restaurantId: restaurantId || undefined,
          footerText: footerMsg
        });

        if (billJob) {
          await dispatchPhysicalPrintJobs([billJob]);
        }
      } catch (e) {
        console.warn('Bill print dispatch warning:', e);
      }

      showNotification(`🧾 Pre-check bill printed for Table ${table.table_code}`, 'success');
      await refreshFloorTablesList();
    } catch (err: any) {
      console.error('Failed to print pre-check bill:', err);
      showNotification(`Print failed: ${err.message || 'Unknown error'}`, 'error');
    }
  };

  // Send Order to Kitchen (KOT)
  const handleSendToKitchen = async () => {
    if (isSubmitting) return;
    if (ticketItems.length === 0) {
      showNotification('Cart is empty. Add items before sending.', 'error');
      return;
    }

    if (isOtherWaiterTable && !isCurrentUserManager) {
      showNotification(`🔒 Table ${activeTableContext?.tableCode} belongs to ${activeTableContext?.waiterName}. You can only edit tables you created.`, 'error');
      return;
    }

    if (!hasPosPermission(currentUser, 'send_to_kitchen')) {
      showNotification('You do not have permission to send orders to the kitchen.', 'error');
      return;
    }

    // Staff Meal special process: employee must be selected as customer before placing order
    if (hasStaffMealItem && !selectedStaffMealEmployee) {
      showNotification('⚠️ Staff Meal requires selecting an employee as customer before placing the order.', 'error');
      setIsStaffMealModalOpen(true);
      return;
    }

    setIsSubmitting(true);
    try {
      const calculatedSubtotal = ticketItems.reduce((acc, item) => {
        const itemTotal = (Number(item.unit_price) || 0) * (Number(item.qty) || 1);
        const modsTotal = (item.selectedCustomizations || []).reduce((mAcc: number, mod: any) => {
          return mAcc + (Number(mod.price) || 0) * (Number(item.qty) || 1);
        }, 0);
        return acc + itemTotal + modsTotal;
      }, 0);

      const resolvedConcept = activeTableContext?.conceptId || activeConceptId || '00000000-0000-0000-0000-000000000001';
      const isStaffMealCreditOrder = Boolean(hasStaffMealItem && selectedStaffMealEmployee);

      const orderPayload: any = {
        branch_id: branchId,
        restaurant_id: restaurantId,
        concept_id: resolvedConcept,
        orderType: 'dine_in',
        service_type: 'dine_in',
        table_label: activeTableContext?.tableCode,
        guest_count: activeTableContext?.guestCount || 1,
        waiter_reference: activeTableContext?.waiterName || currentUser?.name || 'Waiter',
        cashierName: currentUser?.name || 'Waiter',
        orderSource: 'POS',
        paymentMethod: isStaffMealCreditOrder ? 'On Account' : 'Cash',
        payment_method: isStaffMealCreditOrder ? 'On Account' : 'Cash',
        ...(isStaffMealCreditOrder
          ? {
              customerName: selectedStaffMealEmployee!.name,
              customer_name: selectedStaffMealEmployee!.name,
              customerPhone: selectedStaffMealEmployee!.phone || undefined,
              payment_status: 'paid',
              is_inventory_commit: true,
              tendered_amount: calculatedSubtotal,
              tendered_currency: 'USD',
              change_amount: 0,
              change_currency: 'USD',
              special_instructions: '[STAFF_MEAL_CREDIT]',
              scheduled_note: '[STAFF_MEAL_CREDIT]',
            }
          : {}),
        status: isStaffMealCreditOrder ? 'completed' : 'held',
        subtotal: calculatedSubtotal,
        total: calculatedSubtotal,
        items: ticketItems.map(item => ({
          line_item_id: item.line_item_id,
          product_id: item.product_id,
          concept_id: (item as any).concept_id || resolvedConcept,
          name: item.name,
          quantity: item.qty,
          unit_price: item.unit_price,
          customizations: item.selectedCustomizations || [],
          comment: item.note || '',
          item_added_by: item.item_added_by || currentUser?.name || 'Waiter',
          item_added_by_id: item.item_added_by_id || currentUser?.id || null
        }))
      };

      const targetOrderId = activeTableContext?.orderId;
      const capturedContext = activeTableContext;

      // Send Chits to Preparation Printers: Intelligent multi-printer routing & bundle expansion
      const unprintedItems: any[] = [];
      for (const it of ticketItems) {
        if (isCourseHoldItem(it)) continue;
        const orig = Number(it.originalQty || 0);
        if (!it.isOrdered || orig === 0) {
          unprintedItems.push(it);
        } else if (it.qty > orig) {
          unprintedItems.push({
            ...it,
            qty: it.qty - orig
          });
        }
      }

      // 1. Persist order to server first so floor view immediately reflects the order
      let savedOrderId: number | string | undefined = targetOrderId || undefined;
      if (isStaffMealCreditOrder) {
        const hasRealOrderId = Boolean(
          targetOrderId &&
          !String(targetOrderId).startsWith('TMP-') &&
          !String(targetOrderId).startsWith('local-')
        );
        try {
          if (hasRealOrderId) {
            const upd = await updateDirectOrderStatus(targetOrderId!, orderPayload);
            if (!upd.success) throw new Error(upd.error || 'Failed to save staff meal credit order');
          } else {
            const crt = await createDirectOrder(orderPayload);
            if (!crt.success) throw new Error(crt.error || 'Failed to create staff meal credit order');
            savedOrderId = crt.order?.id || crt.orderId || savedOrderId;
          }
          // Close the table session immediately so the Staff Meal order cannot be paid in cash
          if (capturedContext?.sessionId) {
            await closeTableSession(
              capturedContext.sessionId,
              savedOrderId ? Number(savedOrderId) : undefined
            ).catch(() => {});
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('flow:table_settled', {
              detail: {
                tableCode: capturedContext?.tableCode,
                tableId: capturedContext?.tableId,
                sessionId: capturedContext?.sessionId,
                orderId: savedOrderId
              }
            }));
            window.dispatchEvent(new CustomEvent('flow:order_settled', {
              detail: {
                orderId: savedOrderId,
                tableCode: capturedContext?.tableCode,
                tableId: capturedContext?.tableId
              }
            }));
          }
        } catch (creditErr) {
          console.warn('[PosWaiterScreen] Direct staff meal credit save failed, queueing for background retry:', creditErr);
          enqueueSyncTask('payment', {
            targetOrderId,
            directPayload: orderPayload,
            isDineIn: true,
            settledSessionId: capturedContext?.sessionId,
            settledTableId: capturedContext?.tableId,
            settledTableCode: capturedContext?.tableCode,
            isAdvancePayment: false,
            shiftCashMovement: null
          });
        }
      } else {
        const syncPayload = {
          heldOrderId: targetOrderId,
          orderPayload,
          activeTableContext: capturedContext,
          isDineIn: true
        };
        try {
          const syncRes = await executeHoldSyncNow(syncPayload);
          if (syncRes?.orderId) {
            savedOrderId = syncRes.orderId;
          }
        } catch (syncErr) {
          console.warn('[PosWaiterScreen] Direct save failed, queueing for background retry:', syncErr);
          enqueueSyncTask('hold', syncPayload);
        }
      }

      // 2. Dispatch printer tickets in background
      if (unprintedItems.length > 0) {
        const resolvedConceptName =
          Object.values(KNOWN_CONCEPT_PROFILES).find(c => c.id === resolvedConcept)?.name ||
          currentUser?.concept_name ||
          'NÉO';
        buildPreparationPrintJobs({
          orderMetadata: {
            order_id: savedOrderId || targetOrderId || `Table-${capturedContext?.tableCode}`,
            concept_name: resolvedConceptName,
            table_label: capturedContext?.tableCode,
            table_code: capturedContext?.tableCode,
            customer_name: isStaffMealCreditOrder ? selectedStaffMealEmployee!.name : undefined,
            guest_count: capturedContext?.guestCount || 1,
            waiter_name: currentUser?.name || 'Waiter',
            service_type: 'dine_in'
          },
          items: unprintedItems,
          branchId: branchId || undefined,
          restaurantId: restaurantId || undefined,
          productsCatalog: products
        }).then(({ jobs }) => {
          if (jobs.length > 0) {
            dispatchPhysicalPrintJobs(jobs).catch(pe => console.warn('Some preparation printer jobs failed:', pe));
          }
        }).catch(e => console.warn('Preparation printer ticket dispatch error:', e));
      }

      // 3. Notify & navigate back to floor after DB save confirmed
      showNotification(
        isStaffMealCreditOrder
          ? `🍽️ Staff Meal sent to kitchen & saved as Credit for ${selectedStaffMealEmployee!.name}!`
          : `📤 Order sent to kitchen for Table ${capturedContext?.tableCode}!`,
        'success'
      );
      setView('floor');
      setActiveTableContext(null);
      setTicketItems([]);
      setSelectedStaffMealEmployee(null);
      if (isStaffMealCreditOrder) {
        refreshFloorTablesList().catch(() => {});
      }
    } catch (err: any) {
      console.error('Failed to send order to kitchen:', err);
      showNotification(err?.message || 'Error sending order to kitchen.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Save from Step-by-Step Modifier Modal
  const handleSaveModifierModal = (result: {
    selectedCustomizations: any[];
    note: string;
    qty: number;
    unitPrice: number;
  }) => {
    if (!modifyingProduct) return;
    if (isReadOnlyTable) {
      showNotification(`🔒 Table ${activeTableContext?.tableCode} belongs to ${activeTableContext?.waiterName}. Read-only mode.`, 'error');
      setIsModifierModalOpen(false);
      setModifyingProduct(null);
      setModifyingItemIndex(null);
      return;
    }

    if (modifyingItemIndex !== null) {
      // Editing existing line item in ticket
      const updated = [...ticketItems];
      const existing = updated[modifyingItemIndex];
      if (existing) {
        updated[modifyingItemIndex] = {
          ...existing,
          selectedCustomizations: result.selectedCustomizations,
          note: result.note,
          qty: result.qty,
          unit_price: result.unitPrice
        };
        setTicketItems(updated);
      }
    } else {
      // Adding new customized item
      const isStaffMeal = isStaffMealProduct(modifyingProduct, categories, activePosScreen?.name);
      const newLineId = 'line-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
      const newItem: TicketItem = {
        line_item_id: newLineId,
        product_id: modifyingProduct.id,
        name: modifyingProduct.name,
        unit_price: result.unitPrice,
        qty: result.qty || 1,
        selectedCustomizations: result.selectedCustomizations,
        note: result.note,
        isHoldSeparator: false,
        isOrdered: false,
        item_added_by: currentUser?.name || 'Waiter',
        item_added_by_id: currentUser?.id || null,
        category_name: (modifyingProduct as any).category_name,
        is_staff_meal: isStaffMeal
      };
      setTicketItems(prev => [...prev, newItem]);
      if (isStaffMeal && !selectedStaffMealEmployee) {
        setIsStaffMealModalOpen(true);
      }
    }

    setIsModifierModalOpen(false);
    setModifyingProduct(null);
    setModifyingItemIndex(null);
  };

  // ─────────────────────────────────────────────────────────────
  // RENDER: Lock Screen Overlay (Instant Fast Handover)
  // ─────────────────────────────────────────────────────────────
  if (isLocked) {
    return (
      <PosPinScreen
        isLockScreen={true}
        initialRestaurantId={restaurantId}
        onCancel={() => {
          localStorage.removeItem('flow_pos_locked');
          setIsLocked(false);
        }}
        onLogout={() => {
          localStorage.removeItem('flow_pos_locked');
          onExit?.();
        }}
        onSuccess={(unlockedUser: any) => {
          localStorage.removeItem('flow_pos_locked');
          setIsLocked(false);
          const norm = normalizePosRole(unlockedUser?.role);
          if (norm === 'waiter') {
            setCurrentUser(unlockedUser);
            showNotification(`Welcome, ${unlockedUser.name}!`, 'success');
          } else {
            // Cashier or Manager unlocked: route to POS
            window.location.hash = '#/pos';
          }
        }}
      />
    );
  }

  return (
    <div
      onClick={() => setActiveQtyEditorLineId(null)}
      className="flex flex-col h-screen w-screen bg-[#F5F6F4] text-[#242B28] select-none overflow-hidden font-sans"
    >
      {/* ─────────────────────────────────────────────────────────────
          TOP TABLET HEADER BAR
      ───────────────────────────────────────────────────────────── */}
      <header className="h-16 bg-white border-b border-[#E0E3DF] px-4 flex items-center justify-between shrink-0 shadow-sm z-30">
        {/* Left: Brand / View Navigation */}
        <div className="flex items-center gap-3">
          {view === 'ticket' ? (
            <button
              type="button"
              onClick={() => {
                setView('floor');
                setActiveTableContext(null);
                setTicketItems([]);
              }}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F5F6F4] hover:bg-slate-200 text-[#242B28] border border-[#E0E3DF] text-sm font-semibold transition active:scale-95 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" style={{ color: primaryColor }} />
              <span>Floor Plan</span>
            </button>
          ) : (
            <div className="flex items-center gap-2.5">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center border shadow-sm"
                style={{ backgroundColor: '#E9F4ED', color: primaryColor, borderColor: `${primaryColor}40` }}
              >
                <Utensils className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-black text-[#242B28] tracking-wide flex items-center gap-2">
                  <span>FLOW WAITER</span>
                  <span
                    className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full border"
                    style={{ backgroundColor: '#E9F4ED', color: primaryColor, borderColor: `${primaryColor}40` }}
                  >
                    Tablet
                  </span>
                </div>
                <div className="text-[11px] text-[#5E6964] font-medium">{branchName}</div>
              </div>
            </div>
          )}

          {/* Table Indicator in Ticket Mode */}
          {view === 'ticket' && activeTableContext && (
            <div
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl border shadow-sm"
              style={{ backgroundColor: '#E9F4ED', borderColor: `${primaryColor}40` }}
            >
              <button
                type="button"
                disabled={isReadOnlyTable}
                onClick={() => {
                  if (isReadOnlyTable) return;
                  setIsTransferModalOpen(true);
                }}
                className={`flex items-center gap-1 text-xs font-black uppercase tracking-wider transition ${
                  isReadOnlyTable ? 'opacity-70 cursor-not-allowed' : 'hover:opacity-80 cursor-pointer'
                }`}
                style={{ color: primaryColor }}
                title={isReadOnlyTable ? `Read-only: Table belongs to ${activeTableContext.waiterName}` : 'Change Table Number'}
              >
                <span>
                  {activeTableContext.tableCode ? (
                    activeTableContext.tableCode.toLowerCase().startsWith('table')
                      ? activeTableContext.tableCode
                      : `Table ${activeTableContext.tableCode.replace(/^[Tt]/, '')}`
                  ) : 'Table'}
                </span>
                {isReadOnlyTable ? <Lock className="w-3 h-3 ml-0.5" /> : <RotateCcw className="w-3 h-3 ml-0.5" />}
              </button>
              <span className="text-[#5E6964]">•</span>
              <span className="text-xs font-semibold text-[#5E6964]">
                {activeTableContext.guestCount} Guests
              </span>
              {isOtherWaiterTable && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-300">
                  Assigned: {activeTableContext.waiterName}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right: Controls & Server Identity */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* PWA Install Button */}
          <button
            type="button"
            onClick={() => setIsInstallModalOpen(true)}
            className="px-2.5 py-2 rounded-xl border text-xs font-bold transition flex items-center gap-1.5 active:scale-95 cursor-pointer shadow-sm hover:opacity-90"
            style={{ backgroundColor: '#E9F4ED', color: primaryColor, borderColor: `${primaryColor}40` }}
            title="Install Waiter POS App (Add to Home Screen)"
          >
            <Smartphone className="w-4 h-4" />
            <span className="hidden md:inline font-black">Install App</span>
          </button>

          {/* Fullscreen Button */}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-xl bg-[#F5F6F4] hover:bg-slate-200 text-[#242B28] border border-[#E0E3DF] transition active:scale-95 cursor-pointer"
            title={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
          >
            {isFullscreen ? <Minimize className="w-4 h-4" style={{ color: primaryColor }} /> : <Maximize className="w-4 h-4" />}
          </button>

          {/* Waiter Profile Badge */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F5F6F4] border border-[#E0E3DF]">
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs border shadow-sm"
              style={{ backgroundColor: primaryColor, color: primaryText, borderColor: `${primaryColor}50` }}
            >
              {(currentUser?.name || 'W').slice(0, 2).toUpperCase()}
            </div>
            <div className="text-left hidden lg:block leading-tight">
              <div className="text-xs font-bold text-[#242B28]">{currentUser?.name || 'Waiter'}</div>
              <div className="text-[10px] font-bold capitalize" style={{ color: primaryColor }}>
                {currentUser?.role || 'Waiter'}
              </div>
            </div>
          </div>

          {/* Quick Product Search with Touch Keyboard */}
          <button
            type="button"
            onClick={() => setIsProductSearchModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F5F6F4] hover:bg-slate-200 text-[#242B28] border border-[#E0E3DF] text-xs font-bold transition active:scale-95 cursor-pointer shadow-xs"
            title="Search entire menu products with touch keyboard"
          >
            <Search className="w-4 h-4 text-[#1e5c4f]" />
            <span>Search</span>
          </button>

          {/* Quick 86 Items Button */}
          <button
            type="button"
            onClick={() => setIs86ModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F5F6F4] hover:bg-slate-200 text-[#242B28] border border-[#E0E3DF] text-xs font-bold transition active:scale-95 cursor-pointer shadow-xs"
            title="View Daily 86 Missing Items"
          >
            <span>🚫</span>
            <span className="hidden sm:inline">86 Items</span>
            {combined86Items.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none">
                {combined86Items.length}
              </span>
            )}
          </button>



          {/* Shift Handover: Transfer Tables Between Waiters */}
          <button
            type="button"
            disabled={!isShiftOpen}
            onClick={() => setIsHandoverModalOpen(true)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition shadow-xs ${
              !isShiftOpen
                ? 'bg-slate-100 text-slate-400 border-slate-200 opacity-50 cursor-not-allowed'
                : 'bg-emerald-50 hover:bg-emerald-100 text-[#1e5c4f] border-emerald-300 active:scale-95 cursor-pointer'
            }`}
            title="Transfer all open tables to/from another waiter (Shift Handover)"
          >
            <ArrowRightLeft className="w-4 h-4" />
            <span className="hidden sm:inline font-black">Handover</span>
          </button>

          {/* Quick Lock Button */}
          <button
            type="button"
            onClick={() => {
              localStorage.setItem('flow_pos_locked', 'true');
              setIsLocked(true);
              window.dispatchEvent(new Event('flow:pos_lock'));
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold transition active:scale-95 cursor-pointer"
            title="Lock screen for next server"
          >
            <Lock className="w-4 h-4" />
            <span className="hidden sm:inline">Lock</span>
          </button>

          {/* Sign Out */}
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="p-2 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-slate-700/80 transition cursor-pointer"
              title="Sign Out completely"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Toast Notification */}
      {notification && (
        <div
          className={`absolute top-20 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 border text-sm font-semibold transition-all duration-300 animate-in fade-in slide-in-from-top-4 ${
            notification.type === 'error'
              ? 'bg-rose-950/90 text-rose-200 border-rose-600/50 shadow-rose-950/50'
              : notification.type === 'success'
              ? 'bg-emerald-950/90 text-emerald-200 border-emerald-600/50 shadow-emerald-950/50'
              : 'bg-slate-900/90 text-slate-200 border-slate-700 shadow-slate-950/50'
          }`}
        >
          {notification.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{notification.message}</span>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MAIN CONTENT: FLOOR PLAN OR TABLE TICKET
      ───────────────────────────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">
        {/* ── VIEW 1: FLOOR PLAN (TABLE SELECTION) ── */}
        <div className={`flex-1 flex flex-col h-full overflow-hidden bg-[#F5F6F4] ${view === 'floor' ? '' : 'hidden'}`}>
          <TablesScreen
            branchId={branchId}
            branchName={branchName}
            restaurantId={restaurantId}
            externalBranchId={externalBranchId}
            cashierName={currentUser?.name || 'Waiter'}
            isShiftOpen={isShiftOpen}
            activeShift={activeShift}
            canOpenNewTables={isShiftOpen && !isOverdueShift && hasPosPermission(currentUser, 'open_table')}
            canViewReservations={hasPosPermission(currentUser, 'view_reservations')}
            canCreateReservation={hasPosPermission(currentUser, 'create_reservation')}
            canManageReservations={hasPosPermission(currentUser, 'manage_reservations')}
            canSeatReservation={hasPosPermission(currentUser, 'seat_reservation')}
            canCancelReservation={hasPosPermission(currentUser, 'cancel_reservation')}
            canOverrideReservationCapacity={hasPosPermission(currentUser, 'override_reservation_capacity')}
            isTableAdmin={isCurrentUserManager}
            onOpenOrderInCart={handleOpenTableOrder}
            onFloorTablesLoaded={setFloorTables}
            onOpenWaiterHandover={() => setIsHandoverModalOpen(true)}
            onPrintPreCheckDoc={table => {
              handlePrintPreCheckDoc(table);
            }}
          />
        </div>

        {/* ── VIEW 2: TABLE TICKET & POS SCREEN MATRIX ── */}
        <div className={`flex-1 flex flex-col h-full overflow-hidden ${view === 'ticket' ? '' : 'hidden'}`}>
          {isReadOnlyTable && (
            <div className="bg-amber-500 text-white px-4 py-2 flex items-center justify-between text-xs font-black shadow-md shrink-0">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>🔒 READ-ONLY: Table {activeTableContext?.tableCode} belongs to {activeTableContext?.waiterName}. You can view the basket and print the bill, but cannot add, edit, or transfer.</span>
              </div>
              <button
                type="button"
                onClick={handleCancelTableOperation}
                className="px-2.5 py-1 rounded-lg bg-white text-amber-900 font-bold hover:bg-amber-100 cursor-pointer text-xs"
              >
                Return to Floor
              </button>
            </div>
          )}
          <div className="flex-1 flex h-full overflow-hidden">
            {/* ── LEFT PANEL (Adapts to Tablet Direction): Screen Matrix ── */}
            <div className={`${isPortrait ? 'w-[56%]' : 'w-[65%]'} flex flex-col h-full bg-[#F5F6F4] border-r border-[#E0E3DF] transition-all duration-150`}>
              {/* Screen Matrix Header & Breadcrumb */}
              <div className="h-12 bg-white border-b border-[#E0E3DF] px-3.5 flex items-center justify-between shrink-0 shadow-sm">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  {screenStack.length > 0 && (
                    <button
                      type="button"
                      onClick={handleNavigateBack}
                      className="p-1 rounded-lg bg-[#F5F6F4] hover:bg-slate-200 text-[#242B28] border border-[#E0E3DF] active:scale-95 transition mr-1 cursor-pointer shrink-0"
                      title="Back to previous screen"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const root = posScreens.find(s => s.isRoot) || posScreens[0];
                      if (root) {
                        setScreenStack([]);
                        setCurrentScreenId(root.id);
                      }
                    }}
                    style={{ color: activePosScreen?.isRoot ? primaryColor : '#5E6964' }}
                    className={`font-black text-xs uppercase tracking-wider transition cursor-pointer shrink-0 hover:opacity-80`}
                  >
                    Main Menu
                  </button>
                  {activePosScreen && !activePosScreen.isRoot && (
                    <>
                      <span className="text-[#5E6964] font-bold text-xs shrink-0">/</span>
                      <span
                        style={{ color: primaryColor }}
                        className="font-black text-xs uppercase tracking-wider truncate max-w-[120px] sm:max-w-[200px]"
                      >
                        {activePosScreen.name}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {/* Quick Search shortcut while ordering */}
                  <button
                    type="button"
                    disabled={isReadOnlyTable}
                    onClick={() => {
                      if (isReadOnlyTable) return;
                      setIsProductSearchModalOpen(true);
                    }}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold transition shadow-xs ${
                      isReadOnlyTable
                        ? 'bg-slate-100 text-slate-400 border-slate-200 opacity-50 cursor-not-allowed'
                        : 'bg-slate-100 hover:bg-slate-200 text-[#242B28] border-slate-300 active:scale-95 cursor-pointer'
                    }`}
                    title={isReadOnlyTable ? 'Read-only mode: cannot add items to another waiter\'s table' : 'Search entire menu products with touch keyboard'}
                  >
                    <Search className="w-3.5 h-3.5 text-[#1e5c4f]" />
                    <span>Search</span>
                  </button>

                  {/* Quick 86 shortcut while ordering */}
                  <button
                    type="button"
                    onClick={() => setIs86ModalOpen(true)}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#242B28] border border-slate-300 text-xs font-bold transition active:scale-95 cursor-pointer shadow-xs"
                    title="View Daily 86 Missing Items"
                  >
                    <span>🚫</span>
                    <span className="hidden sm:inline">86 Items</span>
                    {combined86Items.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none">
                        {combined86Items.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Dynamic Grid Matrix: Automatically adapts columns and font to tablet direction */}
              <div className="flex-1 p-2 sm:p-3 overflow-y-auto bg-[#F5F6F4]">
                {catalogLoading ? (
                  <div className="h-full flex items-center justify-center text-[#5E6964] text-sm">
                    Loading screen layout...
                  </div>
                ) : !activePosScreen || !activePosScreen.buttons || activePosScreen.buttons.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-[#5E6964] text-sm">
                    <Utensils className="w-8 h-8 mb-2 opacity-40" />
                    <span>This screen has no configured buttons</span>
                  </div>
                ) : (
                  <div
                    className="w-full align-content-start"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${activeGridConfig.cols}, minmax(0, 1fr))`,
                      gap: activeGridDensity.gap
                    }}
                  >
                    {activePosScreen.buttons.map((btn, idx) => {
                      const colorTheme = TILE_COLORS.find(c => c.id === btn.color) || TILE_COLORS[0];
                      const isSubscreen = btn.type === 'screen';
                      const matchingProduct = !isSubscreen
                        ? (products.find((p: any) => String(p.id) === String(btn.productId)) ||
                           products.find((p: any) => (p.name || '').trim().toLowerCase() === (btn.label || '').trim().toLowerCase()))
                        : null;
                      const is86d = matchingProduct ? isProduct86d(matchingProduct) : (isProduct86d(btn.productId) || isProduct86d(btn.label));
                      const isUnavailable = !isSubscreen && (
                        !matchingProduct ||
                        (matchingProduct as any).is_active === false ||
                        ['deleted', 'archived', 'unavailable', 'unavailable today', 'out_of_stock'].includes(String((matchingProduct as any).status || '').toLowerCase()) ||
                        is86d
                      );
                      const isDisabled = isUnavailable || (!isSubscreen && isReadOnlyTable);

                      return (
                        <button
                          key={btn.id || idx}
                          type="button"
                          {...(matchingProduct ? productLongPress.bind({ product: matchingProduct, isUnavailable }) : {})}
                          onClick={(e) => {
                            if (productLongPress.consumeLongPress()) {
                              e.preventDefault();
                              return;
                            }
                            if (isDisabled) return;
                            handleTouchButtonPress(btn);
                          }}
                          disabled={!matchingProduct && isDisabled}
                          aria-disabled={isDisabled}
                          style={{ WebkitTouchCallout: 'none' }}
                          title={isUnavailable ? `⚠️ "${btn.label}" is unavailable` : btn.label}
                          className={`w-full ${activeGridDensity.minHeight} ${activeGridDensity.padding} rounded-2xl border flex flex-col items-center justify-center text-center shadow-xs transition-all active:scale-95 cursor-pointer select-none overflow-hidden relative group ${
                            isDisabled
                              ? 'bg-slate-100 border-dashed border-rose-300 opacity-40 cursor-not-allowed text-slate-400'
                              : `${colorTheme.bg} ${colorTheme.border} ${colorTheme.hover} ${colorTheme.text || 'text-slate-800'} hover:shadow-md hover:scale-[1.01]`
                          }`}
                        >
                          {/* PURE BUTTON NAME ONLY - NO PRICES - ADAPTIVE TEXT WRAP */}
                          <span
                            className={`w-full max-w-full ${activeGridDensity.fontSize} leading-tight tracking-normal line-clamp-3 ${isDisabled ? 'line-through text-slate-400' : (colorTheme.text || 'text-slate-800')} px-1`}
                            style={{
                              wordBreak: 'break-word',
                              overflowWrap: 'break-word',
                              hyphens: 'auto'
                            }}
                          >
                            {btn.label}
                          </span>
                          {isUnavailable && (
                            <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 mt-1">
                              Unavailable
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* ── RIGHT PANEL (Adapts to Tablet Direction): Order Panel #FFFFFF ── */}
            <div className={`${isPortrait ? 'w-[44%]' : 'w-[35%]'} flex flex-col h-full bg-white border-l border-[#E0E3DF] transition-all duration-150 shadow-md`}>
              {/* Ticket Top: Table & Server info + Hold/Fire controls */}
              <div className="p-3 bg-white border-b border-[#E0E3DF] shrink-0">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      disabled={isReadOnlyTable}
                      onClick={() => {
                        if (isReadOnlyTable) return;
                        setIsTransferModalOpen(true);
                      }}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border font-black text-xs transition shadow-2xs ${
                        isReadOnlyTable
                          ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                          : 'bg-[#E9F4ED] hover:bg-[#d8ece0] border-[#1e5c4f]/30 text-[#1e5c4f] active:scale-95 cursor-pointer'
                      }`}
                      title={isReadOnlyTable ? `Read-only: Table belongs to ${activeTableContext?.waiterName}` : 'Click to Change Table Number'}
                    >
                      {isReadOnlyTable ? (
                        <Lock className="w-3 h-3 text-slate-500" />
                      ) : (
                        <RotateCcw className="w-3 h-3 text-[#1e5c4f]" />
                      )}
                      <span className="truncate">
                        {activeTableContext?.tableCode ? (
                          activeTableContext.tableCode.toLowerCase().startsWith('table')
                            ? activeTableContext.tableCode
                            : `Table ${activeTableContext.tableCode.replace(/^[Tt]/, '')}`
                        ) : 'Table'}
                      </span>
                    </button>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#F5F6F4] text-[#242B28] font-bold border border-[#E0E3DF] shrink-0">
                      {activeTableContext?.guestCount}p
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleCancelTableOperation}
                      className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition active:scale-95 cursor-pointer flex items-center gap-1 shadow-2xs"
                      title="Cancel Table Operation"
                    >
                      <X className="w-3.5 h-3.5 text-rose-600" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>

                {/* Course Break, Fire & Transfer Actions */}
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isReadOnlyTable}
                      onClick={handleAddHoldSeparator}
                      className={`flex-1 flex items-center justify-center gap-1 py-1.5 px-1 rounded-xl border text-[11px] font-bold transition min-w-0 ${
                        isReadOnlyTable
                          ? 'bg-slate-100 text-slate-400 border-slate-200 opacity-50 cursor-not-allowed'
                          : 'bg-[#F5F6F4] hover:bg-slate-200 text-[#242B28] border-[#E0E3DF] active:scale-95 cursor-pointer'
                      }`}
                      title={isReadOnlyTable ? 'Read-only mode: cannot modify another waiter\'s table' : 'Insert Hold separator between courses'}
                    >
                      <Layers className="w-3 h-3 text-amber-600 shrink-0" />
                      <span className="truncate">+ Hold</span>
                    </button>
                    {ticketItems.some(it => it.isHoldSeparator) && !isReadOnlyTable && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const hIdx = ticketItems.findIndex(it => it.isHoldSeparator);
                            if (hIdx > 0) handleMoveItem(hIdx, -1);
                          }}
                          disabled={ticketItems.findIndex(it => it.isHoldSeparator) <= 0}
                          className="p-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                          title="Move Hold Up"
                        >
                          <ChevronUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const hIdx = ticketItems.findIndex(it => it.isHoldSeparator);
                            if (hIdx >= 0 && hIdx < ticketItems.length - 1) handleMoveItem(hIdx, 1);
                          }}
                          disabled={ticketItems.findIndex(it => it.isHoldSeparator) === ticketItems.length - 1}
                          className="p-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                          title="Move Hold Down"
                        >
                          <ChevronDown className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleFireCourse}
                    disabled={isSubmitting || !activeTableContext?.orderId || isReadOnlyTable}
                    className="flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-900 border border-orange-200 text-[11px] font-bold transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    title={isReadOnlyTable ? 'Read-only mode: cannot fire courses on another waiter\'s table' : 'Fire Next Course'}
                  >
                    <Flame className="w-3 h-3 text-orange-600" />
                    <span>Fire Next</span>
                  </button>
                  <button
                    type="button"
                    disabled={isReadOnlyTable}
                    onClick={() => {
                      if (isReadOnlyTable) return;
                      setIsTransferModalOpen(true);
                    }}
                    className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-xl border text-[11px] font-bold transition ${
                      isReadOnlyTable
                        ? 'bg-slate-100 text-slate-400 border-slate-200 opacity-50 cursor-not-allowed'
                        : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-200 active:scale-95 cursor-pointer'
                    }`}
                    title={isReadOnlyTable ? `Only ${activeTableContext?.waiterName} or a manager can transfer this table` : 'Transfer Table or Move Selected Items'}
                  >
                    <MoveRight className="w-3 h-3 text-sky-600" />
                    <span>Transfer</span>
                  </button>
                </div>
              </div>

              {/* Order Basket Items List: Selected items #E9F4ED */}
              <div className="flex-1 p-2 overflow-y-auto space-y-1.5 bg-white">
                {isTableLoading ? (
                  <div className="h-full flex flex-col items-center justify-center text-[#5E6964] text-xs gap-2">
                    <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                    <span className="font-semibold text-slate-600">Opening cart...</span>
                  </div>
                ) : ticketItems.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-[#5E6964] text-xs">
                    <Utensils className="w-7 h-7 mb-1.5 opacity-30" />
                    <span>Table is empty</span>
                  </div>
                ) : (
                  ticketItems.map((item, idx) => {
                    const isSelected = activeQtyEditorLineId === item.line_item_id;

                    if (item.isHoldSeparator) {
                      return (
                        <div
                          key={item.line_item_id}
                          className="my-1.5 py-1 px-2.5 rounded-lg bg-amber-50 border border-dashed border-amber-300 flex items-center justify-between text-amber-900 text-[11px] font-bold"
                        >
                          <div className="flex items-center gap-1.5">
                            <Layers className="w-3.5 h-3.5 text-amber-700" />
                            <span>--- ⏸️ HOLD ---</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleMoveItem(idx, -1)}
                              disabled={idx === 0 || isReadOnlyTable}
                              className="px-1.5 py-0.5 rounded bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-black disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer flex items-center gap-0.5 shadow-2xs"
                              title="Move Hold Up"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                              <span>Up</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveItem(idx, 1)}
                              disabled={idx === ticketItems.length - 1 || isReadOnlyTable}
                              className="px-1.5 py-0.5 rounded bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-black disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer flex items-center gap-0.5 shadow-2xs"
                              title="Move Hold Down"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                              <span>Down</span>
                            </button>
                            <button
                              type="button"
                              disabled={isReadOnlyTable}
                              onClick={() => handleRemoveItem(idx)}
                              className="p-1 rounded bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer ml-1"
                              title="Remove Hold"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={item.line_item_id}
                        className={`py-1.5 px-2.5 rounded-xl border flex items-center justify-between gap-2 transition ${
                          isSelected
                            ? 'bg-[#E9F4ED] border-[#1e5c4f]/40 shadow-sm'
                            : item.isOrdered
                            ? 'bg-[#F5F6F4] border-[#E0E3DF] opacity-90'
                            : 'bg-[#F5F6F4] border-[#E0E3DF] hover:border-slate-300'
                        }`}
                      >
                        {/* Quantity Stepper with Direct Tap to Edit */}
                        <div className="flex items-center bg-white rounded-lg p-0.5 border border-[#E0E3DF] shadow-2xs shrink-0">
                          <button
                            type="button"
                            onClick={() => handleUpdateQty(idx, -1)}
                            disabled={Boolean(
                              (isOtherWaiterTable && !isCurrentUserManager) ||
                              (item.isOrdered && activeTableContext?.orderId && item.qty <= Number(item.originalQty || 0))
                            )}
                            className={`w-5 h-5 sm:w-6 sm:h-6 rounded font-black text-xs flex items-center justify-center transition border border-[#E0E3DF] ${
                              (isOtherWaiterTable && !isCurrentUserManager) ||
                              (item.isOrdered && activeTableContext?.orderId && item.qty <= Number(item.originalQty || 0))
                                ? "bg-slate-100 text-slate-300 cursor-not-allowed"
                                : "bg-[#F5F6F4] hover:bg-slate-200 text-[#242B28] active:scale-90 cursor-pointer"
                            }`}
                            title={
                              item.isOrdered && activeTableContext?.orderId && item.qty <= Number(item.originalQty || 0)
                                ? "Ordered items cannot be reduced from Waiter app (POS only)"
                                : "Decrease quantity"
                            }
                          >
                            -
                          </button>
                          <button
                            type="button"
                            disabled={isReadOnlyTable}
                            onClick={() => handleSetQtyDirect(idx)}
                            style={{ color: primaryColor }}
                            className={`w-6 sm:w-7 text-center font-black text-sm select-none ${
                              isReadOnlyTable ? 'cursor-not-allowed opacity-70' : 'hover:underline cursor-pointer'
                            }`}
                            title={isReadOnlyTable ? 'Read-only mode' : 'Click to type quantity directly'}
                          >
                            {item.qty}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateQty(idx, 1)}
                            disabled={Boolean(isOtherWaiterTable && !isCurrentUserManager)}
                            className={`w-5 h-5 sm:w-6 sm:h-6 rounded font-black text-xs flex items-center justify-center transition border border-[#E0E3DF] ${
                              isOtherWaiterTable && !isCurrentUserManager
                                ? "bg-slate-100 text-slate-300 cursor-not-allowed"
                                : "bg-[#F5F6F4] hover:bg-slate-200 text-[#242B28] active:scale-90 cursor-pointer"
                            }`}
                            title="Increase quantity"
                          >
                            +
                          </button>
                        </div>

                        {/* Item Name & Modifiers (Minimum space, no Draft, no Price) */}
                        <div
                          onClick={() => {
                            if (isReadOnlyTable) return;
                            const prod = products.find(p => String(p.id) === String(item.product_id)) || {
                              id: item.product_id,
                              name: item.name,
                              unit_price_usd: item.unit_price,
                              customizations: item.selectedCustomizations || []
                            };
                            setModifyingProduct(prod);
                            setModifyingItemIndex(idx);
                            setIsModifierModalOpen(true);
                          }}
                          className={`flex-1 min-w-0 pr-1 ${isReadOnlyTable ? '' : 'cursor-pointer hover:opacity-90'}`}
                          title={isReadOnlyTable ? 'Read-only view' : 'Click to customize modifiers & notes'}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-sm text-[#242B28] truncate leading-snug">{item.name}</span>
                            {Boolean(item.isOrdered && activeTableContext?.orderId) && (
                              <span className="text-[9px] font-black uppercase tracking-wider px-1 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300">
                                {Number(item.originalQty || 0) > 0 && item.qty > Number(item.originalQty)
                                  ? `Ordered: ${item.originalQty} (+${item.qty - Number(item.originalQty)} new)`
                                  : 'Ordered'}
                              </span>
                            )}
                            {!item.isOrdered && Boolean(activeTableContext?.orderId) && !item.isHoldSeparator && (
                              <span className="text-[9px] font-black uppercase tracking-wider px-1 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-300">
                                +Draft
                              </span>
                            )}
                          </div>

                          {/* Customizations Pills */}
                          {item.selectedCustomizations && item.selectedCustomizations.length > 0 && (() => {
                            const { addons, removals } = partitionCustomizations(item.selectedCustomizations);
                            return (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {addons.map((a, i) => (
                                  <span key={`a-${i}`} className="text-xs bg-white text-[#242B28] px-1.5 py-0.5 rounded border border-[#E0E3DF] font-medium">
                                    + {a}
                                  </span>
                                ))}
                                {removals.map((r, i) => (
                                  <span key={`r-${i}`} className="text-xs bg-rose-50 text-rose-800 px-1.5 py-0.5 rounded border border-rose-200 font-bold">
                                    - {r}
                                  </span>
                                ))}
                              </div>
                            );
                          })()}

                          {item.note && (
                            <div className="text-xs text-amber-800 italic truncate leading-tight mt-0.5 font-medium">
                              Note: {item.note}
                            </div>
                          )}
                        </div>

                        {/* Right: Edit & Remove (Trash) Buttons */}
                        <div className="flex items-center gap-0.5 shrink-0">
                          {(!isOtherWaiterTable || isCurrentUserManager) && (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                const prod = products.find(p => String(p.id) === String(item.product_id)) || {
                                  id: item.product_id,
                                  name: item.name,
                                  unit_price_usd: item.unit_price,
                                  customizations: item.selectedCustomizations || []
                                };
                                setModifyingProduct(prod);
                                setModifyingItemIndex(idx);
                                setIsModifierModalOpen(true);
                              }}
                              className="p-1 rounded-lg text-[#5E6964] hover:text-[#242B28] hover:bg-slate-200 transition active:scale-90 cursor-pointer"
                              title="Edit modifiers & notes"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {Boolean(
                            (isOtherWaiterTable && !isCurrentUserManager) ||
                            (item.isOrdered && activeTableContext?.orderId && item.qty <= Number(item.originalQty || 0))
                          ) ? (
                            <div
                              className="p-1 rounded-lg text-slate-400 bg-slate-100 flex items-center justify-center cursor-not-allowed"
                              title={
                                isOtherWaiterTable && !isCurrentUserManager
                                  ? "Cannot edit another user's table"
                                  : "Ordered item (can only be deleted in POS by manager)"
                              }
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                handleRemoveItem(idx);
                              }}
                              className="p-1 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition active:scale-90 cursor-pointer"
                              title={item.isOrdered ? "Discard unsent draft quantity" : "Remove item from basket"}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Staff Meal Employee Banner (Required for Staff Meal Category) */}
              {hasStaffMealItem && (
                <div
                  className={`px-3 py-2 border-t flex items-center justify-between gap-2 shrink-0 ${
                    selectedStaffMealEmployee
                      ? 'bg-amber-50 border-amber-200 text-amber-950'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                      <span>🍽️ Staff Meal • Credit Only</span>
                    </div>
                    <div className="text-xs font-black truncate mt-0.5">
                      {selectedStaffMealEmployee
                        ? `Customer: ${selectedStaffMealEmployee.name}`
                        : '⚠️ Select an employee to place order'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsStaffMealModalOpen(true)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black shrink-0 cursor-pointer transition active:scale-95 ${
                      selectedStaffMealEmployee
                        ? 'bg-white border border-amber-300 text-amber-900 hover:bg-amber-100'
                        : 'bg-rose-600 text-white hover:bg-rose-700 shadow-xs'
                    }`}
                  >
                    {selectedStaffMealEmployee ? 'Change' : 'Select Employee'}
                  </button>
                </div>
              )}

              {/* Bottom Touch Action Bar: Waiters can Print Bill & Send to Kitchen */}
              <div className="p-3 bg-white border-t border-[#E0E3DF] shrink-0 shadow-sm">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handlePrintBill}
                    disabled={isSubmitting || ticketItems.length === 0}
                    className="py-3 px-2 rounded-xl bg-[#F5F6F4] hover:bg-slate-200 text-[#242B28] border border-[#E0E3DF] text-xs font-bold flex items-center justify-center gap-2 transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-sm"
                    title="Print customer bill / guest check"
                  >
                    <Receipt className="w-4 h-4 text-[#5E6964]" />
                    <span className="truncate">Print Bill</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSendToKitchen}
                    disabled={isSubmitting || ticketItems.length === 0 || Boolean(isOtherWaiterTable && !isCurrentUserManager)}
                    style={
                      hasStaffMealItem
                        ? { backgroundColor: selectedStaffMealEmployee ? '#d97706' : '#e11d48', color: '#ffffff' }
                        : { backgroundColor: primaryColor, color: primaryText }
                    }
                    className="py-3 px-2 rounded-xl font-black text-xs flex items-center justify-center gap-2 transition active:scale-95 shadow-md disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer hover:opacity-95"
                    title={
                      hasStaffMealItem
                        ? 'Send Staff Meal to kitchen and save as Credit (no cash payment)'
                        : 'Send order to kitchen and KDS'
                    }
                  >
                    <Send className="w-4 h-4" />
                    <span className="truncate">
                      {hasStaffMealItem
                        ? selectedStaffMealEmployee
                          ? 'Save as Credit'
                          : 'Select Employee'
                        : 'Send Order'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          STEP-BY-STEP DYNAMIC MODIFIER MODAL
      ───────────────────────────────────────────────────────────── */}
      {isModifierModalOpen && modifyingProduct && (
        <PosModifierModal
          isOpen={isModifierModalOpen}
          product={modifyingProduct}
          allProducts={products}
          isCustomization86d={isCustomization86d}
          initialSelectedCustomizations={
            modifyingItemIndex !== null
              ? ticketItems[modifyingItemIndex]?.selectedCustomizations || []
              : []
          }
          initialNote={
            modifyingItemIndex !== null
              ? ticketItems[modifyingItemIndex]?.note || ''
              : ''
          }
          initialQty={
            modifyingItemIndex !== null
              ? ticketItems[modifyingItemIndex]?.qty || 1
              : 1
          }
          isEditing={modifyingItemIndex !== null}
          onClose={() => {
            setIsModifierModalOpen(false);
            setModifyingProduct(null);
            setModifyingItemIndex(null);
          }}
          onSave={handleSaveModifierModal}
        />
      )}

      {/* ─────────────────────────────────────────────────────────────
          TABLE & ITEMS TRANSFER MODAL
      ───────────────────────────────────────────────────────────── */}
      {isTransferModalOpen && activeTableContext && !isReadOnlyTable && (
        <TableTransferModal
          isOpen={isTransferModalOpen}
          onClose={() => setIsTransferModalOpen(false)}
          sourceTableCode={activeTableContext.tableCode}
          sourceOrderId={activeTableContext.orderId}
          sourceSessionId={activeTableContext.sessionId}
          conceptId={activeConceptId}
          ticketItems={ticketItems}
          availableTables={floorTables}
          restaurantId={restaurantId}
          branchId={branchId}
          currentUser={{
            id: currentUser?.id,
            name: currentUser?.name || 'Waiter',
            role: currentUser?.role || 'waiter'
          }}
          onSuccess={(result) => {
            try {
              window.dispatchEvent(new CustomEvent('flow:order_created', { detail: { orderId: result.destOrderId } }));
              window.dispatchEvent(new CustomEvent('flow:table_transferred', { detail: { destTableCode: result.destTableCode } }));
            } catch (e) {}

            if (result.mode === 'entire') {
              setActiveTableContext(prev => prev ? {
                ...prev,
                tableCode: result.destTableCode
              } : null);
              showNotification(`✅ Table moved to Table ${result.destTableCode}!`, 'success');
              // Return to floor plan
              setView('floor');
              setActiveTableContext(null);
              setTicketItems([]);
            } else {
              setTicketItems(result.remainingItems || []);
              showNotification(`✅ Items transferred to Table ${result.destTableCode}!`, 'success');
              refreshFloorTablesList().catch(() => {});
            }
          }}
          onRequestSupervisorAuth={(req) => setSupervisorAuthRequest(req)}
        />
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUPERVISOR AUTHORIZATION MODAL
      ───────────────────────────────────────────────────────────── */}
      

      <PosSupervisorAuthModal
        isOpen={Boolean(supervisorAuthRequest)}
        request={supervisorAuthRequest}
        restaurantId={restaurantId}
        branchName={branchName}
        requestingUser={{
          id: currentUser?.id,
          name: currentUser?.name || 'Waiter',
          role: currentUser?.role || 'waiter'
        }}
        onClose={() => setSupervisorAuthRequest(null)}
      />

      <ThermalReceiptPreviewModal
        isOpen={isReceiptPreviewOpen}
        onClose={() => setIsReceiptPreviewOpen(false)}
        data={receiptPreviewData}
      />

      {/* PWA Install Modal */}
      <PwaInstallModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
        deferredPrompt={deferredInstallPrompt}
      />

      {/* POS 86 MISSING ITEMS MODAL (VIEW DIVIDED BY MENU & INGREDIENTS) */}
      <Pos86Modal
        isOpen={is86ModalOpen}
        onClose={() => setIs86ModalOpen(false)}
        items={combined86Items}
        conceptName={currentUser?.concept_name || 'NÉO'}
        branchName={branchName}
        onRefresh={refetch86}
      />

      {/* FULL MENU PRODUCT SEARCH MODAL WITH TOUCH KEYBOARD */}
      <ProductSearchModal
        isOpen={isProductSearchModalOpen}
        onClose={() => setIsProductSearchModalOpen(false)}
        onSelectProduct={(prod) => {
          if (view !== 'ticket' || !activeTableContext) {
            showNotification('⚠️ Please select and open a table first before adding items to the ticket.', 'error');
            return;
          }
          if (isReadOnlyTable) {
            showNotification(`🔒 Table ${activeTableContext.tableCode} belongs to ${activeTableContext.waiterName}. Read-only mode.`, 'error');
            return;
          }
          handleAddItem(prod);
        }}
        productsCatalog={products}
        restaurantId={restaurantId}
        conceptId={activeConceptId}
        isProduct86d={isProduct86d}
      />

      {/* LONG-PRESS PRODUCT DETAILS POPUP */}
      <PosProductDetailsModal
        product={previewProduct?.product || null}
        isUnavailable={previewProduct?.isUnavailable}
        onClose={() => setPreviewProduct(null)}
      />

      {/* STAFF MEAL EMPLOYEE SELECTION MODAL (MANDATORY CUSTOMER FOR STAFF MEAL) */}
      <StaffMealEmployeeModal
        isOpen={isStaffMealModalOpen}
        onClose={() => {
          setIsStaffMealModalOpen(false);
          setPendingStaffMealProduct(null);
        }}
        onSelectEmployee={(emp) => {
          setSelectedStaffMealEmployee(emp);
          showNotification(`👤 Staff Meal assigned to ${emp.name} (Credit Only)`, 'info');
          if (pendingStaffMealProduct) {
            const prodToAdd = pendingStaffMealProduct;
            setPendingStaffMealProduct(null);
            triggerAddItemOrModifier(prodToAdd);
          }
        }}
        selectedEmployee={selectedStaffMealEmployee}
        restaurantId={restaurantId}
        branchName={branchName}
      />

      {/* WAITER SHIFT HANDOVER MODAL (TRANSFER ALL TABLES BETWEEN WAITERS WITH PIN APPROVAL) */}
      <WaiterHandoverModal
        isOpen={isHandoverModalOpen}
        onClose={() => setIsHandoverModalOpen(false)}
        restaurantId={restaurantId}
        branchId={branchId}
        branchName={branchName}
        currentUser={{
          id: currentUser?.id,
          name: currentUser?.name || 'Waiter',
          role: currentUser?.role || 'waiter'
        }}
        onSuccess={({ fromWaiterName, toWaiterName, transferredCount }) => {
          showNotification(
            `✅ Transferred ${transferredCount} table${transferredCount === 1 ? '' : 's'} from ${fromWaiterName} to ${toWaiterName}!`,
            'success'
          );
          refreshFloorTablesList().catch(() => {});
        }}
      />
    </div>
  );
}
