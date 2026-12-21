import { loadPreparingOrders, isFutureScheduled } from '../pos/services/preparingOrders';
import { restoreModifiers } from '../pos/services/posInventory';
import InventorySyncNotice from '../pos/components/InventorySyncNotice';

import React, { useState, useEffect, useRef, useMemo } from "react";
import { api } from "../api/client";
import { supabase, getGlobalRestaurantId, setGlobalRestaurantId } from "../api/supabase";
import { sessionLogger } from "../utils/sessionLogger";

import { resolveCommerceBranchLink, getBranchCapabilities } from "../pos/services/branchMapping";
import type { CommerceBranchLink } from "../pos/types/commerce";
import type { BranchCapabilities } from "../pos/services/branchMapping";
import { TablesScreen, getOrCreateTableAndSession, loadFloorState, closeTableSession, requestBill, deleteTable } from "../pos/tables";
import type { PosTable } from "../pos/tables";
import { BranchMappingAlert } from "../pos/components/BranchMappingAlert";
import { usePos86, type Pos86Item } from "../pos/hooks/usePos86";
import { usePosUpsell } from "../pos/hooks/usePosUpsell";
import { UpsellRecommendationBar } from "../pos/components/UpsellRecommendationBar";
import { DiscountManagerModal } from "../pos/components/DiscountManagerModal";
import {
  type PosDiscountRule,
  getRestaurantDiscounts,
  getApplicableDiscounts,
  calculateDiscountAmount
} from "../pos/services/discountService";
import { usePosShift } from "../pos/hooks/usePosShift";
import { OpenShiftModal } from "../pos/components/OpenShiftModal";
import { CloseShiftModal } from "../pos/components/CloseShiftModal";
import { OverdueShiftModal } from "../pos/components/OverdueShiftModal";
import { ManagerHeldShiftsModal } from "../pos/components/ManagerHeldShiftsModal";
import type { ShiftCashRecord } from "../pos/services/shiftCashBridge";
import { resolveShiftEligibility, getClosedAmShift, getDrawerTerminalAliases } from "../pos/services/shiftCashBridge";
import { loadShiftReportingPeriod } from '../pos/services/shiftReportingPeriod';
import { DailyPaymentsModal } from "../pos/components/DailyPaymentsModal";
import { SupplierInvoicesModal } from "../pos/components/SupplierInvoicesModal";
import { ConceptCashModal } from "../pos/components/ConceptCashModal";
import { DriverHandoverModal } from "../pos/components/DriverHandoverModal";
import { ShiftReportModal } from "../pos/components/ShiftReportModal";
import PosPinScreen from "../pos/components/PosPinScreen";
import { DailyBranchControlScreen } from "../pos/components/DailyBranchControlScreen";
import { PilotIncidentLog } from "../pos/components/PilotIncidentLog";
import type { PilotIncident } from "../pos/components/PilotIncidentLog";
import type { ShiftReconciliationSummary } from "../pos/services/shiftReconciliationService";
import { calculateShiftReconciliation } from "../pos/services/shiftReconciliationService";
import { ShiftStatusBadge } from "../pos/components/ShiftStatusBadge";
import { executeVoidTransaction } from "../pos/services/voidBridge";
import type { CanceledItemDetail } from "../pos/services/voidBridge";
import { VoidItemModal } from "../pos/components/VoidItemModal";
import { OrdersHubScreen } from "../pos/orders/OrdersHubScreen";
import { PaymentModal, RefundModal } from "../pos/payments";
import { TerminalPaymentModal } from "../pos/components/TerminalPaymentModal";
import { StaffMealEmployeeModal } from "../pos/components/StaffMealEmployeeModal";
import {
  isStaffMealProduct,
  hasStaffMealItems,
  type StaffMealEmployee
} from "../pos/services/staffMealService";
import { DigitalReceiptPreviewModal, type DigitalReceiptOrderData } from "../pos/components/DigitalReceiptPreviewModal";
import { ThermalReceiptPreviewModal, type ThermalReceiptData } from "../pos/components/ThermalReceiptPreviewModal";
import { OpenItemModal, type OpenItemData } from "../pos/components/OpenItemModal";
import { useRestaurantTheme } from "../pos/theme/useRestaurantTheme";
import {
  buildPreparationPrintJobs,
  buildMainBillPrintJob,
  buildCancellationPrintJobs,
  dispatchPhysicalPrintJobs,
  loadBranchPrinterConfig,
  isCourseHoldItem,
  getPrintedTicketsHistory,
  isVirtualPrintModeActive
} from "../pos/services/ticketRoutingService";

const safeTimeoutSignal = (ms: number) => typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? safeTimeoutSignal(ms) : undefined;
import { fireOrderRound, getBranchLocationKey, KdsScreen } from "../pos/kds";
import { Search } from 'lucide-react';
import { CustomerSearchModal } from "../pos/components/CustomerSearchModal";
import { ScheduleDateTimePicker } from "../pos/components/ScheduleDateTimePicker";
import { ProductSearchModal } from "../pos/components/ProductSearchModal";
import {
  hasPosPermission,
  loadRestaurantRolePermissions,
  type PosPermissionKey
} from "../pos/services/posPermissionService";
import {
  PosSupervisorAuthModal,
  type SupervisorAuthRequest
} from "../pos/components/PosSupervisorAuthModal";
import { TableTransferModal } from "../pos/components/TableTransferModal";
import { ConceptWorkspaceSwitcher } from "../pos/components/ConceptWorkspaceSwitcher";
import FullscreenToggleButton from "../pos/components/FullscreenToggleButton";
import { exitPosFullscreen } from "../pos/utils/fullscreenLock";
import { usePosAutoFit } from "../pos/hooks/usePosAutoFit";
import { posWorkspaceService, KNOWN_CONCEPT_PROFILES, type TerminalWorkspaceState } from "../pos/services/posWorkspaceService";
import { Pos86Modal } from "../pos/components/Pos86Modal";
import PosProductDetailsModal from "../pos/components/PosProductDetailsModal";
import NewAppOrderNotificationModal from "../pos/components/NewAppOrderNotificationModal";
import { useLongPress } from "../pos/hooks/useLongPress";
import { useIncomingAppOrderAlert } from "../pos/hooks/useIncomingAppOrderAlert";
import { useIncomingCallAlert, type IncomingCallEvent } from "../pos/hooks/useIncomingCallAlert";
import { IncomingCallPopup, type IncomingCallOrderSelection } from "../pos/components/IncomingCallPopup";
import { Customer360Drawer, type Customer360OrderStartPayload, type RepeatOrderResult } from "../pos/components/Customer360Drawer";
import type { Customer360Address, Customer360Order } from "../pos/services/customer360Service";
import { CustomerRequestsModal } from "../pos/components/CustomerRequestsModal";
import { AccountDuesModal } from "../pos/components/AccountDuesModal";
import { DailyDeadlineReminderModal } from "../pos/components/DailyDeadlineReminderModal";
import {
  listCustomerRequests,
  loadDuePreOrders,
  isRequestDueOrOverdue,
  type CustomerRequest,
  type DuePreOrder,
} from "../pos/services/customerRequestsService";
import { businessDay } from "../pos/services/preparingOrders";

interface PosTerminalScreenProps {
  user?: any;
  onExit?: () => void;
}

import { COMMERCE_API_BASE, DRIVER_DISPATCH_API_BASE, HAS_COMMERCE_API } from "../pos/config";
import { fetchPosCatalog, resolveEffectivePosPrice, resolveEffectivePosImage, type PosProduct } from "../pos/services/posCatalogService";
import { fetchPosScreens, savePosScreens, TILE_COLORS, calculateDynamicGrid, getGridButtonDensity } from "../pos/services/posScreenService";
import type { PosScreen, PosScreenButton } from "../pos/types/posScreen";
import {
  createDirectOrder,
  updateDirectOrderStatus,
  fetchDirectOrders,
  fetchOrderWithItems,
  claimDirectOrder,
  reversePosOrderInventory,
  resolveCanonicalSalesChannel
} from "../pos/services/posOrderService";
import { enqueueSyncTask, executeHoldSyncNow } from "../pos/services/posBackgroundSyncService";


const FAVORITE_PRODUCT_NAMES = [
  "caesar loaded wrap",
  "crispy loaded wrap",
  "beef quesa",
  "fries",
  "pepsi",
  "diet pepsi",
  "chocolate load",
  "banoffee overload",
  // Bistro popular items
  "boulette aux trois fromages",
  "steak-frites",
  "risotto",
  "lemonade",
  "burger",
  "espresso",
  "poulet croquant",
  "salade"
];

const partitionCustomizations = (customizations) => {
  const addons = [];
  const removals = [];

  if (!customizations) return { addons, removals };

  let parsed = customizations;
  // Unwrap nested JSON strings if any (e.g. from DB or nested serialization)
  while (typeof parsed === "string") {
    const trimmed = parsed.trim();
    if (
      (trimmed.startsWith("[") && trimmed.endsWith("]")) ||
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith('"') && trimmed.endsWith('"'))
    ) {
      try {
        parsed = JSON.parse(trimmed);
      } catch (e) {
        break;
      }
    } else {
      break;
    }
  }

  let itemsList = [];
  if (Array.isArray(parsed)) {
    itemsList = parsed;
  } else if (typeof parsed === "string") {
    itemsList = parsed.split(",").map((s) => s.trim());
  } else if (parsed && typeof parsed === "object") {
    itemsList = [parsed];
  }

  itemsList.forEach((c) => {
    if (!c) return;
    let obj = c;
    if (typeof c === "string") {
      let str = c.trim();
      if (str.startsWith("{") && str.endsWith("}")) {
        try {
          obj = JSON.parse(str);
        } catch (e) {
          obj = { name: str };
        }
      } else {
        obj = { name: str };
      }
    }

    const rawName = (obj.name || obj.ingredient || obj.customization_name || "").trim();
    if (!rawName) return;
    const nameStr = obj.parent_option_name ? `${obj.parent_option_name} → ${rawName}` : rawName;

    const nameLower = nameStr.toLowerCase();
    const groupLower = (obj.option_group_name || "").toLowerCase();
    const typeLower = (obj.customization_type || obj.type || "").toLowerCase();

    const isRemoval =
      typeLower === "remove" ||
      groupLower.includes("remove") ||
      nameLower.startsWith("no ") ||
      nameLower.startsWith("no-") ||
      nameLower.startsWith("remove ") ||
      nameLower.startsWith("without ");

    let cleanName = nameStr;
    if (isRemoval) {
      cleanName = cleanName.replace(/^(no\s+|no-|remove\s+|without\s+)/i, "").trim();
    }

    const isInc = Boolean(
      obj.option_group_name?.toLowerCase().includes('included') ||
      obj.name?.toLowerCase().includes('(included)') ||
      obj.ingredient?.toLowerCase().includes('(included)') ||
      obj.is_default
    );
    const qty = Number(obj.quantity || obj.qty || 1);
    const displayName = !isInc && qty > 1 ? `${nameStr} ×${qty}` : nameStr;

    if (isRemoval) {
      removals.push(cleanName || nameStr);
    } else {
      addons.push(displayName);
    }
  });

  return { addons, removals };
};

// OVR LOAD Tablet POS System v2.6.0 - Auto WhatsApp Location Sync
export default function PosTerminalScreen({ user, onExit }: PosTerminalScreenProps) {
  const { primaryColor, primaryHover, primaryText } = useRestaurantTheme();

  // Screen Auto-Fit Engine (automatically adapts layout and popups to any resolution without scrolling)
  const {
    scale: autoFitScale,
    isAutoFit,
    toggleAutoFit,
    containerStyle: autoFitContainerStyle,
    isPortrait
  } = usePosAutoFit({ baseWidth: 1366, baseHeight: 768, minScale: 0.5 });

  // FLOW Branch Mapping State
  const [commerceBranchLink, setCommerceBranchLink] = useState<CommerceBranchLink | null>(null);
  const [branchMappingError, setBranchMappingError] = useState<string | null>(null);
  const [isResolvingBranch, setIsResolvingBranch] = useState(true);

  // Dynamic Restaurant & Branch Identity Resolution (Lifted to top for strict tenant isolation)
  const currentRestaurantId =
    commerceBranchLink?.restaurant_id ||
    user?.restaurant_id ||
    user?.restaurants?.id ||
    getGlobalRestaurantId() ||
    '79256f11-a9f8-4fec-901d-69baf929762d';

  const currentRestaurantName =
    user?.restaurants?.name ||
    (currentRestaurantId === '4c0ed960-e459-42c4-962f-41229a2d3783' ? 'The Bistro' : 'Neo Beirut');

  // Sync global restaurant context for Supabase tenant header
  useEffect(() => {
    if (currentRestaurantId) {
      setGlobalRestaurantId(currentRestaurantId);
    }
  }, [currentRestaurantId]);

  // Available Commerce Branches & Selection State
  const [availableCommerceBranches, setAvailableCommerceBranches] = useState<any[]>([]);
  const [isBranchSwitcherOpen, setIsBranchSwitcherOpen] = useState(false);
  const [selectedTerminalBranch, setSelectedTerminalBranch] = useState<string | null>(() => {
    try {
      return localStorage.getItem('flow_pos_selected_branch') || null;
    } catch {
      return null;
    }
  });

  // Query all active commerce branch links strictly for current restaurant
  useEffect(() => {
    const fetchAvailableBranches = async () => {
      try {
        let query = supabase.from('commerce_branch_links').select('*').eq('active', true);
        if (currentRestaurantId) {
          query = query.eq('restaurant_id', currentRestaurantId);
        }
        const { data } = await query;
        if (data && data.length > 0) {
          setAvailableCommerceBranches(data);
        }
      } catch (err) {
        console.warn("Could not load available commerce branches:", err);
      }
    };
    fetchAvailableBranches();
  }, [currentRestaurantId]);

  // Main POS Navigation: SELL vs TABLES vs ORDERS vs KDS
  const [posActiveView, setPosActiveView] = useState<'sell' | 'tables' | 'orders' | 'kds'>(() => {
    if (typeof window !== 'undefined' && window.location.hash.toLowerCase().includes('orders')) {
      return 'orders';
    }
    if (typeof window !== 'undefined' && window.location.hash.toLowerCase().includes('kds')) {
      return 'kds';
    }
    return 'sell';
  });

  useEffect(() => {
    const handleHashCheck = () => {
      if (typeof window !== 'undefined' && window.location.hash.toLowerCase().includes('orders')) {
        setPosActiveView('orders');
      }
    };
    window.addEventListener('hashchange', handleHashCheck);
    return () => window.removeEventListener('hashchange', handleHashCheck);
  }, []);
  const [branchCapabilities, setBranchCapabilities] = useState<BranchCapabilities | null>(null);
  const [activeTableContext, setActiveTableContext] = useState<{
    orderId?: number | string | null;
    tableCode: string;
    sessionId?: string;
    tableId?: string;
    isNewlyCreated?: boolean;
    guestCount?: number;
    waiterName?: string;
    isExistingOccupied?: boolean;
  } | null>(null);

  // Quick Table Input State (Type table # on-demand)
  const [quickTableInput, setQuickTableInput] = useState("");
  const [isQuickTableLoading, setIsQuickTableLoading] = useState(false);

  // Live Floor Tables
  const tableNavigationSaving = useRef(false);
  const [isSavingTableNavigation, setIsSavingTableNavigation] = useState(false);
  const [branchFloorTables, setBranchFloorTables] = useState<PosTable[]>([]);
  const [openTablesCount, setOpenTablesCount] = useState<number | null>(null);

  const fallbackOccupiedTablesCount = branchFloorTables.filter(
    (t: any) => t.status && t.status !== 'free' && t.status !== 'available' && t.status !== 'inactive'
  ).length;
  const effectiveActiveTablesCount = openTablesCount !== null ? openTablesCount : fallbackOccupiedTablesCount;

  // Cashier PIN Lock & Fast Switch States
  const [activeCashier, setActiveCashier] = useState<any>(() => {
    try {
      if (localStorage.getItem('flow_pos_locked') === 'true') {
        return null;
      }
      const saved = localStorage.getItem('pos_current_cashier');
      if (saved) return JSON.parse(saved);
    } catch {}
    return user || null;
  });
  const [isCashierModalOpen, setIsCashierModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);

  // Customer Search Modal State
  const [customerSearchTab, setCustomerSearchTab] = useState<'phone' | 'name'>('phone');
  const [isCustomerSearchOpen, setIsCustomerSearchOpen] = useState(false);

  // Customer Requests & Daily Deadline Reminder State
  const [customerRequests, setCustomerRequests] = useState<CustomerRequest[]>([]);
  const [customerRequestsLoading, setCustomerRequestsLoading] = useState(false);
  const [customerRequestsTableMissing, setCustomerRequestsTableMissing] = useState(false);
  const [duePreOrders, setDuePreOrders] = useState<DuePreOrder[]>([]);
  const [isRequestsModalOpen, setIsRequestsModalOpen] = useState(false);
  const [isDailyReminderOpen, setIsDailyReminderOpen] = useState(false);
  // Admin & Role helper (evaluate strictly against activeCashier when unlocked via PIN, never leak device owner flags onto a waiter)
  const effectivePosStaff = activeCashier || user;
  const currentUserRole = (effectivePosStaff?.role || '').toLowerCase();
  const isManager =
    currentUserRole === 'admin' ||
    currentUserRole === 'manager' ||
    currentUserRole === 'superadmin' ||
    currentUserRole === 'supervisor' ||
    currentUserRole === 'floor_supervisor' ||
    Boolean((effectivePosStaff as any)?.is_super_admin) ||
    Boolean((effectivePosStaff as any)?.is_manager);
  const isAdmin =
    currentUserRole === 'admin' ||
    currentUserRole === 'superadmin' ||
    Boolean((effectivePosStaff as any)?.is_super_admin) ||
    Boolean((effectivePosStaff as any)?.is_admin);
  const isTableAdmin = isAdmin || isManager || Boolean((effectivePosStaff as any)?.can_manage_tables);

  // Read-only lock when viewing a table opened by another waiter (view basket & print bill only; no edit/add/transfer)
  const isReadOnlyOtherWaiterTable = useMemo(() => {
    const tableWaiter = (activeTableContext?.waiterName || '').trim().toLowerCase();
    if (!tableWaiter || ['cashier', 'staff', 'unassigned', 'waiter'].includes(tableWaiter)) return false;
    if (isManager || isAdmin) return false;
    if (hasPosPermission(effectivePosStaff, 'edit_other_tables')) return false;
    const staffName = (effectivePosStaff?.name || (effectivePosStaff as any)?.display_name || '').trim().toLowerCase();
    if (!staffName) return false;
    return tableWaiter !== staffName;
  }, [activeTableContext?.waiterName, isManager, isAdmin, effectivePosStaff]);

  // Multi-Concept Workspace State (Phase 2)
  const [workspaceState, setWorkspaceState] = useState<TerminalWorkspaceState>(() => {
    return posWorkspaceService.getInitialWorkspaceState(user);
  });
  // Separate draft carts per concept to prevent discarding cashier work during switching
  const [conceptDraftCarts, setConceptDraftCarts] = useState<Record<string, any[]>>({});

  const handleWorkspaceChanged = async (newState: TerminalWorkspaceState) => {
    const prevConceptId = workspaceState.activeConcept.id;
    const nextConceptId = newState.activeConcept.id;

    // 1. Preserve active cart items for current concept
    setConceptDraftCarts(prev => ({
      ...prev,
      [prevConceptId]: ticketItems
    }));

    // 2. Restore preserved draft cart for target concept (if any)
    const preservedItems = conceptDraftCarts[nextConceptId] || [];
    setTicketItems(preservedItems);
    setWorkspaceState(newState);
    setHasPromptedShiftClosed(false);
    if (prevConceptId !== nextConceptId) {
      setCustomer360State({ isOpen: false, callEvent: null, phone: null, customerId: null });
    }

    try {
      const data = await fetchPosCatalog(currentRestaurantId, currentBranchId || commerceBranchLink?.flow_branch_id, newState.activeConcept.id);
      if (data.categories) setCategories(data.categories);
      if (data.products) setProducts(data.products);
      if (data.settings) {
        if (data.settings.toters_discount_percent !== undefined) {
          setTotersDiscountPercent(data.settings.toters_discount_percent);
          setConceptChannelAgreements(prev => ({
            ...prev,
            [newState.activeConcept.id]: {
              ...(prev[newState.activeConcept.id] || { noknokCommissionPct: 15, whatsappPromoPct: 0, pickupDiscountPct: 0 }),
              totersCommissionPct: data.settings.toters_discount_percent
            }
          }));
        }
        if (data.settings.noknok_discount_percent !== undefined) {
          setNoknokDiscountPercent(data.settings.noknok_discount_percent);
          setConceptChannelAgreements(prev => ({
            ...prev,
            [newState.activeConcept.id]: {
              ...(prev[newState.activeConcept.id] || { totersCommissionPct: 27.5, whatsappPromoPct: 0, pickupDiscountPct: 0 }),
              noknokCommissionPct: data.settings.noknok_discount_percent
            }
          }));
        }
      }

      // Rebuild touch screen matrix specifically for the newly activated concept
      try {
        const screens = await fetchPosScreens(currentRestaurantId, data.categories || [], data.products || [], newState.activeConcept.id);
        setPosScreens(screens);
        const rootScreen = screens.find((s) => s.isRoot) || screens[0];
        if (rootScreen) {
          setScreenStack([]);
          setCurrentScreenId(rootScreen.id);
        }
        fetchBranchStatusAndPrompt(newState.activeConcept);
      } catch (screenErr) {
        console.error('Failed to rebuild screen matrix for concept:', screenErr);
      }
    } catch (err) {
      console.error('Failed to reload catalog for concept:', err);
    }
  };

  // Synchronize workspace to cashier's assigned concept upon login
  useEffect(() => {
    const targetUser = activeCashier || user;
    if (!targetUser) return;

    const syncConceptFromUser = async () => {
      let uConcept = targetUser.concept || targetUser.concept_id || targetUser.assigned_concept;
      let canSwitch = targetUser.can_switch_concepts;

      // If concept is missing or 'ALL', lookup from shared Supabase restaurants.settings.user_concepts
      if (!uConcept || uConcept === 'ALL') {
        try {
          const restId = currentRestaurantId || '79256f11-a9f8-4fec-901d-69baf929762d';
          const { data: restData } = await supabase
            .from('restaurants')
            .select('settings')
            .eq('id', restId)
            .maybeSingle();
          const remoteUserConcepts = restData?.settings?.user_concepts;
          if (remoteUserConcepts && remoteUserConcepts[targetUser.id]) {
            uConcept = remoteUserConcepts[targetUser.id].concept;
            if (remoteUserConcepts[targetUser.id].can_switch_concepts !== undefined) {
              canSwitch = remoteUserConcepts[targetUser.id].can_switch_concepts;
            }
          }
        } catch (e) {}
      }

      const uName = (targetUser.name || '').toUpperCase();
      let targetProfile: any = null;

      if (uConcept && uConcept !== 'ALL') {
        targetProfile = Object.values(KNOWN_CONCEPT_PROFILES).find(
          c => c.id === uConcept || c.code === String(uConcept).toUpperCase() || c.receipt_prefix === String(uConcept).toUpperCase()
        );
      } else if (uName.includes('OVRLOAD') || uName.includes('OVR')) {
        targetProfile = KNOWN_CONCEPT_PROFILES['00000000-0000-0000-0000-000000000002'];
        canSwitch = false;
      } else if (uName.includes('WICKD') || uName.includes('WCK')) {
        targetProfile = KNOWN_CONCEPT_PROFILES['00000000-0000-0000-0000-000000000003'];
        canSwitch = false;
      }

      if (targetProfile && targetProfile.id !== workspaceState.activeConcept.id) {
        handleWorkspaceChanged({
          ...workspaceState,
          activeConcept: targetProfile,
          allowedConcepts: canSwitch ? Object.values(KNOWN_CONCEPT_PROFILES) : [targetProfile],
          lastSwitchedAt: new Date().toISOString()
        });
      }
    };

    syncConceptFromUser();
  }, [activeCashier?.id, activeCashier?.name, activeCashier?.concept, user?.id]);

  // Navigation: Reset menu back to products main page
  const handleResetToMainMenu = () => {
    const root = posScreens.find(s => s.isRoot) || posScreens[0];
    if (root) {
      setScreenStack([]);
      setCurrentScreenId(root.id);
    }
  };
  const resolveActiveBranch = async (explicitBranch?: string) => {
    setIsResolvingBranch(true);
    setBranchMappingError(null);

    // Determine candidate branch:
    // 1. Explicit argument
    // 2. Persisted terminal selection
    // 3. Active cashier's assigned branch (if not 'All')
    // 4. User's assigned branch (if not 'All')
    let branchToResolve = explicitBranch || selectedTerminalBranch;

    // Validate that candidate branch belongs to current restaurant if available
    if (availableCommerceBranches.length > 0 && branchToResolve) {
      const match = availableCommerceBranches.some(
        (b) => b.flow_branch_name?.toLowerCase() === branchToResolve?.toLowerCase() ||
               b.flow_branch_id === branchToResolve ||
               b.external_branch_name?.toLowerCase() === branchToResolve?.toLowerCase()
      );
      if (!match) {
        // Switch to the first valid branch for this restaurant
        branchToResolve = availableCommerceBranches[0].flow_branch_name;
        setSelectedTerminalBranch(branchToResolve);
      }
    }

    if (!branchToResolve || branchToResolve.toLowerCase() === 'all') {
      if (activeCashier?.branch && activeCashier.branch.toLowerCase() !== 'all') {
        branchToResolve = activeCashier.branch;
      } else if (user?.branch && user.branch.toLowerCase() !== 'all') {
        branchToResolve = user.branch;
      } else if (availableCommerceBranches.length > 0) {
        branchToResolve = availableCommerceBranches[0].flow_branch_name;
      } else {
        branchToResolve = '';
      }
    }

    if (!branchToResolve) {
      setCommerceBranchLink(null);
      setBranchMappingError("No active branch selected for this terminal.");
      setIsResolvingBranch(false);
      return;
    }

    const { link, error } = await resolveCommerceBranchLink(branchToResolve, 'ovrload');
    if (link) {
      // Validate that the resolved branch belongs to the user's active restaurant (unless superadmin)
      if (currentRestaurantId && link.restaurant_id && link.restaurant_id !== currentRestaurantId && user?.role?.toLowerCase() !== 'superadmin') {
        setCommerceBranchLink(null);
        setSelectedTerminalBranch(null);
        try { localStorage.removeItem('flow_pos_selected_branch'); } catch {}
        setBranchMappingError("Selected branch does not belong to your active restaurant.");
        setIsResolvingBranch(false);
        return;
      }

      setCommerceBranchLink(link);
      setSelectedTerminalBranch(link.flow_branch_name);
      try { localStorage.setItem('flow_pos_selected_branch', link.flow_branch_name); } catch {}
      setBranchMappingError(null);
    } else {
      setCommerceBranchLink(null);
      setBranchMappingError(error || `Branch "${branchToResolve}" has no mapped commerce branch.`);
    }

    // Query authoritative branch capabilities (dine_in, table_service)
    const branchIdentifier = link?.flow_branch_id || user?.branch_id || branchToResolve;
    const { success: capSuccess, capabilities } = await getBranchCapabilities(branchIdentifier);
    if (capSuccess && capabilities) {
      setBranchCapabilities(capabilities);
      if (!capabilities.table_service && posActiveView === 'tables') {
        setPosActiveView('sell');
      }
    } else {
      setBranchCapabilities(null);
    }

    setIsResolvingBranch(false);
  };

  const handleSelectTerminalBranch = async (branchName: string) => {
    setSelectedTerminalBranch(branchName);
    try {
      localStorage.setItem('flow_pos_selected_branch', branchName);
    } catch {}
    if (activeCashier) {
      setActiveCashier((prev: any) => prev ? { ...prev, branch: branchName } : null);
    }
    setIsBranchSwitcherOpen(false);
    await resolveActiveBranch(branchName);
  };

  useEffect(() => {
    resolveActiveBranch();
  }, [user?.branch, activeCashier?.branch, user?.restaurant_id]);

  // FLOW 86 Dynamic Availability Hook
  const { isProduct86d, isCustomization86d, unavailableProductIds, active86Items = [], refetch86 } = usePos86(
    commerceBranchLink?.flow_branch_name || user?.branch || "Badaro",
    workspaceState?.activeConcept?.id
  );

  // Persistent POS terminal identity (from localStorage or hardware station ID)
  const [persistentTerminalId] = useState<string>(() => {
    try {
      const stored = localStorage.getItem('flow_pos_terminal_id');
      if (stored && stored.trim()) return stored.trim();
      const generated = 'FLOW-TERM-' + (commerceBranchLink?.location_key || '01').toUpperCase();
      localStorage.setItem('flow_pos_terminal_id', generated);
      return generated;
    } catch {
      return 'FLOW-TERM-01';
    }
  });

  // Dynamic Branch Identity Resolution
  const candidateBranch = commerceBranchLink?.flow_branch_name || selectedTerminalBranch;
  const userBranchClean = (user?.branch && user.branch.toLowerCase() !== 'all') ? user.branch : undefined;
  const activeCashierBranchClean = (activeCashier?.branch && activeCashier.branch.toLowerCase() !== 'all') ? activeCashier.branch : undefined;

  const currentBranchName =
    candidateBranch ||
    userBranchClean ||
    activeCashierBranchClean ||
    '';

  const currentBranchId =
    commerceBranchLink?.flow_branch_id ||
    branchCapabilities?.branchId ||
    user?.branch_id ||
    activeCashier?.branch_id ||
    '';

  const refreshFloorTables = async () => {
    const flowBranchId = currentBranchId || commerceBranchLink?.flow_branch_id || branchCapabilities?.branchId || '';
    if (flowBranchId) {
      try {
        const res = await loadFloorState(flowBranchId);
        if (res.success && res.tables) {
          setBranchFloorTables(res.tables);
        }
      } catch (err) {
        console.warn("Could not load floor tables for keypad:", err);
      }
    }
  };

  useEffect(() => {
    refreshFloorTables();
  }, [currentBranchId, commerceBranchLink, branchCapabilities]);

  // Dynamically refresh floor table states whenever table sessions or orders change
  useEffect(() => {
    const handleTableChange = () => {
      refreshFloorTables();
    };
    window.addEventListener('flow:table_settled', handleTableChange);
    window.addEventListener('flow:order_created', handleTableChange);
    window.addEventListener('flow:table_transferred', handleTableChange);
    window.addEventListener('flow:order_settled', handleTableChange);
    return () => {
      window.removeEventListener('flow:table_settled', handleTableChange);
      window.removeEventListener('flow:order_created', handleTableChange);
      window.removeEventListener('flow:table_transferred', handleTableChange);
      window.removeEventListener('flow:order_settled', handleTableChange);
    };
  }, [currentBranchId, commerceBranchLink, branchCapabilities]);

  // FLOW Shift Cash State & Bridge
  const {
    activeShift,
    isShiftOpen,
    isOverdueShift,
    loading: shiftLoading,
    checkShift,
    isOpenShiftModalOpen,
    setIsOpenShiftModalOpen,
    isCloseShiftModalOpen,
    setIsCloseShiftModalOpen,
    isShiftReportModalOpen,
    setIsShiftReportModalOpen,
    isOverdueModalOpen,
    setIsOverdueModalOpen,
    isManagerHeldShiftsModalOpen,
    setIsManagerHeldShiftsModalOpen,
    heldShifts,
    heldShiftsCount,
    refreshHeldShifts,
    reportModalMode,
    setReportModalMode,
    openXReport,
    handleOpenShift,
    handleCloseShift,
    handleHoldShift
  } = usePosShift(
    currentBranchName || commerceBranchLink?.flow_branch_name || user?.branch || "Badaro",
    activeCashier?.name || user?.name || "Cashier",
    persistentTerminalId || 'FLOW-TERM-01',
    currentBranchId || commerceBranchLink?.flow_branch_id || '9c214659-9cc7-4f33-b115-cbbb8a823a94',
    currentRestaurantId || '79256f11-a9f8-4fec-901d-69baf929762d',
    workspaceState.activeConcept?.id
  );

  const [auditShiftTarget, setAuditShiftTarget] = useState<ShiftCashRecord | null>(null);
  const [isDailyPaymentsModalOpen, setIsDailyPaymentsModalOpen] = useState(false);
  const [isAccountDuesModalOpen, setIsAccountDuesModalOpen] = useState(false);
  const [isSupplierInvoicesModalOpen, setIsSupplierInvoicesModalOpen] = useState(false);
  const [isConceptCashModalOpen, setIsConceptCashModalOpen] = useState(false);
  const [terminalHandoverOrder, setTerminalHandoverOrder] = useState<any | null>(null);
  const [is86ModalOpen, setIs86ModalOpen] = useState(false);

  // Auto popup for closed shift after cashier logs in with PIN
  const [hasPromptedShiftClosed, setHasPromptedShiftClosed] = useState(false);

  useEffect(() => {
    if (!isResolvingBranch && !shiftLoading) {
      if (isOverdueShift) {
        setIsOpenShiftModalOpen(false);
        setIsOverdueModalOpen(true);
      } else if (isShiftOpen) {
        setIsOpenShiftModalOpen(false);
      } else if (!hasPromptedShiftClosed) {
        setHasPromptedShiftClosed(true);
        setIsOpenShiftModalOpen(true);
      }
    }
  }, [isResolvingBranch, shiftLoading, isShiftOpen, isOverdueShift, hasPromptedShiftClosed]);

  // Shift Eligibility & Opening Float Handover State
  const [shiftEligibility, setShiftEligibility] = useState<{
    allowedShift: 'AM' | 'PM';
    isAmEnabled: boolean;
    isPmEnabled: boolean;
    reason: string;
    prefillUsd: number | null;
    prefillLbp: number | null;
    prefillSource: 'AM' | 'PM' | null;
  }>({
    allowedShift: 'AM',
    isAmEnabled: true,
    isPmEnabled: false,
    reason: '',
    prefillUsd: null,
    prefillLbp: null,
    prefillSource: null,
  });
  const [shiftEligibilityLoading, setShiftEligibilityLoading] = useState(true);
  const [shiftEligibilityError, setShiftEligibilityError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpenShiftModalOpen) {
      setShiftEligibilityLoading(true);
      return;
    }
    let cancelled = false;
    setShiftEligibilityLoading(true);
    setShiftEligibilityError(null);

    resolveShiftEligibility(currentBranchId || currentBranchName, persistentTerminalId, currentRestaurantId, workspaceState.activeConcept?.id)
      .then((eligibility) => {
        if (cancelled) return;
        setShiftEligibility(eligibility);
      })
      .catch((err) => {
        if (!cancelled) {
          setShiftEligibilityError(err?.message || 'Could not verify shift eligibility. Reopen this window to retry.');
        }
      })
      .finally(() => {
        if (!cancelled) setShiftEligibilityLoading(false);
      });

    return () => { cancelled = true; };
  }, [isOpenShiftModalOpen, currentBranchId, currentBranchName, persistentTerminalId, currentRestaurantId, workspaceState.activeConcept?.id]);

  // Phase 6 Shift Closing & Reporting States
  const [lastClosedShift, setLastClosedShift] = useState<any>(null);
  const [shiftReportData, setShiftReportData] = useState<ShiftReconciliationSummary | null>(null);
  const [isDailyControlOpen, setIsDailyControlOpen] = useState(false);
  const [pilotIncidents, setPilotIncidents] = useState<PilotIncident[]>([]);

  const recordIncident = (
    category: 'PRINTER' | 'KDS' | 'COMMERCE_SYNC' | 'PAYMENT' | 'OCC_CONFLICT' | 'TABLE_SYNC',
    severity: 'WARNING' | 'CRITICAL',
    message: string,
    details?: any
  ) => {
    const incident: PilotIncident = {
      id: 'inc-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      timestamp: new Date().toISOString(),
      category,
      severity,
      message,
      details
    };
    setPilotIncidents(prev => [incident, ...prev.slice(0, 19)]);
  };

  // FLOW Void Management State
  const [voidModalState, setVoidModalState] = useState<{
    isOpen: boolean;
    orderId: string | number;
    tableNumber?: string | null;
    items: CanceledItemDetail[];
    voidType: 'item_void' | 'order_cancellation' | 'refund';
    targetItemIndex?: number;
    qtyToVoid?: number;
    onSuccess?: () => void;
  }>({
    isOpen: false,
    orderId: '',
    tableNumber: null,
    items: [],
    voidType: 'order_cancellation',
    targetItemIndex: undefined,
    qtyToVoid: undefined
  });

  const handleExecuteVoid = async (
    reason: string, 
    authorizedBy: string, 
    isWaste?: boolean, 
    reasonCode?: string
  ) => {
    const { orderId, items, voidType, targetItemIndex, qtyToVoid, onSuccess } = voidModalState;
    const branchName = commerceBranchLink?.flow_branch_name || user?.branch || "Cloud Kitchen";

    const result = await executeVoidTransaction({
      voidType,
      branchName,
      orderId,
      tableNumber: voidModalState.tableNumber || activeTableContext?.tableCode || null,
      items,
      reason,
      isWaste: Boolean(isWaste),
      reasonCode,
      cashierName: activeCashier?.name || user?.name || "Cashier",
      authorizedBy,
      orderType: "POS",
      executeCommerceMutation: async (opId?: string) => {
        if (voidType === 'item_void') {
          // If not marked as waste, reverse inventory for the voided item
          if (!isWaste && typeof targetItemIndex === 'number' && ticketItems[targetItemIndex]) {
            const currentItem = ticketItems[targetItemIndex];
            const toRemove = qtyToVoid || currentItem.qty || 1;
            const effectiveBranchId = currentBranchId || commerceBranchLink?.flow_branch_id;
            const isCustom = Boolean(currentItem.is_custom_item || String(currentItem.product_id).startsWith('custom_') || String(currentItem.name || '').toUpperCase().startsWith('DIVERS'));
            if (effectiveBranchId && currentItem.product_id && !isCustom) {
              const stockReversal = await reversePosOrderInventory(
                orderId,
                effectiveBranchId,
                currentItem.line_item_id || 'line-' + targetItemIndex,
                currentItem.product_id,
                toRemove,
                currentRestaurantId,
                reason,
                activeCashier?.name || user?.name
              );
              if (!stockReversal.success) throw new Error(stockReversal.error);
            }
          }

          // Calculate remaining items
          let remaining = [...ticketItems];
          if (typeof targetItemIndex === 'number' && remaining[targetItemIndex]) {
            const currentItem = remaining[targetItemIndex];
            const toRemove = qtyToVoid || currentItem.qty || 1;
            if (toRemove >= currentItem.qty) {
              remaining.splice(targetItemIndex, 1);
            } else {
              remaining[targetItemIndex] = {
                ...currentItem,
                qty: currentItem.qty - toRemove
              };
            }
          }

          const remainingSubtotal = remaining.reduce((sum, it) => sum + (it.unit_price || 0) * (it.qty || 1), 0);
          
          let remainingDiscount = 0;
          if (discountType === 'percent' && discountValInput > 0) {
            remainingDiscount = Number(((remainingSubtotal * discountValInput) / 100).toFixed(2));
          } else if (discountType === 'fixed' && discountValInput > 0) {
            remainingDiscount = Math.min(remainingSubtotal, discountValInput);
          }

          const currentVatRate = isVatSubscribed ? vatRate : 0;
          const remainingVat = isVatSubscribed ? Number(((remainingSubtotal - remainingDiscount) * (currentVatRate / 100)).toFixed(2)) : 0;
          const remainingFee = (!activeTableContext && orderType === 'delivery') ? (Number(deliveryFee) || 0) : 0;
          const remainingTotal = Number((remainingSubtotal - remainingDiscount + remainingVat + remainingFee).toFixed(2));

          if (remaining.length === 0) {
            // All items were voided from order -> cancel the order
            const voidUpdate = await updateDirectOrderStatus(orderId, {
              inventory_void: true,
              status: "cancelled",
              subtotal: 0,
              total: 0,
              items: []
            });
            if (!voidUpdate.success) throw new Error(voidUpdate.error);
            if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('flow:order_cancelled'));
            if (activeTableContext?.sessionId) {
              await closeTableSession(activeTableContext.sessionId).catch(() => {});
            }
          } else {
            // Update order with remaining items
            const voidUpdate = await updateDirectOrderStatus(orderId, {
              inventory_void: true,
              subtotal: remainingSubtotal,
              total: remainingTotal,
              items: remaining.map(it => ({
                line_item_id: it.line_item_id,
                product_id: it.product_id,
                name: it.name,
                quantity: it.qty,
                unit_price: it.unit_price,
                customizations: it.selectedCustomizations || [],
                comment: it.note
              }))
            });
            if (!voidUpdate.success) throw new Error(voidUpdate.error);
          }

          return { success: true };
        }

        // Full order void: if not waste, reverse inventory for all items
        if (!isWaste) {
          const effectiveBranchId = currentBranchId || commerceBranchLink?.flow_branch_id;
          if (effectiveBranchId) {
            for (let i = 0; i < ticketItems.length; i++) {
              const it = ticketItems[i];
              const isCustom = Boolean(it?.is_custom_item || String(it?.product_id).startsWith('custom_') || String(it?.name || '').toUpperCase().startsWith('DIVERS'));
              if (it && it.product_id && !isCustom) {
                const stockReversal = await reversePosOrderInventory(
                  orderId,
                  effectiveBranchId,
                  it.line_item_id || 'line-' + i,
                  it.product_id,
                  it.qty || 1,
                  currentRestaurantId,
                  reason,
                  activeCashier?.name || user?.name
                );
                if (!stockReversal.success) throw new Error(stockReversal.error);
              }
            }
          }
        }

        if (HAS_COMMERCE_API) {
          try {
            const res = await fetch(`${COMMERCE_API_BASE}/api/pos/orders/${orderId}/status`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                status: "cancelled",
                voidReason: reason,
                void_operation_id: opId,
                is_manager_override: true
              })
            });
            const data = await res.json();
            if (res.ok && data.success) {
              return { success: true };
            }
          } catch (e) {
            console.warn("API void mutation failed, falling back to direct database update:", e);
          }
        }

        // Direct update in pos_orders
        await supabase
          .from('pos_orders')
          .update({
            status: "cancelled",
            is_canceled: true,
            special_instructions: reason ? `Voided: ${reason}` : 'Voided',
            updated_at: new Date().toISOString()
          })
          .eq('id', orderId);

        // Also update orders table if present
        await supabase
          .from('orders')
          .update({
            status: "cancelled",
            notes: reason ? `Voided: ${reason}` : 'Voided',
            updated_at: new Date().toISOString()
          })
          .eq('id', orderId);

        if (activeTableContext?.sessionId) {
          await closeTableSession(activeTableContext.sessionId).catch(() => {});
        }

        return { success: true };
      }
    });

    if (result.success) {
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('flow:order_cancelled'));
      // Dispatch Cancellation Tickets to original preparation printers (Phase 5)
      try {
        const cancelledItemsList = (voidType === 'item_void' && typeof targetItemIndex === 'number' && ticketItems[targetItemIndex])
          ? [{ ...ticketItems[targetItemIndex], qty: qtyToVoid || ticketItems[targetItemIndex].qty || 1 }]
          : items;

        const effBranchId = currentBranchId || commerceBranchLink?.flow_branch_id;
        const cancelJobs = await buildCancellationPrintJobs({
          orderMetadata: {
            order_id: orderId,
            concept_name: workspaceState.activeConcept?.name || 'NÉO',
            table_code: activeTableContext?.tableCode,
            table_label: voidModalState.tableNumber || activeTableContext?.tableCode || undefined,
            customer_name: !activeTableContext ? (customerName.trim() || 'Direct Order') : undefined,
            service_type: activeTableContext ? 'dine_in' : (orderType || 'takeout'),
            waiter_name: activeCashier?.name || user?.name || 'Staff'
          },
          cancelledItems: cancelledItemsList,
          branchId: effBranchId || undefined,
          restaurantId: currentRestaurantId,
          productsCatalog: products,
          reason: reason || 'Void authorized'
        });

        if (cancelJobs.length > 0) {
          const payloads = cancelJobs.map(j => j.ticket_payload as ThermalReceiptData);
          setReceiptPreviewData(payloads[0]);
          setReceiptPreviewTickets(payloads);
          await dispatchPhysicalPrintJobs(cancelJobs);
        }
      } catch (cancelErr) {
        console.warn('Cancellation slip routing warning:', cancelErr);
      }

      if (voidType === 'item_void') {
        let remaining = [...ticketItems];
        if (typeof targetItemIndex === 'number' && remaining[targetItemIndex]) {
          const currentItem = remaining[targetItemIndex];
          const toRemove = qtyToVoid || currentItem.qty || 1;
          if (toRemove >= currentItem.qty) {
            remaining.splice(targetItemIndex, 1);
          } else {
            remaining[targetItemIndex] = {
              ...currentItem,
              qty: currentItem.qty - toRemove,
              originalQty: Math.max(0, Number(currentItem.originalQty !== undefined ? currentItem.originalQty : currentItem.qty) - toRemove)
            };
          }
        }
        setTicketItems(remaining);
        if (remaining.length === 0) {
          handleResetCart();
        }
      }
      setVoidModalState(prev => ({ ...prev, isOpen: false }));
      if (onSuccess) onSuccess();
      fetchOrdersQueue();
      return { success: true };
    }

    return { success: false, error: result.error || "Void failed during transaction" };
  };

  const handleCashierPinSubmit = async (pinToSubmit?: string) => {
    const code = pinToSubmit || pinInput;
    if (!code || code.length < 4) {
      setPinError("Please enter your 4-digit PIN");
      return;
    }
    setIsVerifyingPin(true);
    setPinError("");
    try {
      const res = await api.verifyCashierPin(code);
      if (res.success && res.data) {
        setActiveCashier(res.data);
        setIsCashierModalOpen(false);
        setPinInput("");
        setPinError("");
        const currentShift = await checkShift();
        if (!currentShift) {
          setIsOpenShiftModalOpen(true);
        } else {
          setIsOpenShiftModalOpen(false);
        }
      } else {
        setPinError(res.error || "Invalid PIN code");
        setPinInput("");
      }
    } catch (err: any) {
      setPinError(err.message || "Failed to verify PIN");
      setPinInput("");
    } finally {
      setIsVerifyingPin(false);
    }
  };

  // Data States
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);

  // Merge 86 items from menu_86 records AND any catalog products marked Unavailable
  const combined86Items: Pos86Item[] = useMemo(() => {
    const list: Pos86Item[] = [...active86Items];
    const knownNames = new Set(active86Items.map(i => (i.name || '').toLowerCase().trim()));
    (products || []).forEach((p: any) => {
      const pStatus = String(p.status || '').toLowerCase();
      const isUnavail = pStatus === 'unavailable today' || pStatus === '86' || pStatus === 'unavailable' || pStatus === 'out_of_stock' || p.is_available === false;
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

  // FLOW Upsell Recommendations Hook
  const { activeUpsells } = usePosUpsell(
    commerceBranchLink?.flow_branch_name || user?.branch || "Cloud Kitchen",
    products
  );
  const [selectedCategory, setSelectedCategory] = useState("⭐ Favorites");

  // Global Keyboard Shortcut for Product Search (Ctrl+K or /)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || (target as any).isContentEditable)) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsProductSearchModalOpen(prev => !prev);
      } else if (e.key === '/') {
        e.preventDefault();
        setIsProductSearchModalOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Favorites persistence state (localStorage)
  const [favoriteProductIds, setFavoriteProductIds] = useState(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("pos_favorite_product_ids");
        return saved ? JSON.parse(saved) : [];
      } catch (e) {}
    }
    return [];
  });

  const toggleFavoriteProduct = (productId, e) => {
    if (e) e.stopPropagation();
    let updated;
    if (favoriteProductIds.includes(productId)) {
      updated = favoriteProductIds.filter((id) => id !== productId);
    } else {
      updated = [...favoriteProductIds, productId];
    }
    setFavoriteProductIds(updated);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("pos_favorite_product_ids", JSON.stringify(updated));
      } catch (e) {}
    }
  };

  // Order States
  const [selectedChannel, setSelectedChannel] = useState(null); // Toters, WhatsApp, NokNok, App, In-Store
  const [previewProduct, setPreviewProduct] = useState<{ product: PosProduct; isUnavailable: boolean } | null>(null);
  const productLongPress = useLongPress<{ product: PosProduct; isUnavailable: boolean }>({
    onLongPress: (entry) => setPreviewProduct(entry),
    delay: 450,
  });
  const [orderType, setOrderType] = useState("pickup"); // pickup, delivery, dine_in
  const [isOrderSetupOpen, setIsOrderSetupOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [billingType, setBillingType] = useState<'personal' | 'company'>('personal');
  const [customerCompanyName, setCustomerCompanyName] = useState("");
  const [customerCompanyMof, setCustomerCompanyMof] = useState("");
  const [customerCompanyAddress, setCustomerCompanyAddress] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");

  const resetCustomerCompanyBilling = () => {
    setBillingType('personal');
    setCustomerCompanyName("");
    setCustomerCompanyMof("");
    setCustomerCompanyAddress("");
  };
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [marketplaceOrderRef, setMarketplaceOrderRef] = useState("");

  // Operating Mode: Restaurant Mode (NÉO with Tables, Covers, Pacing) vs Fast Delivery/Pickup Mode (OVRLOAD/WICKD)
  const activeConceptType = (workspaceState.activeConcept as any)?.concept_type || (workspaceState.activeConcept?.code === 'NEO' ? 'RESTAURANT' : 'DELIVERY_PICKUP');
  const isRestaurantMode = activeConceptType === 'RESTAURANT' && workspaceState.activeConcept?.code === 'NEO';

  // Independent Concept Channel Commercial Agreements (Decoupled from customer discounts)
  const [conceptChannelAgreements, setConceptChannelAgreements] = useState<Record<string, {
    totersCommissionPct: number;
    noknokCommissionPct: number;
    whatsappPromoPct: number;
    pickupDiscountPct: number;
  }>>({
    '00000000-0000-0000-0000-000000000002': { // OVRLOAD
      totersCommissionPct: 27.5,
      noknokCommissionPct: 15,
      whatsappPromoPct: 0,
      pickupDiscountPct: 0,
    },
    '00000000-0000-0000-0000-000000000003': { // WICKD
      totersCommissionPct: 20,
      noknokCommissionPct: 20,
      whatsappPromoPct: 0,
      pickupDiscountPct: 0,
    },
    '00000000-0000-0000-0000-000000000001': { // NÉO
      totersCommissionPct: 0,
      noknokCommissionPct: 0,
      whatsappPromoPct: 0,
      pickupDiscountPct: 0,
    }
  });

  const activeAgreement = conceptChannelAgreements[workspaceState.activeConcept.id] || {
    totersCommissionPct: workspaceState.activeConcept?.code === 'OVRLOAD' ? 27.5 : 0,
    noknokCommissionPct: workspaceState.activeConcept?.code === 'OVRLOAD' ? 15 : 0,
    whatsappPromoPct: 0,
    pickupDiscountPct: 0
  };
  const [deliveryPricingRules, setDeliveryPricingRules] = useState<any[]>([
    { id: 1, min_distance_km: 0, max_distance_km: 3, delivery_cost: 1.67 },
    { id: 2, min_distance_km: 3, max_distance_km: 4.5, delivery_cost: 2.22 },
    { id: 3, min_distance_km: 4.5, max_distance_km: 6, delivery_cost: 2.78 },
    { id: 4, min_distance_km: 6, max_distance_km: 7.5, delivery_cost: 3.33 },
    { id: 5, min_distance_km: 7.5, max_distance_km: 10, delivery_cost: 5.00 },
    { id: 6, min_distance_km: 10, max_distance_km: 12.5, delivery_cost: 7.22 },
  ]);

  // Admin Configured Channel Discounts
  const [totersDiscountPercent, setTotersDiscountPercent] = useState(27.5);
  const [noknokDiscountPercent, setNoknokDiscountPercent] = useState(15);

  // Discount Selection State
  const [discountType, setDiscountType] = useState("none"); // "none", "5%", "10%", "15%", "wa15", "toters", "noknok", "custom", "custom_rule"
  const [discountValInput, setDiscountValInput] = useState<any>(10);
  const [discountIsPercent, setDiscountIsPercent] = useState(true);
  const [isDiscountPresetsModalOpen, setIsDiscountPresetsModalOpen] = useState(false);

  // Restaurant & Branch Specific Discount Configuration
  const [restaurantDiscounts, setRestaurantDiscounts] = useState<PosDiscountRule[]>([]);
  const [selectedDiscountRule, setSelectedDiscountRule] = useState<PosDiscountRule | null>(null);
  const [isDiscountManagerOpen, setIsDiscountManagerOpen] = useState(false);

  // Print Server Settings
  const [printServerIP, setPrintServerIP] = useState("");
  const [printServerPort, setPrintServerPort] = useState(9191);

  const [ticketItems, setTicketItems] = useState([]);
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [editingOrderVersion, setEditingOrderVersion] = useState(null);

  // Staff Meal special process state (mandatory employee selection + Credit only)
  const [selectedStaffMealEmployee, setSelectedStaffMealEmployee] = useState<StaffMealEmployee | null>(null);
  const [isStaffMealModalOpen, setIsStaffMealModalOpen] = useState<boolean>(false);
  const [pendingStaffMealProduct, setPendingStaffMealProduct] = useState<any>(null);

  const hasStaffMealItem = useMemo(
    () => hasStaffMealItems(ticketItems, products, categories),
    [ticketItems, products, categories]
  );

  useEffect(() => {
    if (!hasStaffMealItem && selectedStaffMealEmployee) {
      setSelectedStaffMealEmployee(null);
    }
  }, [hasStaffMealItem, selectedStaffMealEmployee]);

  // Check if active table is already occupied / committed
  const isCurrentTableOccupied = useMemo(() => {
    if (!activeTableContext) return false;
    // An occupied table has an active order entered or loaded, or items in ticket
    if (activeTableContext.orderId) return true;
    if (ticketItems.length > 0) return true;
    if (activeTableContext.isExistingOccupied) return true;
    return false;
  }, [activeTableContext, ticketItems]);

  const billPrintedKeysRef = useRef<Set<string>>(new Set());

  const isCurrentTableBillRequested = useMemo(() => {
    if (!activeTableContext) return false;
    const match = branchFloorTables.find(t => t.table_code === activeTableContext.tableCode);
    if (match && match.status === 'bill_requested') return true;
    return false;
  }, [activeTableContext, branchFloorTables]);

  // Course Pacing State: Table Fire Counts (persisted per shift session)
  const [tableFireCounts, setTableFireCounts] = useState<Record<string, number>>(() => {
    try {
      const stored = localStorage.getItem('flow_pos_table_fire_counts');
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  });

  const updateTableFireCount = (key: string, count: number) => {
    setTableFireCounts(prev => {
      const next = { ...prev, [key]: count };
      try {
        localStorage.setItem('flow_pos_table_fire_counts', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const tableFireKey = (orderId: unknown, tableCode?: string) => orderId
    ? 'ORDER_' + currentRestaurantId + '_' + String(orderId)
    : 'TABLE_' + currentRestaurantId + '_' + String(currentBranchId) + '_' + String(tableCode || '').toUpperCase().replace(/\s+/g, '');
  const currentTableKey = useMemo(() => {
    if (activeTableContext?.orderId || editingOrderId) return tableFireKey(activeTableContext?.orderId || editingOrderId);
    if (activeTableContext?.tableCode) {
      return tableFireKey(null, activeTableContext.tableCode);
    }
    if (editingOrderId) {
      return 'ORDER_' + editingOrderId;
    }
    return 'WALK_IN';
  }, [activeTableContext, editingOrderId, currentRestaurantId, currentBranchId]);

  // Count of Hold lines placed in current ticket order
  const countHeldCourses = (items: any[]) => items.filter(i => i.isHoldSeparator || String(i.product_id || i.productId || '').startsWith('hold_') || ['HOLD', '--- HOLD ---', 'HOLD FOR NEXT COURSE'].includes(String(i.name || i.product_name || '').trim().toUpperCase())).length;
  const [firingTableKey, setFiringTableKey] = useState<string | null>(null);
  const fireInProgress = useRef(false);
  const currentTableHolds = useMemo(() => {
    return countHeldCourses(ticketItems);
  }, [ticketItems]);

  const currentTableFires = tableFireCounts[currentTableKey] || 0;
  // Fire is active till the fire count is less than the Hold count per table
  const isFireActive = currentTableHolds > 0 && currentTableFires < currentTableHolds;
  const remainingFires = Math.max(0, currentTableHolds - currentTableFires);

  const getTodayLocalIsoDate = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const isScheduleSpecified = (dateStr?: string | null, timeStr?: string | null) => {
    const cleanTime = (timeStr || "").trim();
    if (cleanTime) return true;
    const cleanDate = (dateStr || "").trim();
    if (!cleanDate) return false;
    return cleanDate > getTodayLocalIsoDate();
  };

  // Sell Mode: Scheduled Order Popup state
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [scheduledOrderDate, setScheduledOrderDate] = useState<string>(() => getTodayLocalIsoDate());
  const [scheduledOrderTime, setScheduledOrderTime] = useState<string>("");
  const [scheduledOrderNote, setScheduledOrderNote] = useState<string>("");

  const resetScheduledOrderState = () => {
    setScheduledOrderDate(getTodayLocalIsoDate());
    setScheduledOrderTime("");
    setScheduledOrderNote("");
  };

  const applyQuickSchedule = (mins: number) => {
    const d = new Date(Date.now() + mins * 60000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    setScheduledOrderDate(`${yyyy}-${mm}-${dd}`);
    setScheduledOrderTime(`${hh}:${min}`);
  };

  const buildScheduledForIso = (dateStr: string, timeStr: string): string | undefined => {
    const cleanDate = (dateStr || "").trim();
    const cleanTime = (timeStr || "").trim();
    const mDate = cleanDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!mDate) return cleanTime ? `${cleanDate} ${cleanTime}`.trim() || undefined : (cleanDate || undefined);
    const [, yStr, mStr, dStr] = mDate;
    let hh = 0;
    let mm = 0;
    const mTime = cleanTime.match(/^(\d{1,2}):(\d{2})/);
    if (mTime) {
      hh = Number(mTime[1]);
      mm = Number(mTime[2]);
    }
    const localDt = new Date(Number(yStr), Number(mStr) - 1, Number(dStr), hh, mm, 0, 0);
    if (isNaN(localDt.getTime())) return undefined;
    const tzOffsetMins = -localDt.getTimezoneOffset();
    const sign = tzOffsetMins >= 0 ? "+" : "-";
    const absMins = Math.abs(tzOffsetMins);
    const offH = String(Math.floor(absMins / 60)).padStart(2, "0");
    const offM = String(absMins % 60).padStart(2, "0");
    const hhPad = String(hh).padStart(2, "0");
    const mmPad = String(mm).padStart(2, "0");
    return `${yStr}-${mStr}-${dStr}T${hhPad}:${mmPad}:00${sign}${offH}:${offM}`;
  };

  const formatScheduledTimeDisplay = (dateStr: string, timeStr: string) => {
    const cleanDate = (dateStr || "").trim();
    const cleanTime = (timeStr || "").trim();
    if (!cleanTime && !cleanDate) return "";
    try {
      const todayStr = getTodayLocalIsoDate();
      const isToday = cleanDate === todayStr;
      if (!cleanTime) {
        return isToday ? "Today" : cleanDate;
      }
      const [h, m] = cleanTime.split(':').map(Number);
      const dateObj = new Date();
      dateObj.setHours(h, m, 0, 0);
      const timeFormatted = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return isToday ? `Today at ${timeFormatted}` : `${cleanDate} at ${timeFormatted}`;
    } catch {
      return `${cleanDate} ${cleanTime}`.trim();
    }
  };

  const [posTerminalId] = useState(() => {
    if (typeof window !== "undefined") {
      let tid = localStorage.getItem("pos_terminal_id");
      if (!tid) {
        tid = "OVRLOAD-POS-" + Math.floor(1000 + Math.random() * 9000);
        localStorage.setItem("pos_terminal_id", tid);
      }
      return tid;
    }
    return "OVRLOAD-POS-01";
  });
  const [clientOrderToken, setClientOrderToken] = useState(() => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "tok-" + Date.now()));
  const resetClientOrderToken = () => {
    setClientOrderToken(typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "tok-" + Date.now());
  };

  // Queue & Modal States
  const [heldOrders, setHeldOrders] = useState([]);
  const [pendingOrders, setPendingOrders] = useState([]);
  const [rejectingOrderId, setRejectingOrderId] = useState(null);
  const [confirmingRejectId, setConfirmingRejectId] = useState(null);
  const [confirmingDeleteHeldId, setConfirmingDeleteHeldId] = useState(null);
  const [deletingHeldOrderId, setDeletingHeldOrderId] = useState(null);
  const [activeTabModal, setActiveTabModal] = useState(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [lastPrintedOrder, setLastPrintedOrder] = useState<any | null>(null);
  const [isTerminalPaymentModalOpen, setIsTerminalPaymentModalOpen] = useState(false);
  const [digitalReceiptOrder, setDigitalReceiptOrder] = useState<DigitalReceiptOrderData | null>(null);
  const [postPaymentReceiptBanner, setPostPaymentReceiptBanner] = useState<DigitalReceiptOrderData | null>(null);
  const [activeOrderForTerminalPayment, setActiveOrderForTerminalPayment] = useState<any | null>(null); // 'held', 'incoming', 'payment', 'customization', 'void_item', 'receipt', 'settings'

  // Notification tracking refs
  const knownOrderIdsRef = useRef(null);
  const isFirstPollRef = useRef(true);
  const isPollingRef = useRef(false);

  // Open Item (Divers) Modal State
  const [isOpenItemModalOpen, setIsOpenItemModalOpen] = useState(false);
  const [openItemInitialData, setOpenItemInitialData] = useState<OpenItemData | null>(null);

  // Customization Modal State
  const [currentProduct, setCurrentProduct] = useState(null);
  const [editingItemIndex, setEditingItemIndex] = useState(null);
  const [selectedCustomizations, setSelectedCustomizations] = useState([]);
  const [itemNote, setItemNote] = useState("");
  const [customizationQty, setCustomizationQty] = useState(1);
  const [customizationError, setCustomizationError] = useState("");
  const [customizationStep, setCustomizationStep] = useState(0);
  const [expandedModifiers, setExpandedModifiers] = useState<Record<number, boolean>>({});
  const modifierTabsContainerRef = useRef<HTMLDivElement | null>(null);

  const toggleExpandedModifiers = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedModifiers(prev => ({
      ...prev,
      [idx]: !prev[idx]
    }));
  };

  // Auto-scroll stepper tabs container so the active tab is always centered and in view
  useEffect(() => {
    if (activeTabModal !== "customization") return;
    const timer = setTimeout(() => {
      const container = modifierTabsContainerRef.current;
      if (!container) return;
      if (customizationStep === 0) {
        container.scrollTo({ left: 0, behavior: "smooth" });
        return;
      }
      const activeTab = container.querySelector<HTMLElement>('[data-active-modifier-tab="true"]');
      if (activeTab) {
        const cRect = container.getBoundingClientRect();
        const tRect = activeTab.getBoundingClientRect();
        // Calculate offset needed to place the active tab in the horizontal center of the container
        const delta = (tRect.left + tRect.width / 2) - (cRect.left + cRect.width / 2);
        container.scrollTo({
          left: Math.max(0, container.scrollLeft + delta),
          behavior: "smooth"
        });
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [customizationStep, activeTabModal, selectedCustomizations]);
  const [inventoryRevision, setInventoryRevision] = useState(0);

  // Void Reason State
  const [voidingItemIndex, setVoidingItemIndex] = useState(null);
  const [voidReason, setVoidReason] = useState("");

  // Payment State
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState("Cash");
  const [exchangeRate, setExchangeRate] = useState<number>(90000);
  const [isVatSubscribed, setIsVatSubscribed] = useState<boolean>(false);
  const [vatRate, setVatRate] = useState<number>(11);
  const [lastCompletedOrder, setLastCompletedOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [initialLoadError, setInitialLoadError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [dispatchStatusMsg, setDispatchStatusMsg] = useState("");

  // Background Sync state for zero-latency optimistic transactions
  const [backgroundSyncCount, setBackgroundSyncCount] = useState<number>(0);
  const [isBackgroundSyncing, setIsBackgroundSyncing] = useState<boolean>(false);

  useEffect(() => {
    const handleSyncStatus = (e: any) => {
      if (e.detail) {
        setBackgroundSyncCount(e.detail.pendingCount || 0);
        setIsBackgroundSyncing(Boolean(e.detail.isSyncing));
      }
    };
    window.addEventListener('flow:background_sync_status', handleSyncStatus);
    return () => window.removeEventListener('flow:background_sync_status', handleSyncStatus);
  }, []);

  // POS Screen Matrix & Horizontal Touch Bar States
  const [posScreens, setPosScreens] = useState<PosScreen[]>([]);
  const [currentScreenId, setCurrentScreenId] = useState<string>('root');
  const [screenStack, setScreenStack] = useState<string[]>([]);
  const [isFeaturesModalOpen, setIsFeaturesModalOpen] = useState(false);
  const [isProductSearchModalOpen, setIsProductSearchModalOpen] = useState(false);
  const [isPinLockOpen, setIsPinLockOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('flow_pos_locked') === 'true';
    } catch {
      return false;
    }
  });
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferTargetTableInput, setTransferTargetTableInput] = useState("");

  // Thermal Receipt Preview Modal State
  const [receiptPreviewData, setReceiptPreviewData] = useState<ThermalReceiptData | null>(null);
  const [receiptPreviewTickets, setReceiptPreviewTickets] = useState<ThermalReceiptData[]>([]);
  const [isReceiptPreviewOpen, setIsReceiptPreviewOpen] = useState(false);

  // FLOW Supervisor Authorization & Permissions Engine
  const [supervisorAuthRequest, setSupervisorAuthRequest] = useState<SupervisorAuthRequest | null>(null);

  useEffect(() => {
    if (currentRestaurantId) {
      loadRestaurantRolePermissions(currentRestaurantId);
    }
  }, [currentRestaurantId]);

  // Instant Screen Lock / Block for Fast Staff Handover
  const handleQuickLock = () => {
    localStorage.removeItem('pos_current_cashier');
    localStorage.setItem('flow_pos_locked', 'true');
    setActiveCashier(null);
    setIsOpenShiftModalOpen(false);
    setIsPinLockOpen(true);
    window.dispatchEvent(new Event('flow:pos_lock'));
  };

  const [autoLockOnOrder, setAutoLockOnOrder] = useState<boolean>(() => {
    try {
      return localStorage.getItem('flow_pos_autolock') === 'true';
    } catch {
      return false;
    }
  });

  const toggleAutoLock = () => {
    setAutoLockOnOrder(prev => {
      const next = !prev;
      localStorage.setItem('flow_pos_autolock', String(next));
      return next;
    });
  };

  const handleTerminalLogout = async () => {
    try {
      localStorage.removeItem('flow_pos_locked');
      localStorage.removeItem('flow_pos_user');
      localStorage.removeItem('pos_current_cashier');
      setActiveCashier(null);
      setIsPinLockOpen(false);
      setIsSecurityModalOpen(false);
      try {
        await sessionLogger.endSession();
      } catch (e) {
        console.warn('Session logger endSession error:', e);
      }
      try {
        await supabase.auth.signOut();
      } catch (e) {
        console.warn('Supabase signOut error:', e);
      }
      if (onExit) {
        onExit();
      } else {
        await exitPosFullscreen();
        window.location.hash = '#/';
        window.location.reload();
      }
    } catch (err) {
      console.error('Logout error:', err);
      localStorage.removeItem('flow_pos_user');
      localStorage.removeItem('pos_current_cashier');
      if (onExit) onExit();
      else window.location.reload();
    }
  };

  // Fetch exchange rate & VAT settings from System Settings on load or restaurant change
  useEffect(() => {
    const rid = currentRestaurantId || user?.restaurant_id;
    api.getExchangeRate(rid)
      .then((res) => {
        if (res.success && res.rate && res.rate > 0) {
          setExchangeRate(res.rate);
        } else {
          setExchangeRate(90000);
        }
      })
      .catch(() => {
        setExchangeRate(90000);
      });

    api.getVatSettings(rid)
      .then((res) => {
        if (res.success) {
          setIsVatSubscribed(res.isVatSubscribed === true);
          setVatRate(typeof res.vatRate === 'number' ? res.vatRate : 11);
        }
      })
      .catch((err) => {
        console.warn("[POS] Error loading VAT settings:", err);
      });

    // Fetch per-concept logos from business_concepts
    (async () => {
      try {
        const { data: conceptsData } = await supabase
          .from('business_concepts')
          .select('id, code, name, logo_url');
        if (Array.isArray(conceptsData)) {
          conceptsData.forEach((c: any) => {
            if (c?.logo_url) {
              if (c.id) localStorage.setItem(`flow_pos_concept_logo_${c.id}`, c.logo_url);
              if (c.code) localStorage.setItem(`flow_pos_concept_logo_${String(c.code).toUpperCase()}`, c.logo_url);
            } else if (c) {
              if (c.id) localStorage.removeItem(`flow_pos_concept_logo_${c.id}`);
              if (c.code) localStorage.removeItem(`flow_pos_concept_logo_${String(c.code).toUpperCase()}`);
            }
          });
        }
      } catch (err) {
        console.warn("[POS] Error loading concept logos:", err);
      }
    })();

    // Fetch receipt and company legal settings
    (async () => {
      try {
        const { data } = await supabase
          .from('app_settings')
          .select('setting_key, setting_value')
          .in('setting_key', ['receipt_restaurant_name', 'company_legal_name', 'mof_number', 'receipt_footer_text', 'logo_url']);

        if (data) {
          data.forEach(item => {
            if (item.setting_key === 'receipt_restaurant_name' && item.setting_value) {
              localStorage.setItem('flow_pos_restaurant_name', item.setting_value);
            }
            if (item.setting_key === 'company_legal_name' && item.setting_value) {
              localStorage.setItem('flow_pos_company_legal_name', item.setting_value);
            }
            if (item.setting_key === 'mof_number' && item.setting_value) {
              localStorage.setItem('flow_pos_mof_number', item.setting_value);
            }
            if (item.setting_key === 'receipt_footer_text' && item.setting_value) {
              localStorage.setItem('flow_pos_receipt_footer', item.setting_value);
            }
            if (item.setting_key === 'logo_url' && item.setting_value) {
              localStorage.setItem('flow_pos_logo_url', item.setting_value);
            }
          });
        }
      } catch (err) {
        console.warn("[POS] Error loading receipt app_settings:", err);
      }
    })();

    // Also check restaurants table settings
    if (currentRestaurantId) {
      (async () => {
        try {
          const { data } = await supabase
            .from('restaurants')
            .select('name, logo_url, settings')
            .eq('id', currentRestaurantId)
            .maybeSingle();

          if (data?.logo_url) {
            localStorage.setItem('flow_pos_logo_url', data.logo_url);
          }
          if (data?.settings) {
            const s = data.settings as any;
            if (s.receipt_restaurant_name) {
              localStorage.setItem('flow_pos_restaurant_name', s.receipt_restaurant_name);
            } else if (data.name) {
              localStorage.setItem('flow_pos_restaurant_name', data.name);
            }
            if (s.company_legal_name) {
              localStorage.setItem('flow_pos_company_legal_name', s.company_legal_name);
            }
            if (s.mof_number) {
              localStorage.setItem('flow_pos_mof_number', s.mof_number);
            }
            if (s.receipt_footer_text) {
              localStorage.setItem('flow_pos_receipt_footer', s.receipt_footer_text);
            }
          }
        } catch (err) {
          console.warn("[POS] Error loading restaurant settings:", err);
        }
      })();
    }
  }, [currentRestaurantId, user?.restaurant_id]);

  // Restaurant & Branch Discounts Fetch
  const fetchRestaurantDiscounts = async () => {

    if (!currentRestaurantId) return;
    try {
      const res = await getRestaurantDiscounts(currentRestaurantId);
      if (res.discounts) {
        setRestaurantDiscounts(res.discounts);
      }
    } catch (err) {
      console.warn("[POS] Error fetching restaurant discounts:", err);
    }
  };

  useEffect(() => {
    fetchRestaurantDiscounts();
  }, [currentRestaurantId]);

  const applicableDiscounts = useMemo(() => {
    return getApplicableDiscounts(restaurantDiscounts, currentBranchId, currentBranchName);
  }, [restaurantDiscounts, currentBranchId, currentBranchName]);

  // Helper for safe fetch with timeout
  const fetchWithTimeout = async (url, options = {}, timeoutMs = 10000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      return response;
    } finally {
      clearTimeout(timer);
    }
  };

  // Order History & Reprint State
  const [completedOrdersHistory, setCompletedOrdersHistory] = useState([]);
  const [historySearchQuery, setHistorySearchQuery] = useState("");
  const [historyMode, setHistoryMode] = useState<'shift' | 'date'>('shift');
  const [historyDate, setHistoryDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [isFetchingHistoryDate, setIsFetchingHistoryDate] = useState(false);
  const [reprintSuccessMsg, setReprintSuccessMsg] = useState("");

  // Customer Search & Autocomplete State
  const [customerSearchResults, setCustomerSearchResults] = useState([]);
  const [isSearchingCustomers, setIsSearchingCustomers] = useState(false);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);

  // WhatsApp Location Auto-Detection State
  const [detectedWaLocation, setDetectedWaLocation] = useState(null);
  const [isCheckingWaLocation, setIsCheckingWaLocation] = useState(false);

  // Branch Operational Status Modal States
  const [branchStatus, setBranchStatus] = useState(null);
  const [showBranchStatusModal, setShowBranchStatusModal] = useState(false);
  const [hasShownInitialBranchModal, setHasShownInitialBranchModal] = useState(false);
  const [posOperationalStatus, setPosOperationalStatus] = useState("open");
  const [posClosureReason, setPosClosureReason] = useState("Overloaded");
  const [isSavingBranchStatus, setIsSavingBranchStatus] = useState(false);

  const fetchBranchStatusAndPrompt = async (targetConcept?: any) => {
    try {
      const activeConcept = targetConcept || workspaceState?.activeConcept;
      const isOvrload = activeConcept?.code === 'OVRLOAD' || activeConcept?.id === '00000000-0000-0000-0000-000000000002';

      if (isOvrload) {
        try {
          const res = await fetchWithTimeout("https://ovrload-nine.vercel.app/api/branch-status", { cache: "no-store" }, 8000);
          if (res.ok) {
            const mainBranch = await res.json();
            if (mainBranch && mainBranch.id) {
              const status = mainBranch.manual_override || mainBranch.operational_status || (mainBranch.orders_active === false ? "closed" : "open");
              const reason = mainBranch.closure_reason || "Overloaded";
              setBranchStatus(mainBranch);
              setPosOperationalStatus(status);
              setPosClosureReason(reason);
              return;
            }
          }
        } catch (liveErr) {
          console.warn("OVRLOAD live branch-status fetch failed, trying Railway fallback:", liveErr);
        }
        try {
          const res = await fetchWithTimeout("https://ovrload-backend-production.up.railway.app/api/branches", {}, 8000);
          const data = await res.json();
          if (data.branches && data.branches.length > 0) {
            const mainBranch = data.branches[0];
            const status = mainBranch.operational_status || (mainBranch.orders_active === false ? "closed" : "open");
            const reason = mainBranch.closure_reason || "Overloaded";
            
            setBranchStatus(mainBranch);
            setPosOperationalStatus(status);
            setPosClosureReason(reason);
            return;
          }
        } catch (apiErr) {
          console.warn("OVRLOAD live branch fetch failed, falling back to local:", apiErr);
        }
      }

      const { data: bList } = await supabase.from('branches').select('*').limit(5);
      if (bList && bList.length > 0) {
        const mainBranch = bList[0];
        setBranchStatus(mainBranch);
        setPosOperationalStatus(mainBranch.operational_status || "open");
        setPosClosureReason(mainBranch.closure_reason || "");
      }
    } catch (err) {
      console.error("Error fetching branch status in POS:", err);
    }
  };

  const handleSaveBranchStatusFromPos = async () => {
    if (!branchStatus) return;
    setIsSavingBranchStatus(true);
    try {
      const finalReason = posOperationalStatus !== "open" ? (posClosureReason || "Overloaded") : null;
      const isOvrload = workspaceState?.activeConcept?.code === 'OVRLOAD' || workspaceState?.activeConcept?.id === '00000000-0000-0000-0000-000000000002';

      if (isOvrload) {
        const branchId = branchStatus.id || 1;
        const payloadBody = JSON.stringify({
          name: branchStatus.name || "Cloud Kitchen",
          operational_status: posOperationalStatus,
          closure_reason: finalReason,
          orders_active: posOperationalStatus === "open",
          is_active: posOperationalStatus !== "closed",
        });

        // Primary: update live ovrload-nine storefront with same-day POS override (auto-resets next day)
        const res = await fetch("https://ovrload-nine.vercel.app/api/branch-status", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: payloadBody,
        });

        if (res.ok) {
          const data = await res.json();
          const updated = data.branch || {
            ...branchStatus,
            operational_status: posOperationalStatus,
            manual_override: posOperationalStatus,
            closure_reason: finalReason,
            orders_active: posOperationalStatus === "open",
          };
          setBranchStatus(updated);
          setShowBranchStatusModal(false);

          // Best-effort mirror to legacy Railway backend & FLOW supabase branches table
          fetch(`https://ovrload-backend-production.up.railway.app/api/branches/${branchId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: payloadBody,
          }).catch(() => {});

          try {
            await supabase.from('branches').update({
              operational_status: posOperationalStatus,
              closure_reason: finalReason,
              orders_active: posOperationalStatus === "open"
            }).eq('id', branchStatus.id);
          } catch {}

          return;
        } else {
          const err = await res.json().catch(() => ({}));
          alert("Failed to update status on OVRLOAD online store: " + (err.error || "Unknown error"));
          return;
        }
      }

      // Default non-OVRLOAD branch updates
      const { error: sbErr } = await supabase.from('branches').update({
        operational_status: posOperationalStatus,
        closure_reason: finalReason,
        orders_active: posOperationalStatus === "open",
      }).eq('id', branchStatus.id);

      if (sbErr) throw sbErr;

      setBranchStatus(prev => ({
        ...prev,
        operational_status: posOperationalStatus,
        closure_reason: finalReason,
        orders_active: posOperationalStatus === "open"
      }));
      setShowBranchStatusModal(false);
    } catch (e: any) {
      console.error("Error saving branch status from POS:", e);
      alert("Error saving branch status: " + e.message);
    } finally {
      setIsSavingBranchStatus(false);
    }
  };

  const getRealtimeBranchStatusInfo = (branch, currentPosStatus, currentReason) => {
    if (!branch) return { text: "🟢 Open", description: "Store is Open", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200", isOpen: true };

    const status = currentPosStatus || branch.operational_status || "open";
    const reasonText = currentReason ? ` (${currentReason})` : "";

    if (status === "closed") {
      return {
        text: `🔴 Closed (Hidden)`,
        description: `Store is Closed${reasonText}`,
        badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
        isOpen: false
      };
    }

    const nowBeirutWeekday = new Date().toLocaleDateString("en-US", { timeZone: "Asia/Beirut", weekday: "long" }).toLowerCase();
    const currentHHMM = new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Beirut", hour: "2-digit", minute: "2-digit" });

    let sched = branch.weekday_schedule;
    if (typeof sched === "string") {
      try { sched = JSON.parse(sched); } catch(e){}
    }

    let openTime = (branch.opening_time || "12:00").slice(0, 5);
    let closeTime = (branch.closing_time || "23:00").slice(0, 5);
    let isWeekdayActive = true;

    if (sched && typeof sched === "object" && sched[nowBeirutWeekday]) {
      const dayConfig = sched[nowBeirutWeekday];
      if (dayConfig.active === false) {
        isWeekdayActive = false;
      } else {
        if (dayConfig.open) openTime = dayConfig.open.slice(0, 5);
        if (dayConfig.close) closeTime = dayConfig.close.slice(0, 5);
      }
    }

    const capitalizedDay = nowBeirutWeekday.charAt(0).toUpperCase() + nowBeirutWeekday.slice(1);

    if (!isWeekdayActive) {
      return {
        text: `📅 Closed on ${capitalizedDay}`,
        description: `Kitchen Closed on ${capitalizedDay}${reasonText}`,
        badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
        isOpen: false
      };
    }

    if (currentHHMM < openTime || currentHHMM >= closeTime) {
      if (currentHHMM < openTime) {
        return {
          text: `🕒 Closed (Opens ${openTime})`,
          description: `Store is Closed (Opens today at ${openTime})`,
          badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
          isOpen: false
        };
      } else {
        return {
          text: `🕒 Closed (${openTime}-${closeTime})`,
          description: `Store is Closed (Operating Hours: ${openTime} - ${closeTime})`,
          badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
          isOpen: false
        };
      }
    }

    if (status === "closed_hour") {
      return {
        text: `⏳ Closed 1h${reasonText}`,
        description: `Store is Closed For an Hour${reasonText}`,
        badgeClass: "bg-amber-50 text-amber-900 border-amber-300 font-black",
        isOpen: false
      };
    } else if (status === "closed_today") {
      return {
        text: `🌙 Closed Today${reasonText}`,
        description: `Store is Closed For Today${reasonText}`,
        badgeClass: "bg-purple-50 text-purple-900 border-purple-200",
        isOpen: false
      };
    }

    return {
      text: `🟢 Open / Accepting Orders`,
      description: `Store is Open (Operating Hours: ${openTime} - ${closeTime})`,
      badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
      isOpen: true
    };
  };

  const handleSelectChannelSource = (sourceId: string) => {
    const channel = sourceId === 'Store' ? 'POS' : sourceId;
    setSelectedChannel(channel);
    setValidationError("");

    // Revalidate cart item pricing on channel switch (Section 6)
    if (ticketItems.length > 0) {
      let changedCount = 0;
      const updated = ticketItems.map((item: any) => {
        const prod = products.find((p: any) => String(p.id) === String(item.product_id));
        if (!prod) return item;
        const newEffectivePrice = resolveEffectivePosPrice(prod, channel);
        if (typeof newEffectivePrice === 'number' && !isNaN(newEffectivePrice) && Math.abs(newEffectivePrice - Number(item.unit_price)) > 0.001) {
          changedCount++;
          return {
            ...item,
            base_price: newEffectivePrice,
            unit_price: newEffectivePrice
          };
        }
        return item;
      });

      if (changedCount > 0) {
        setTicketItems(updated);
        setValidationError(`Notice: Switched channel to ${channel}. Revalidated pricing on ${changedCount} cart item(s).`);
      }
    }

    if (channel === 'Toters') {
      setOrderType('delivery');
      setDeliveryFee(0);
      setDiscountType('toters');
      if (customerName === 'Pickup Customer') setCustomerName('');
    } else if (channel === 'NokNok') {
      setOrderType('delivery');
      setDeliveryFee(0);
      setDiscountType('noknok');
      if (customerName === 'Pickup Customer') setCustomerName('');
    } else if (channel === 'POS' || channel === 'Pick-up') {
      setOrderType('pickup');
      setDeliveryFee(0);
      setDiscountType('none');
    } else if (channel === 'WhatsApp') {
      setOrderType('delivery');
      setDiscountType('wa15');
    } else if (channel === 'App') {
      setOrderType('delivery');
      setDiscountType('none');
    }
  };

  const checkWhatsAppLocation = async (phone: string) => {
    if (!phone || phone.replace(/\D/g, "").length < 6) {
      setDetectedWaLocation(null);
      return;
    }
    setIsCheckingWaLocation(true);
    try {
      const cleanDigits = phone.replace(/\D/g, "");
      const res = await fetchWithTimeout(`${COMMERCE_API_BASE}/api/pos/customers?q=${encodeURIComponent(cleanDigits)}`, {}, 6000);
      if (res.ok) {
        const data = await res.json();
        const match = (data.customers || []).find((c: any) => c.whatsapp_location && c.whatsapp_location.hasLocation);
        if (match && match.whatsapp_location) {
          setDetectedWaLocation(match.whatsapp_location);
          if (match.whatsapp_location.deliveryFee !== undefined && match.whatsapp_location.deliveryFee !== null) {
            setDeliveryFee(Number(match.whatsapp_location.deliveryFee));
          }
          if (match.whatsapp_location.address) {
            const fullAddr = match.whatsapp_location.address && match.whatsapp_location.mapUrl
              ? `${match.whatsapp_location.address} [Maps Pin: ${match.whatsapp_location.mapUrl}]`
              : (match.whatsapp_location.mapUrl || match.whatsapp_location.address);
            setDeliveryAddress(fullAddr);
          }
          return;
        }
      }
      setDetectedWaLocation(null);
    } catch (err) {
      console.error("Error checking WhatsApp location:", err);
      setDetectedWaLocation(null);
    } finally {
      setIsCheckingWaLocation(false);
    }
  };

  const handleCustomerSearch = async (query) => {
    if (!query || query.trim().length < 2) {
      setCustomerSearchResults([]);
      setShowCustomerDropdown(false);
      return;
    }
    setIsSearchingCustomers(true);
    try {
      const res = await fetchWithTimeout(`${COMMERCE_API_BASE}/api/pos/customers?q=${encodeURIComponent(query.trim())}`, {}, 6000);
      const data = await res.json();
      if (data.customers && data.customers.length > 0) {
        setCustomerSearchResults(data.customers);
        setShowCustomerDropdown(true);
        const matchWithLocation = data.customers.find((c) => c.whatsapp_location);
        if (matchWithLocation) {
          setDetectedWaLocation(matchWithLocation.whatsapp_location);
        }
      } else {
        setCustomerSearchResults([]);
        setShowCustomerDropdown(false);
      }
    } catch (err) {
      console.error("Error searching customers:", err);
    } finally {
      setIsSearchingCustomers(false);
    }

    // Also check for WhatsApp location if the query contains digits (phone number)
    if (query.replace(/\D/g, "").length >= 6) {
      checkWhatsAppLocation(query);
    }
  };

  const handleSelectCustomer = (c) => {
    if (c.customer_name) {
      const clean = c.customer_name.trim();
      setCustomerName(clean === "." || clean === "-" ? "" : clean);
    }
    if (c.customer_phone) setCustomerPhone(c.customer_phone);
    if (c.delivery_address) setDeliveryAddress(c.delivery_address);
    const compName = (c.company_name || "").trim();
    setCustomerCompanyName(compName);
    setCustomerCompanyMof((c.company_mof || "").trim());
    setCustomerCompanyAddress((c.company_address || "").trim());
    setBillingType(c.billing_type === 'company' && compName ? 'company' : 'personal');
    if (c.whatsapp_location) {
      setDetectedWaLocation(c.whatsapp_location);
      if (c.whatsapp_location.deliveryFee !== undefined) {
        setDeliveryFee(c.whatsapp_location.deliveryFee);
      }
    } else {
      checkWhatsAppLocation(c.customer_phone);
    }
    setShowCustomerDropdown(false);
    setValidationError("");
  };

  useEffect(() => {
    if (orderType !== "delivery" || !deliveryAddress.trim()) return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetchWithTimeout(`${COMMERCE_API_BASE}/api/delivery/calculate-cost`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ branchId: parseInt(commerceBranchLink?.external_branch_id || "1", 10), address: deliveryAddress.trim() }),
        }, 8000);
        const data = await res.json();
        if (data.deliveryCost !== undefined && data.deliveryCost > 0) {
          setDeliveryFee(data.deliveryCost);
        }
      } catch (err) {
        console.error("Error calculating POS delivery fee:", err);
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [deliveryAddress, orderType]);

  const fetchProducts = async () => {
    setInitialLoadError(null);
    try {
      const data = await fetchPosCatalog(currentRestaurantId, currentBranchId || commerceBranchLink?.flow_branch_id, workspaceState.activeConcept.id);
      if (data.categories) setCategories(data.categories);
      if (data.products) setProducts(data.products);
      // Load POS Screen Matrix (modifiable screens & subscreens)
      try {
        const screens = await fetchPosScreens(currentRestaurantId, data.categories || [], data.products || [], workspaceState.activeConcept.id);
        setPosScreens(screens);
        const rootScreen = screens.find((s) => s.isRoot) || screens[0];
        if (rootScreen) {
          setCurrentScreenId(rootScreen.id);
        }
      } catch (screenErr) {
        console.warn("Could not load POS screens:", screenErr);
      }

      if (data.settings) {
        if (data.settings.toters_discount_percent !== undefined) {
          setTotersDiscountPercent(data.settings.toters_discount_percent);
          setConceptChannelAgreements(prev => ({
            ...prev,
            [workspaceState.activeConcept.id]: {
              ...(prev[workspaceState.activeConcept.id] || { noknokCommissionPct: 15, whatsappPromoPct: 0, pickupDiscountPct: 0 }),
              totersCommissionPct: data.settings.toters_discount_percent
            }
          }));
        }
        if (data.settings.noknok_discount_percent !== undefined) {
          setNoknokDiscountPercent(data.settings.noknok_discount_percent);
          setConceptChannelAgreements(prev => ({
            ...prev,
            [workspaceState.activeConcept.id]: {
              ...(prev[workspaceState.activeConcept.id] || { totersCommissionPct: 27.5, whatsappPromoPct: 0, pickupDiscountPct: 0 }),
              noknokCommissionPct: data.settings.noknok_discount_percent
            }
          }));
        }
        if (data.settings.print_server_ip) setPrintServerIP(data.settings.print_server_ip);
        if (data.settings.print_server_port) setPrintServerPort(Number(data.settings.print_server_port));
      }
    } catch (err: any) {
      console.error("Error fetching POS products:", err);
      setProducts([]); setCategories([]);
      setInitialLoadError(err.message || "Failed to connect to POS server");
    } finally {
      setLoading(false);
    }
  };

  const fetchDeliveryPricingRules = async () => {
    if (!HAS_COMMERCE_API) return;
    try {
      const res = await fetchWithTimeout(`${COMMERCE_API_BASE}/api/delivery/pricing-rules`, {}, 8000);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.rules) && data.rules.length > 0) {
          setDeliveryPricingRules(data.rules.filter((r: any) => r.is_active !== false));
        }
      }
    } catch (err) {
      console.error("Error fetching delivery pricing rules in POS:", err);
    }
  };

  const playNotificationBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const beep = (freq, startAt, dur) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.4, ctx.currentTime + startAt);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startAt + dur);
        osc.start(ctx.currentTime + startAt);
        osc.stop(ctx.currentTime + startAt + dur + 0.05);
      };
      beep(880, 0, 0.18);
      beep(1100, 0.22, 0.18);
      beep(1320, 0.44, 0.30);
    } catch (e) {}
  };

  const fireOrderNotification = (order) => {
    playNotificationBeep();
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      const notif = new Notification("🛵 New WhatsApp Order!", {
        body: `${order.customer_name || "Customer"} • $${parseFloat(order.total_amount || 0).toFixed(2)}`,
        icon: "/icon-192x192.png",
        tag: `wa-order-${order.id}`,
        renotify: true,
        requireInteraction: true,
      } as any);
      notif.onclick = () => {
        window.focus();
        setActiveTabModal("incoming");
      };
    }
  };

  const [preparingOrderCount, setPreparingOrderCount] = useState<number | null>(null);
  const {
    currentAlert: incomingAppOrderAlert,
    pendingCount: incomingAppOrderCount,
    dismissCurrent: dismissIncomingAppOrderAlert,
    dismissAll: dismissAllIncomingAppOrderAlerts,
  } = useIncomingAppOrderAlert({
    restaurantId: currentRestaurantId,
    branchId: currentBranchId,
    flowBranchId: commerceBranchLink?.flow_branch_id,
    enabled: Boolean(currentRestaurantId),
  });

  // FLOW Connect Phase 2: Non-blocking incoming Phone / WhatsApp call identification
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedCustomerAddressId, setSelectedCustomerAddressId] = useState<string | null>(null);
  const [customer360State, setCustomer360State] = useState<{
    isOpen: boolean;
    callEvent: IncomingCallEvent | null;
    phone: string | null;
    customerId: string | null;
  }>({
    isOpen: false,
    callEvent: null,
    phone: null,
    customerId: null,
  });

  const {
    currentCall: incomingCallAlert,
    pendingCount: incomingCallCount,
    dismissCurrent: dismissIncomingCallAlert,
    markOrderStarted: markIncomingCallOrderStarted,
    createCustomerExplicit: createCustomerFromIncomingCall,
    linkOrderToCustomer: linkPosOrderToCustomer,
  } = useIncomingCallAlert({
    branchId: commerceBranchLink?.flow_branch_id || currentBranchId,
    terminalId: persistentTerminalId,
    activeConceptId: workspaceState.activeConcept.id,
    userId: activeCashier?.id || user?.id || null,
    enabled: Boolean(currentRestaurantId && persistentTerminalId && workspaceState.activeConcept.id),
  });

  const applyIncomingCallToOrder = async (selection: IncomingCallOrderSelection) => {
    try {
      // Switch concept workspace cleanly if cashier chose a different authorized concept
      // (handleWorkspaceChanged automatically preserves any active draft cart per concept)
      if (selection.conceptId && selection.conceptId !== workspaceState.activeConcept.id) {
        const switchRes = await posWorkspaceService.switchConceptWorkspace(
          selection.conceptId,
          activeCashier || user
        );
        if (switchRes?.success && switchRes.state) {
          handleWorkspaceChanged(switchRes.state);
        }
      }

      // Select appropriate order channel (WhatsApp vs Phone) and prefill customer details
      const isWhatsAppSource =
        selection.callSource === 'WHATSAPP' || selection.callSource === 'WHATSAPP_BUSINESS';
      handleSelectChannelSource(isWhatsAppSource ? 'WhatsApp' : 'POS');
      setOrderType(selection.deliveryAddress ? 'delivery' : 'pickup');
      setCustomerName(selection.customerName || '');
      setCustomerPhone(selection.customerPhone || '');
      if (selection.deliveryAddress) {
        setDeliveryAddress(selection.deliveryAddress);
      }
      setSelectedCustomerId(selection.customerId);
      setSelectedCustomerAddressId(selection.addressId);
      setPosActiveView('sell');
      markIncomingCallOrderStarted(selection.callEvent.id);
    } catch (err) {
      console.warn('[FLOW Connect] Failed to prepare order from incoming call:', err);
    }
  };

  // FLOW Connect + FLOW Loyalty: Customer 360° Profile Quick Order / Add / Repeat Handlers
  const isCartOwnedByDifferentOrder = (targetCustomerId?: string | null, targetPhone?: string | null): boolean => {
    if (ticketItems.length === 0) return false;
    if (activeTableContext) return true;
    const norm = (p?: string | null) => String(p || '').replace(/\D/g, '').replace(/^9610?/, '').replace(/^0/, '');
    const curPhone = norm(customerPhone);
    const tgtPhone = norm(targetPhone);
    const sameId = Boolean(selectedCustomerId && targetCustomerId && selectedCustomerId === targetCustomerId);
    const samePhone = Boolean(curPhone && tgtPhone && curPhone === tgtPhone);
    return !(sameId || samePhone);
  };

  const applyCustomer360OrderContext = async (payload: Customer360OrderStartPayload, requireEmptyCart = false) => {
    try {
      if (requireEmptyCart && ticketItems.length > 0) {
        return;
      }
      if (isCartOwnedByDifferentOrder(payload.customerId, payload.customerPhone)) {
        return;
      }
      if (payload.conceptId && payload.conceptId !== workspaceState.activeConcept.id) {
        const switchRes = await posWorkspaceService.switchConceptWorkspace(
          payload.conceptId,
          activeCashier || user
        );
        if (switchRes?.success && switchRes.state) {
          handleWorkspaceChanged(switchRes.state);
        }
      }
      if (payload.callSource) {
        const isWa = payload.callSource === 'WHATSAPP' || payload.callSource === 'WHATSAPP_BUSINESS';
        handleSelectChannelSource(isWa ? 'WhatsApp' : 'POS');
      }
      setOrderType(payload.orderType === 'delivery' ? 'delivery' : 'pickup');
      if (payload.customerName) setCustomerName(payload.customerName);
      if (payload.customerPhone) setCustomerPhone(payload.customerPhone);
      if (payload.orderType === 'delivery' && payload.deliveryAddress) {
        setDeliveryAddress(payload.deliveryAddress);
      } else if (payload.orderType === 'pickup') {
        setDeliveryAddress('');
      }
      setSelectedCustomerId(payload.customerId || null);
      setSelectedCustomerAddressId(payload.addressId || null);
      setPosActiveView('sell');
      if (payload.callEventId) {
        markIncomingCallOrderStarted(payload.callEventId);
      }
    } catch (err) {
      console.warn('[Customer 360] Failed to apply order context:', err);
    }
  };

  const handleSelectAddressFrom360 = (
    address: Customer360Address,
    customer: { customerId: string | null; customerName: string; customerPhone: string }
  ) => {
    if (isCartOwnedByDifferentOrder(customer.customerId, customer.customerPhone)) {
      return;
    }
    setOrderType('delivery');
    setDeliveryAddress(address.display_address);
    setSelectedCustomerAddressId(address.id);
    if (customer.customerId) setSelectedCustomerId(customer.customerId);
    if (customer.customerName) setCustomerName(customer.customerName);
    if (customer.customerPhone) setCustomerPhone(customer.customerPhone);
  };

  const handleAddProductFrom360 = (product: PosProduct, ctx: Customer360OrderStartPayload) => {
    if (isCartOwnedByDifferentOrder(ctx.customerId, ctx.customerPhone)) {
      return;
    }
    void applyCustomer360OrderContext(ctx, false);
    handleQuickAddProduct(product);
  };

  const handleRepeatOrderFrom360 = (
    order: Customer360Order,
    ctx: Customer360OrderStartPayload
  ): RepeatOrderResult => {
    if (isCartOwnedByDifferentOrder(ctx.customerId, ctx.customerPhone)) {
      return {
        addedCount: 0,
        blockedReason: 'Active cart belongs to another order. Hold, settle, or clear the current cart first.',
        skippedUnavailable: [],
        priceChanges: [],
        removedCustomizations: [],
      };
    }

    void applyCustomer360OrderContext(ctx, false);
    // Repeat Order safety: NEVER reuse previous discounts, payments, or loyalty authorizations
    setSelectedDiscountRule(null);
    setDiscountType("none");

    const liveById = new Map<string, any>();
    for (const p of products as any[]) {
      liveById.set(String(p.id), p);
      if (p.master_product_id != null) liveById.set(String(p.master_product_id), p);
    }

    const newCartItems: any[] = [];
    const skippedUnavailable: string[] = [];
    const priceChanges: Array<{ productName: string; oldPrice: number; newPrice: number }> = [];
    const removedCustomizations: Array<{ productName: string; removed: string[] }> = [];

    for (const histItem of order.items || []) {
      const liveProd = liveById.get(String(histItem.product_id));
      const isUnavail =
        !liveProd ||
        liveProd.is_active === false ||
        ['deleted', 'archived', 'unavailable', 'unavailable today', 'out_of_stock'].includes(
          String(liveProd.status || '').toLowerCase()
        ) ||
        isProduct86d(liveProd.id);

      if (isUnavail) {
        skippedUnavailable.push(histItem.product_name || 'Item');
        continue;
      }

      // Keep only customizations that are still valid and not 86'd; report any invalid/removed ones
      const liveCustNames = new Set(
        (liveProd.customizations || []).map((c: any) => String(c.name || c.ingredient || '').toLowerCase())
      );
      const validCustomizations: Array<{ name: string; price: number }> = [];
      const invalidNames: string[] = [];

      for (const c of histItem.customizations || []) {
        const nm = String(c?.name || '').trim();
        if (!nm) continue;
        const nmLower = nm.toLowerCase();
        const existsInLive = liveCustNames.size === 0 || liveCustNames.has(nmLower);
        const is86 = isCustomization86d(c.id || nm);
        if (existsInLive && !is86) {
          validCustomizations.push({ name: nm, price: Number(c.price || 0) });
        } else {
          invalidNames.push(nm);
        }
      }

      if (invalidNames.length > 0) {
        removedCustomizations.push({ productName: liveProd.name, removed: invalidNames });
      }

      const custDelta = validCustomizations.reduce((s: number, c: any) => s + Number(c.price || 0), 0);
      const effectiveBasePrice = resolveEffectivePosPrice(liveProd, selectedChannel);
      const finalUnitPrice = Number(effectiveBasePrice || 0) + custDelta;
      const oldUnitPrice = Number(histItem.unit_price_usd || 0);
      if (oldUnitPrice > 0 && Math.abs(finalUnitPrice - oldUnitPrice) >= 0.01) {
        priceChanges.push({
          productName: liveProd.name,
          oldPrice: oldUnitPrice,
          newPrice: finalUnitPrice,
        });
      }

      const newLineId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : 'line-' + Date.now() + '-' + Math.random().toString(36).substring(2, 8);

      newCartItems.push({
        line_item_id: newLineId,
        product_id: liveProd.id,
        name: liveProd.name,
        base_price: effectiveBasePrice,
        unit_price: finalUnitPrice,
        qty: Math.max(1, Number(histItem.quantity || 1)),
        selectedCustomizations: validCustomizations,
        note: histItem.comment || '',
        isOrdered: false,
        item_added_by: activeCashier?.name || user?.name || 'Cashier',
        item_added_by_id: activeCashier?.id || user?.id || null,
      });
    }

    if (newCartItems.length > 0) {
      setTicketItems((prev: any[]) => [...prev, ...newCartItems]);
    }
    return {
      addedCount: newCartItems.length,
      skippedUnavailable,
      priceChanges,
      removedCustomizations,
    };
  };
  useEffect(() => {
    let cancelled = false;
    setPreparingOrderCount(null);
    const refresh = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const rows = await loadPreparingOrders(
          currentBranchId || commerceBranchLink?.flow_branch_id,
          commerceBranchLink?.external_branch_id,
          currentRestaurantId,
          undefined,
          workspaceState.activeConcept.id
        );
        const nonTableOrders = rows.filter((r: any) => {
          const hasTableLabel = typeof r.table_label === 'string' && r.table_label.trim().length > 0;
          const status = String(r.status || '').toLowerCase();
          return !hasTableLabel && status !== 'occupied' && status !== 'bill_requested' && !isFutureScheduled(r);
        });
        if (!cancelled) setPreparingOrderCount(nonTableOrders.length);
      } catch { if (!cancelled) setPreparingOrderCount(null); }
    };
    void refresh();
    const timer = setInterval(refresh, 10000);
    window.addEventListener('focus', refresh);
    window.addEventListener('flow:order_settled', refresh);
    window.addEventListener('flow:order_created', refresh);
    window.addEventListener('flow:order_cancelled', refresh);
    window.addEventListener('flow:table_settled', refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('flow:order_settled', refresh);
      window.removeEventListener('flow:order_created', refresh);
      window.removeEventListener('flow:order_cancelled', refresh);
      window.removeEventListener('flow:table_settled', refresh);
    };
  }, [currentRestaurantId, currentBranchId, commerceBranchLink?.flow_branch_id, commerceBranchLink?.external_branch_id, inventoryRevision, workspaceState.activeConcept.id]);

  // Customer Requests & Daily Pre-Order Reminder sync
  const refreshCustomerRequestsAndReminders = async () => {
    if (!currentRestaurantId) return;
    setCustomerRequestsLoading(true);
    try {
      const today = businessDay();
      const [reqRes, preOrders] = await Promise.all([
        listCustomerRequests({
          restaurantId: currentRestaurantId,
          conceptId: workspaceState.activeConcept.id,
          branchId: currentBranchId || commerceBranchLink?.flow_branch_id,
        }),
        loadDuePreOrders({
          restaurantId: currentRestaurantId,
          branchId: currentBranchId || commerceBranchLink?.flow_branch_id,
          externalBranchId: commerceBranchLink?.external_branch_id,
          conceptId: workspaceState.activeConcept.id,
          today,
        }),
      ]);

      setCustomerRequests(reqRes.data);
      setCustomerRequestsTableMissing(Boolean(reqRes.tableMissing));
      setDuePreOrders(preOrders);
    } catch (err) {
      console.warn('[POS Requests] Failed to load customer requests / pre-orders:', err);
    } finally {
      setCustomerRequestsLoading(false);
    }
  };

  useEffect(() => {
    if (!currentRestaurantId) return;
    void refreshCustomerRequestsAndReminders();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void refreshCustomerRequestsAndReminders();
    }, 60000);
    const onOrderEvent = () => {
      void refreshCustomerRequestsAndReminders();
    };
    window.addEventListener('flow:order_settled', onOrderEvent);
    window.addEventListener('flow:order_created', onOrderEvent);
    window.addEventListener('flow:order_cancelled', onOrderEvent);
    return () => {
      clearInterval(interval);
      window.removeEventListener('flow:order_settled', onOrderEvent);
      window.removeEventListener('flow:order_created', onOrderEvent);
      window.removeEventListener('flow:order_cancelled', onOrderEvent);
    };
  }, [
    currentRestaurantId,
    currentBranchId,
    commerceBranchLink?.flow_branch_id,
    commerceBranchLink?.external_branch_id,
    workspaceState.activeConcept.id,
    activeCashier?.id,
  ]);

  const dueCustomerRequests = useMemo(() => {
    const today = businessDay();
    return customerRequests.filter((r) => isRequestDueOrOverdue(r, today));
  }, [customerRequests]);

  const totalDueRemindersCount = dueCustomerRequests.length + duePreOrders.length;

  const fetchOrdersQueue = async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (isPollingRef.current) return;
    isPollingRef.current = true;
    try {
      if (!HAS_COMMERCE_API) {
        const [pendingRes, heldRes] = await Promise.all([
          supabase.from('orders').select('*').eq('status', 'pending').limit(50),
          supabase.from('orders').select('*').eq('status', 'held').limit(50)
        ]);
        const incoming = pendingRes.data || [];
        setPendingOrders(incoming);
        setHeldOrders(heldRes.data || []);
        return;
      }
      const [pendingRes, heldRes] = await Promise.all([
        fetchWithTimeout(`${COMMERCE_API_BASE}/api/pos/orders?type=pending`, {}, 8000),
        fetchWithTimeout(`${COMMERCE_API_BASE}/api/pos/orders?type=held`, {}, 8000)
      ]);
      const pendingData = await pendingRes.json();
      const heldData = await heldRes.json();

      if (pendingData.orders) {
        const incoming = pendingData.orders;
        setPendingOrders(incoming);
        if (!isFirstPollRef.current && knownOrderIdsRef.current) {
          incoming
            .filter((o) => !knownOrderIdsRef.current.has(o.id))
            .forEach((o) => fireOrderNotification(o));
        }
        knownOrderIdsRef.current = new Set(incoming.map((o) => o.id));
        isFirstPollRef.current = false;
      }
      if (heldData.orders) setHeldOrders(heldData.orders);
    } catch (err) {
      console.error("Error fetching orders queue:", err);
    } finally {
      isPollingRef.current = false;
    }
  };

  const handleRejectPendingOrder = (orderId: string | number) => {
    const staffUser = activeCashier || user;
    const canCancel = isManager || hasPosPermission(staffUser, 'cancel_entire_order');

    const executeReject = () => {
      const order = (pendingOrders || []).find((o: any) => o.id === orderId);
      const items: CanceledItemDetail[] = (order?.items || []).map((i: any) => ({
        name: i.product_name || i.name || 'Item',
        qty: i.quantity || i.qty || 1,
        price: i.unit_price || 0
      }));

      setVoidModalState({
        isOpen: true,
        orderId,
        items,
        voidType: 'order_cancellation',
        onSuccess: () => {
          setPendingOrders((prev: any) => prev.filter((o: any) => o.id !== orderId));
        }
      });
    };

    if (canCancel) {
      executeReject();
    } else {
      setSupervisorAuthRequest({
        actionKey: 'cancel_entire_order',
        actionTitle: `Reject Pending Order #${orderId}`,
        orderId,
        requireReason: true,
        defaultReason: 'Staff rejected pending order',
        onAuthorized: async () => {
          executeReject();
        }
      });
    }
  };

  const handleDeleteHeldOrder = (orderId: string | number) => {
    const staffUser = activeCashier || user;
    const canCancel = isManager || hasPosPermission(staffUser, 'cancel_entire_order');

    const executeDelete = () => {
      const order = (heldOrders || []).find((o: any) => o.id === orderId);
      const items: CanceledItemDetail[] = (order?.items || []).map((i: any) => ({
        name: i.product_name || i.name || 'Item',
        qty: i.quantity || i.qty || 1,
        price: i.unit_price || 0
      }));

      setVoidModalState({
        isOpen: true,
        orderId,
        items,
        voidType: 'order_cancellation',
        onSuccess: () => {
          setHeldOrders((prev: any) => prev.filter((o: any) => o.id !== orderId));
        }
      });
    };

    if (canCancel) {
      executeDelete();
    } else {
      setSupervisorAuthRequest({
        actionKey: 'cancel_entire_order',
        actionTitle: `Cancel Held Order #${orderId}`,
        orderId,
        requireReason: true,
        defaultReason: 'Staff canceled held order',
        onAuthorized: async () => {
          executeDelete();
        }
      });
    }
  };

  const handleDirectVoidOrder = (order: any) => {
    const staffUser = activeCashier || user;
    const isCompleted = order.statusGroup === 'COMPLETED' || order.rawOrder?.status === 'completed';
    const requiredPermission = isCompleted ? 'refund_payment' : 'cancel_entire_order';
    const canVoid = isManager || hasPosPermission(staffUser, requiredPermission);

    const executeDirectVoid = () => {
      const raw = order.rawOrder || order;
      const items: CanceledItemDetail[] = (order.items || raw.items || []).map((i: any) => ({
        name: i.name || i.product_name || 'Item',
        qty: i.quantity || i.qty || 1,
        price: i.unitPrice || i.unit_price || 0
      }));

      setVoidModalState({
        isOpen: true,
        orderId: order.id,
        items,
        voidType: isCompleted ? 'refund' : 'order_cancellation',
        onSuccess: () => {
          fetchOrdersQueue();
        }
      });
    };

    if (canVoid) {
      executeDirectVoid();
    } else {
      setSupervisorAuthRequest({
        actionKey: requiredPermission,
        actionTitle: `${isCompleted ? 'Refund' : 'Cancel'} Order #${order.id}`,
        orderId: order.id,
        requireReason: true,
        defaultReason: `${isCompleted ? 'Order refund' : 'Order cancellation'} authorization`,
        onAuthorized: async () => {
          executeDirectVoid();
        }
      });
    }
  };

  const releaseCurrentOrderLock = async () => {
    if (!HAS_COMMERCE_API || !editingOrderId) return;
    try {
      await fetch(`${COMMERCE_API_BASE}/api/pos/orders/${editingOrderId}/release`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claimed_terminal: posTerminalId })
      });
    } catch (e) {
      console.warn("Error releasing order lock:", e);
    }
  };

  const handleRestoreHeldTicket = async (o) => {
    if (!o) return;
    if (!HAS_COMMERCE_API) {
      loadOrderToTicket(o, "POS");
      setActiveTabModal(null);
      return;
    }
    if (o.claimed_terminal && o.claimed_terminal !== posTerminalId) {
      const confirmOverride = window.confirm(
        `Order #${o.id} is currently claimed by ${o.claimed_by || "another cashier"} on ${o.claimed_terminal}.\n\nDo you want to override this claim as manager?`
      );
      if (!confirmOverride) return;
      try {
        const res = await fetch(`${COMMERCE_API_BASE}/api/pos/orders/${o.id}/claim`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            claimed_by: "Cashier",
            claimed_terminal: posTerminalId,
            force_override: true
          })
        });
        const data = await res.json();
        if (data.success) {
          loadOrderToTicket(o, "POS");
          setActiveTabModal(null);
        } else {
          alert(data.error || "Failed to claim order");
        }
      } catch (err) {
        console.error("Error claiming order:", err);
      }
      return;
    }

    try {
      const res = await fetch(`${COMMERCE_API_BASE}/api/pos/orders/${o.id}/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claimed_by: "Cashier",
          claimed_terminal: posTerminalId,
          force_override: false
        })
      });
      const data = await res.json();
      if (res.status === 409 || data.conflict) {
        alert(data.error || "Order is currently being handled by another terminal.");
        return;
      }
      loadOrderToTicket(o, "POS");
      setActiveTabModal(null);
    } catch (err) {
      console.error("Error claiming order:", err);
      loadOrderToTicket(o, "POS");
      setActiveTabModal(null);
    }
  };

  const isOrderAlreadySettled = (o: any, adapted?: any): boolean => {
    if (!o && !adapted) return false;
    const rawStatus = String(o?.status || adapted?.rawStatus || '').toLowerCase();
    const statusGroup = String(adapted?.statusGroup || o?.status_group || '').toUpperCase();
    if (statusGroup === 'CANCELLED' || ['cancelled', 'canceled', 'voided'].includes(rawStatus)) return false;
    if (statusGroup === 'COMPLETED' || ['completed', 'paid', 'paid_in_advance', 'closed', 'delivered'].includes(rawStatus)) return true;
    const payStatus = String(adapted?.paymentStatus || o?.payment_status || '').toLowerCase();
    if (payStatus === 'paid' || payStatus === 'paid_legacy') return true;
    if (adapted?.isPaidInAdvance) return true;
    if (o?.completed_at || o?.invoice_number) return true;
    if (o?.special_instructions && String(o.special_instructions).includes('PAID_IN_ADVANCE')) return true;
    if (o?.scheduled_notes && String(o.scheduled_notes).includes('PAID_IN_ADVANCE')) return true;
    if (o?.scheduled_note && String(o.scheduled_note).includes('PAID_IN_ADVANCE')) return true;
    return false;
  };

  const loadOrderToTicket = (o, defaultChannel = "WhatsApp") => {
    if (!o) return;
    const isOrderCancelled =
      ['cancelled', 'canceled', 'voided'].includes(String(o.status || '').toLowerCase()) ||
      String(o.status_group || '').toUpperCase() === 'CANCELLED';
    if (isOrderCancelled) {
      alert("This order is canceled and cannot be edited or modified.");
      return;
    }
    if (isOrderAlreadySettled(o)) {
      alert("🔒 This order has already been paid and settled and cannot be edited or settled again. Please create a new order for any additional items.");
      return;
    }
    setEditingOrderId(o.id);
    const rawCustName = (o.customer_name || "").trim();
    setCustomerName(rawCustName === "." || rawCustName === "-" ? "" : rawCustName);
    setCustomerPhone(o.customer_phone || "");
    setDeliveryAddress(o.delivery_address || "");
    setCustomerCompanyName(o.company_name || "");
    setCustomerCompanyMof(o.company_mof || "");
    setCustomerCompanyAddress(o.company_address || "");
    setBillingType(o.billing_type === 'company' && o.company_name ? 'company' : 'personal');

    // 1. Automatically turn origin / channel to WhatsApp (or the order's specific channel)
    const channelRaw = o.order_source || defaultChannel;
    let channel = "WhatsApp";
    if (channelRaw) {
      const lower = String(channelRaw).toLowerCase();
      if (lower.includes("toter")) channel = "Toters";
      else if (lower.includes("nok")) channel = "NokNok";
      else if (lower.includes("what") || lower.includes("wa")) channel = "WhatsApp";
      else if (lower.includes("app")) channel = "App";
      else if (lower === "pos" || lower === "pick-up" || lower === "pickup") channel = null;
      else channel = channelRaw;
    }
    setSelectedChannel(channel);

    // 2. Load order type (delivery vs pickup vs dine_in) & delivery fee
    const fee = o.delivery_fee !== undefined && o.delivery_fee !== null ? Number(o.delivery_fee) : 0;
    const isDineIn = (o.order_type || "").toLowerCase() === "dine_in" || Boolean(o.table_label);
    const isDelivery = !isDineIn && (
      (o.order_type || "").toLowerCase() === "delivery" ||
      fee > 0 ||
      (Boolean(o.delivery_address) && (o.order_type || "").toLowerCase() !== "pickup")
    );
    setOrderType(isDineIn ? "dine_in" : (isDelivery ? "delivery" : "pickup"));
    setDeliveryFee(fee);

    // 4. Map ticket items
    const rawItemsList = o.items || o.pos_order_items || [];
    const items = rawItemsList.map((i) => {
      const custs = restoreModifiers(i, products.find(p => String(p.id) === String(i.product_id))?.customizations || []);

      const rawName = String(i.product_name || i.name || '').trim();
      const isHold = Boolean(i.isHoldSeparator) ||
        String(i.product_id || '').startsWith('hold_') ||
        rawName.toUpperCase() === 'HOLD' ||
        rawName.toUpperCase().includes('HOLD FOR NEXT COURSE') ||
        rawName.toUpperCase() === '--- HOLD ---';

      const itemQty = Number(i.quantity || i.qty) || 1;
      return {
        product_id: isHold ? (i.product_id || 'hold_separator_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6)) : (i.product_id || i.id),
        name: isHold ? 'HOLD' : (i.product_name || i.name),
        unit_price: isHold ? 0 : (Number(i.unit_price) || 0),
        qty: itemQty,
        originalQty: !isHold ? itemQty : 0,
        selectedCustomizations: custs,
        note: i.comment || i.note || (isHold ? "Kitchen waits for fire" : ""),
        isHoldSeparator: isHold,
        isOrdered: !isHold,
        order_item_id: i.id,
        line_item_id: i.line_item_id || String(i.id)
      };
    });
    setTicketItems(items);

    // 5. Load discount
    const itemsSubtotal = items.reduce((sum, item) => sum + item.unit_price * item.qty, 0);
    const discAmt = Number(o.discount_amount) || 0;

    if (discAmt > 0) {
      if (itemsSubtotal > 0 && Math.abs(discAmt - itemsSubtotal * 0.15) < 0.05) {
        setDiscountType("wa15");
      } else if (itemsSubtotal > 0 && Math.abs(discAmt - itemsSubtotal * 0.10) < 0.05) {
        setDiscountType("10%");
      } else if (itemsSubtotal > 0 && Math.abs(discAmt - itemsSubtotal * 0.05) < 0.05) {
        setDiscountType("5%");
      } else if (itemsSubtotal > 0 && Math.abs(discAmt - itemsSubtotal * (totersDiscountPercent / 100)) < 0.05 && channel === "Toters") {
        setDiscountType("toters");
      } else if (itemsSubtotal > 0 && Math.abs(discAmt - itemsSubtotal * (noknokDiscountPercent / 100)) < 0.05 && channel === "NokNok") {
        setDiscountType("noknok");
      } else {
        setDiscountType("custom");
        setDiscountIsPercent(false);
        setDiscountValInput(discAmt);
      }
    } else {
      setDiscountType(channel === "WhatsApp" ? "wa15" : channel === "Toters" ? "toters" : channel === "NokNok" ? "noknok" : "none");
    }

    // 6. Check WhatsApp location
    if (o.whatsapp_location) {
      setDetectedWaLocation(o.whatsapp_location);
    } else if (o.customer_phone) {
      checkWhatsAppLocation(o.customer_phone);
    }

    // 7. Load scheduled order date, time, and notes
    const isSched = Boolean(
      o.is_scheduled ||
      o.scheduled_for ||
      o.scheduled_date ||
      (o.special_instructions && String(o.special_instructions).includes('SCHEDULED'))
    );

    if (isSched) {
      const schedStr = o.scheduled_for || o.scheduled_date || "";
      const displayStr = String(o.scheduled_time_display || "").trim();
      const isDateOnlyDisplay = /^\d{4}-\d{2}-\d{2}$/.test(displayStr);
      if (schedStr) {
        const trimmedSched = String(schedStr).trim();
        const hasTz = /T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/i.test(trimmedSched);
        if (hasTz) {
          const dt = new Date(trimmedSched);
          if (!isNaN(dt.getTime())) {
            const yyyy = dt.getFullYear();
            const mm = String(dt.getMonth() + 1).padStart(2, '0');
            const dd = String(dt.getDate()).padStart(2, '0');
            const hh = String(dt.getHours()).padStart(2, '0');
            const min = String(dt.getMinutes()).padStart(2, '0');
            setScheduledOrderDate(`${yyyy}-${mm}-${dd}`);
            const rawTimePart = `${hh}:${min}`;
            setScheduledOrderTime((!(isDateOnlyDisplay && rawTimePart === "00:00")) ? rawTimePart : "");
          }
        } else {
          const parts = trimmedSched.split(/[\sT]+/);
          if (parts[0]) setScheduledOrderDate(parts[0]);
          const rawTimePart = parts[1] ? parts[1].slice(0, 5) : "";
          setScheduledOrderTime((rawTimePart && !(isDateOnlyDisplay && rawTimePart === "00:00")) ? rawTimePart : "");
        }
      } else {
        setScheduledOrderDate(getTodayLocalIsoDate());
        setScheduledOrderTime("");
      }
      if (o.scheduled_time) {
        setScheduledOrderTime(String(o.scheduled_time).slice(0, 5));
      }
      setScheduledOrderNote(o.scheduled_notes || o.scheduled_note || "");
    } else {
      resetScheduledOrderState();
    }

    setActiveTabModal(null);
  };

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
    fetchProducts();
    fetchOrdersQueue();
    fetchBranchStatusAndPrompt();
    fetchDeliveryPricingRules();
    const interval = setInterval(fetchOrdersQueue, 10000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!currentRestaurantId || !currentBranchId) return;
    let cancelled = false;
    const refreshCatalog = async () => {
      try {
        const catalogue = await fetchPosCatalog(currentRestaurantId, currentBranchId, workspaceState.activeConcept.id);
        if (!cancelled) {
          setProducts(catalogue.products);
          setCategories(catalogue.categories);
          setInitialLoadError(null);
          try {
            const scrs = await fetchPosScreens(currentRestaurantId, catalogue.categories || [], catalogue.products || [], workspaceState.activeConcept.id);
            setPosScreens(scrs);
          } catch (e) {}
        }
      } catch (error: any) {
        if (!cancelled) {
          // Preserve already-loaded menu when offline or on transient focus refresh errors
          setProducts((prev: any[]) => {
            if (prev && prev.length > 0) return prev;
            setInitialLoadError(error.message || 'Could not refresh the POS catalogue.');
            return [];
          });
        }
      }
    };
    void refreshCatalog(); window.addEventListener('focus', refreshCatalog);
    return () => { cancelled = true; window.removeEventListener('focus', refreshCatalog); };
  }, [currentRestaurantId, currentBranchId, workspaceState.activeConcept.id]);

  // Category Name Helper: Strips "OVRLOAD" for display while preserving DB matching
  const formatCategoryDisplay = (name) => {
    if (!name) return "";
    return name.replace(/ovrload\s*/gi, "").trim();
  };

  const normalizeCat = (str) => (str || "").toLowerCase().replace(/ovrload\s*/gi, "").trim();

  // Dynamic Category List Generation
  const dbCatNames = Array.from(new Set(categories.map((c) => c.name).filter(Boolean)));
  const availableCategoryList = [
    "⭐ Favorites",
    ...(dbCatNames.length > 0 ? dbCatNames : ["Meals", "Wraps", "Quesa", "Sweets", "Shakes", "Sides", "Drinks", "Dips"]),
  ];

  const filteredProducts = products.filter((p) => {
    if (selectedCategory === "⭐ Favorites") {
      if (favoriteProductIds.length > 0) {
        return favoriteProductIds.includes(p.id);
      }
      const pName = (p.name || "").toLowerCase();
      const isFav = FAVORITE_PRODUCT_NAMES.some((fav) => pName.includes(fav));
      if (isFav) return true;
      const anyFavMatch = products.some((item) => FAVORITE_PRODUCT_NAMES.some((f) => (item.name || "").toLowerCase().includes(f)));
      if (!anyFavMatch) return true;
      return false;
    }
    if (selectedCategory === "All") return true;

    const targetNorm = normalizeCat(selectedCategory);
    const prodNorm = normalizeCat(p.category_name);

    if (!targetNorm) return true;

    return (
      prodNorm === targetNorm ||
      prodNorm.includes(targetNorm) ||
      targetNorm.includes(prodNorm)
    );
  });

  const handleQuickAddProduct = (product, bypassStaffMealGate = false) => {
    const isProductUnavail = !product || product.is_active === false ||
      ['deleted', 'archived', 'unavailable', 'unavailable today', 'out_of_stock'].includes(String(product.status || '').toLowerCase()) ||
      isProduct86d(product.id);
    if (isProductUnavail) {
      alert(`⚠️ "${product?.name || 'This item'}" is currently unavailable and cannot be added to the order.`);
      return;
    }
    if (!isShiftOpen) {
      setIsOpenShiftModalOpen(true);
      return;
    }
    if (isOverdueShift) {
      setIsOverdueModalOpen(true);
      return;
    }

    const staffUser = activeCashier || user;
    if (!hasPosPermission(staffUser, 'add_items') && !hasPosPermission(staffUser, 'create_order')) {
      alert(`⚠️ Your assigned role (${staffUser?.role || 'Staff'}) does not have permission to add items or create orders.`);
      return;
    }

    if (isReadOnlyOtherWaiterTable) {
      alert(`🔒 Read-only: Table ${activeTableContext?.tableCode} belongs to ${activeTableContext?.waiterName}. You can view the basket and print the bill, but cannot add or edit items.`);
      return;
    }

    const tableAssignedWaiter = activeTableContext?.waiterName;
    const currentStaffName = staffUser?.name;
    const isOtherWaitersTable = Boolean(tableAssignedWaiter && currentStaffName && tableAssignedWaiter.toLowerCase() !== currentStaffName.toLowerCase());
    if (isOtherWaitersTable && !isManager && !hasPosPermission(staffUser, 'add_items_to_other_tables')) {
      alert(`⚠️ You do not have permission to add items to another server's table (Table ${activeTableContext?.tableCode} assigned to ${tableAssignedWaiter}).`);
      return;
    }

    if (isProduct86d(product.id)) {
      alert(`⚠️ "${product.name}" is currently 86'd (unavailable) by the kitchen.`);
      return;
    }
    const isStaffMeal = isStaffMealProduct(product, categories, activePosScreen?.name);
    if (isStaffMeal && !selectedStaffMealEmployee && !bypassStaffMealGate) {
      setPendingStaffMealProduct(product);
      setIsStaffMealModalOpen(true);
      return;
    }
    if (product.customizations && product.customizations.length > 0) {
      handleOpenCustomization(product, null, bypassStaffMealGate);
      return;
    }
    const existingIndex = ticketItems.findIndex(
      (item) => !item.isOrdered && item.product_id === product.id && (!item.selectedCustomizations || item.selectedCustomizations.length === 0) && !item.note
    );

    if (existingIndex > -1) {
      const updated = [...ticketItems];
      updated[existingIndex].qty += 1;
      setTicketItems(updated);
    } else {
      const newLineId = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'line-' + Date.now() + '-' + Math.random().toString(36).substring(2, 8);

      const effectivePrice = resolveEffectivePosPrice(product, selectedChannel);
      const masterPrice = typeof (product as any).price === 'number' && (product as any).price > 0
        ? (product as any).price
        : (typeof product.unit_price_usd === 'number' && !isNaN(product.unit_price_usd) ? product.unit_price_usd : 0);
      const finalPrice = typeof effectivePrice === 'number' && !isNaN(effectivePrice) && effectivePrice > 0
        ? effectivePrice
        : masterPrice;
      setTicketItems([
        ...ticketItems,
        {
          line_item_id: newLineId,
          product_id: product.id,
          name: product.name,
          base_price: finalPrice,
          unit_price: finalPrice,
          qty: 1,
          selectedCustomizations: [],
          note: "",
          category_id: product.category_id,
          category_name: product.category_name || product.category || "",
          is_staff_meal: isStaffMeal,
          isOrdered: false,
          item_added_by: activeCashier?.name || user?.name || "Cashier",
          item_added_by_id: activeCashier?.id || user?.id || null
        },
      ]);
    }

    if (isStaffMeal && !selectedStaffMealEmployee) {
      setIsStaffMealModalOpen(true);
    }
  };

  // Screen Matrix Navigation Helpers
  const activePosScreen = useMemo(() => {
    if (!posScreens || posScreens.length === 0) return null;
    return posScreens.find((s) => s.id === currentScreenId) || posScreens.find((s) => s.isRoot) || posScreens[0];
  }, [posScreens, currentScreenId]);

  const activeGridConfig = useMemo(() => {
    const btnCount = activePosScreen?.buttons?.length || 0;
    if (isPortrait) {
      if (btnCount <= 9) return { cols: 3, rows: 4, totalSlots: 12 };
      if (btnCount <= 16) return { cols: 4, rows: 4, totalSlots: 16 };
      return { cols: 4, rows: 5, totalSlots: 20 };
    }
    return calculateDynamicGrid(
      btnCount,
      activePosScreen?.gridCols,
      activePosScreen?.gridRows
    );
  }, [activePosScreen?.buttons?.length, activePosScreen?.gridCols, activePosScreen?.gridRows, isPortrait]);

  const activeGridDensity = useMemo(() => {
    return getGridButtonDensity(activeGridConfig.cols, activeGridConfig.rows);
  }, [activeGridConfig.cols, activeGridConfig.rows]);

  const handleNavigateToSubscreen = (targetScreenId?: string) => {
    if (!targetScreenId) return;
    setScreenStack((prev) => [...prev, currentScreenId]);
    setCurrentScreenId(targetScreenId);
  };

  const handleBackToParentScreen = () => {
    if (screenStack.length > 0) {
      const prevScreenId = screenStack[screenStack.length - 1];
      setScreenStack((prev) => prev.slice(0, -1));
      setCurrentScreenId(prevScreenId);
    } else {
      const rootScreen = posScreens.find((s) => s.isRoot) || posScreens[0];
      if (rootScreen) setCurrentScreenId(rootScreen.id);
    }
  };

  const handleOpenOpenItemModal = (itemToEdit?: any, index?: number) => {
    if (!isShiftOpen) {
      setIsOpenShiftModalOpen(true);
      return;
    }
    if (isOverdueShift) {
      setIsOverdueModalOpen(true);
      return;
    }
    if (itemToEdit && index !== undefined && index !== null) {
      setOpenItemInitialData({
        name: itemToEdit.name || 'Divers',
        unitPrice: Number(itemToEdit.unit_price || itemToEdit.base_price || 0),
        qty: Number(itemToEdit.qty || 1),
        unit: itemToEdit.unit_of_measure || '',
        note: itemToEdit.note || '',
        editingIndex: index
      });
    } else {
      setOpenItemInitialData(null);
    }
    setIsOpenItemModalOpen(true);
  };

  const handleSaveOpenItem = (data: OpenItemData) => {
    const newLineId = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : 'line-' + Date.now() + '-' + Math.random().toString(36).substring(2, 8);

    const displayName = data.name.trim() || 'Divers';
    const unitStr = data.unit ? `${data.qty}${data.unit}` : '';
    const rateStr = data.unit ? `@ $${data.unitPrice.toFixed(2)}/${data.unit}` : '';
    const formattedNote = [
      unitStr && rateStr ? `${unitStr} ${rateStr}` : '',
      data.note || ''
    ].filter(Boolean).join(' | ');

    if (data.editingIndex !== null && data.editingIndex !== undefined && ticketItems[data.editingIndex]) {
      const updated = [...ticketItems];
      const existing = updated[data.editingIndex];
      updated[data.editingIndex] = {
        ...existing,
        name: displayName,
        base_price: data.unitPrice,
        unit_price: data.unitPrice,
        qty: data.qty,
        unit_of_measure: data.unit || '',
        note: formattedNote,
        selectedCustomizations: data.unit ? [{ name: `${unitStr} ${rateStr}`, price: 0 }] : [],
        is_custom_item: true
      };
      setTicketItems(updated);
    } else {
      setTicketItems(prev => [
        ...prev,
        {
          line_item_id: newLineId,
          product_id: 'custom_divers_' + Date.now(),
          name: displayName,
          base_price: data.unitPrice,
          unit_price: data.unitPrice,
          qty: data.qty,
          unit_of_measure: data.unit || '',
          note: formattedNote,
          selectedCustomizations: data.unit ? [{ name: `${unitStr} ${rateStr}`, price: 0 }] : [],
          is_custom_item: true,
          isOrdered: false,
          item_added_by: activeCashier?.name || user?.name || "Cashier",
          item_added_by_id: activeCashier?.id || user?.id || null
        }
      ]);
    }
  };

  const handleTouchButtonPress = (btn: PosScreenButton) => {
    if (btn.type === 'screen') {
      handleNavigateToSubscreen(btn.targetScreenId);
    } else if (
      (btn as any).type === 'open_item' ||
      (btn.label || '').trim().toLowerCase() === 'divers' ||
      (btn.label || '').trim().toLowerCase().startsWith('divers')
    ) {
      handleOpenOpenItemModal();
    } else {
      if (!isShiftOpen) {
        setIsOpenShiftModalOpen(true);
        return;
      }
      if (isOverdueShift) {
        setIsOverdueModalOpen(true);
        return;
      }
      const prod = products.find((p: any) => String(p.id) === String(btn.productId)) ||
                   products.find((p: any) => (p.name || '').trim().toLowerCase() === (btn.label || '').trim().toLowerCase());

      const isUnavailable = !prod || prod.is_active === false ||
        ['deleted', 'archived', 'unavailable', 'unavailable today', 'out_of_stock'].includes(String(prod.status || '').toLowerCase()) ||
        isProduct86d((prod as any).id);

      if (isUnavailable) {
        alert(`⚠️ "${btn.label}" is currently unavailable and cannot be ordered.`);
        return;
      }

      if (isProduct86d((prod as any).id)) {
        alert(`⚠️ "${(prod as any).name}" is currently 86'd (unavailable) by the kitchen.`);
        return;
      }

      if ((prod as any).customizations && (prod as any).customizations.length > 0) {
        handleOpenCustomization(prod);
      } else {
        handleQuickAddProduct(prod);
      }
    }
  };

  // Horizontal Bottom Bar Action 3: Hold
  // In Table Mode: Course Hold separator for kitchen pacing
  // In Sell Mode: Opens popup to schedule the order for pickup / delivery
  const handleInsertHold = () => {
    if (ticketItems.length === 0) {
      alert("⚠️ Please add items to the ticket first.");
      return;
    }

    // In Sell mode (OTC / no active table): Deactivated in Sell screen (use Settle & Close)
    if (!activeTableContext) {
      if (validateOrder()) setIsScheduleModalOpen(true);
      return;
    }

    // In Dine-In Table mode: Course hold separator
    const lastItem: any = ticketItems[ticketItems.length - 1];
    if (lastItem?.isHoldSeparator || lastItem?.name === 'HOLD') {
      alert("⚠️ A Hold line is already placed at this position.");
      return;
    }

    setTicketItems((prev: any) => [
      ...prev,
      {
        product_id: 'hold_separator_' + Date.now(),
        name: 'HOLD',
        unit_price: 0,
        qty: 1,
        selectedCustomizations: [],
        note: 'Kitchen waits for fire',
        isHoldSeparator: true
      }
    ]);
  };

  // Horizontal Bottom Bar Action 5: Kitchen Firing Command (Active till fire count < hold count per table)
  const handleKitchenFireChit = async (tableOrder?: { orderId: number; tableCode: string; items: any[]; waiterName?: string }) => {
    if (!isShiftOpen) {
      alert("⚠️ A FLOW shift cash session must be open before firing kitchen rounds.");
      setIsOpenShiftModalOpen(true);
      return;
    }
    if (fireInProgress.current) return;
    const fireKey = tableOrder ? tableFireKey(tableOrder.orderId, tableOrder.tableCode) : currentTableKey;
    const holdCount = tableOrder ? countHeldCourses(tableOrder.items) : currentTableHolds;
    const firedCount = tableFireCounts[fireKey] || 0;
    if (holdCount <= firedCount) {
      if (holdCount === 0) {
        alert("⚠️ No held courses in this ticket. Tap 'Hold' between items to pace kitchen preparation.");
      } else {
        alert(`⚠️ All held courses (${holdCount}) have already been fired.`);
      }
      return;
    }

    const nextFire = firedCount + 1;
    fireInProgress.current = true;
    setFiringTableKey(fireKey);

    const tableLabel = tableOrder ? `Table ${tableOrder.tableCode}` : activeTableContext
      ? (String(activeTableContext.tableCode).toUpperCase().startsWith('T')
          ? `Table ${activeTableContext.tableCode.replace(/^T/i, '')}`
          : `Table ${activeTableContext.tableCode}`)
      : (customerName || 'Table');
    const waiterName = tableOrder?.waiterName || activeCashier?.name || user?.name || 'Staff';

    // Separate Fire Ticket print payload
    // Ex: Table 7 \n Fire
    const fireChitPayload = {
      isKitchenTicket: true,
      isKitchenFire: true,
      isSeparateFireTicket: true,
      concept_name: workspaceState.activeConcept?.name || 'NÉO',
      title: "FIRE",
      table: tableLabel,
      table_code: tableOrder?.tableCode || activeTableContext?.tableCode,
      table_label: tableLabel,
      service_type: 'dine_in',
      text: "FIRE",
      content: `${tableLabel}\nFire`,
      fireRound: nextFire,
      totalHolds: holdCount,
      server: waiterName,
      timestamp: new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
      items: [
        {
          name: "FIRE",
          qty: 1,
          note: `Course ${nextFire + 1}`
        }
      ]
    };

    let printConfirmed = false;
    let kdsConfirmed = false;
    try {
      try {
        await handlePrint(fireChitPayload, false);
        printConfirmed = true;
      } catch (err) {
        console.warn('Fire print was not confirmed:', err);
      }

      const targetOrderId = tableOrder?.orderId || activeTableContext?.orderId || editingOrderId;
      if (HAS_COMMERCE_API && targetOrderId) {
        try {
          const result = await fireOrderRound({
            orderId: Number(targetOrderId),
            locationKey: commerceBranchLink?.location_key || 'badaro',
            items: [],
            serviceType: 'dine_in',
            tableLabel,
            waiterReference: waiterName,
            firedBy: waiterName
          });
          kdsConfirmed = result.success === true;
        } catch (err) {
          console.warn('KDS Fire error:', err);
        }
      }

      if (!printConfirmed && !kdsConfirmed) {
        alert('Fire was not confirmed by the printer or kitchen display. Check the kitchen before retrying.');
        return;
      }

      updateTableFireCount(fireKey, nextFire);
      const remaining = holdCount - nextFire;
      alert('🔥 ' + tableLabel + ': Course ' + nextFire + ' fired to ' + (printConfirmed ? 'printer and kitchen display' : 'kitchen display') + '. ' + remaining + ' held course(s) remaining.');
    } finally {
      fireInProgress.current = false;
      setFiringTableKey(null);
    }
  };

  const getOrderedModifierGroups = (customizations: any[] = []): [string, any[]][] => {
    const grouped: Record<string, any[]> = {};
    for (const c of customizations) {
      const rawG = (c.option_group_name || '').trim();
      const lower = rawG.toLowerCase();
      const tLower = (c.customization_type || '').toLowerCase();
      let group = rawG;
      if (lower === 'remove' || lower === 'removal' || lower === 'removals' || lower.startsWith('remove ingredient') || tLower === 'remove' || tLower === 'removal') {
        group = 'Remove Ingredients';
      } else if (!rawG || lower === 'general' || lower === 'add on' || lower === 'add-on' || lower === 'addon' || lower === 'add-ons' || lower === 'addons' || lower === 'add ons' || lower === 'add_on' || lower === 'add_ons' || tLower === 'addon') {
        if (!rawG || lower === 'general' || lower === 'add on' || lower === 'add-on' || lower === 'addon' || lower === 'add-ons' || lower === 'addons' || lower === 'add ons' || lower === 'add_on' || lower === 'add_ons') {
          group = 'Add On';
        }
      }
      if (!group) group = 'Custom Options';
      if (!grouped[group]) grouped[group] = [];
      grouped[group].push(c);
    }

    const getExplicitScreenOrder = (opts: any[]): number | null => {
      for (const o of opts) {
        const ca = String(o?.created_at || '');
        const m = ca.match(/^2020-01-01T00:(\d{2}):/);
        if (m) {
          const ord = parseInt(m[1], 10);
          if (ord > 0) return ord;
        }
      }
      return null;
    };

    const groupPriority = (groupName: string, opts: any[]): number => {
      const explicitOrd = getExplicitScreenOrder(opts);
      if (explicitOrd !== null) return explicitOrd;
      const lower = groupName.trim().toLowerCase();
      if (lower === 'milk') return 110;
      if (lower === 'coffee' || lower === 'coffee type' || lower === 'your coffee') return 120;
      if (lower === 'syrups' || lower === 'syrup') return 130;
      const isRemove = opts.every((o: any) => o.customization_type === 'removal' || o.customization_type === 'remove') || lower.startsWith('remove');
      if (isRemove) return 190;
      const isReq = opts.some((o: any) => o.is_required);
      const isMulti = opts.some((o: any) => o.is_multi_select);
      if (isReq && !isMulti) return 140;
      if (isReq && isMulti) return 150;
      if (!isMulti) return 160;
      return 170;
    };

    return Object.entries(grouped).sort(([aName, aOpts], [bName, bOpts]) => {
      const pa = groupPriority(aName, aOpts);
      const pb = groupPriority(bName, bOpts);
      if (pa !== pb) return pa - pb;
      return aName.localeCompare(bName);
    });
  };

  const findMatchingProduct = (optName: string, allProducts: any[] = []): any | null => {
    if (!optName || !allProducts || allProducts.length === 0) return null;
    const raw = String(optName).trim();
    const norm = raw.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').trim();
    if (!norm) return null;

    let p = allProducts.find(p => p.name && p.name.toLowerCase().trim() === norm);
    if (p) return p;
    p = allProducts.find(p => p.name && (norm.startsWith(p.name.toLowerCase().trim()) || p.name.toLowerCase().trim().startsWith(norm)));
    if (p) return p;
    p = allProducts.find(p => p.name && (norm.includes(p.name.toLowerCase().trim()) || p.name.toLowerCase().trim().includes(norm)));
    return p || null;
  };

  const buildDynamicModifierGroups = (
    baseCustomizations: any[] = [],
    currentSelected: any[] = [],
    allProducts: any[] = [],
    isBundle: boolean = false
  ): [string, any[]][] => {
    const baseGroups = getOrderedModifierGroups(baseCustomizations);
    const result: [string, any[]][] = [];

    for (const [groupName, opts] of baseGroups) {
      result.push([groupName, opts]);

      // Check if any selected option in this group has its own product customizations
      const selectedInGroup = opts.filter(opt =>
        currentSelected.some(c => c.id === opt.id || c.original_id === opt.id)
      );

      for (const selOpt of selectedInGroup) {
        const optName = selOpt.name || selOpt.ingredient;
        const matchedProd = findMatchingProduct(optName, allProducts);

        if (matchedProd && matchedProd.customizations && matchedProd.customizations.length > 0) {
          const subGroups = getOrderedModifierGroups(matchedProd.customizations);

          for (const [subGroupName, subOpts] of subGroups) {
            const dynamicGroupName = `${optName} — ${subGroupName}`;

            const mappedSubOpts = subOpts.map(subO => ({
              ...subO,
              id: `sub_${selOpt.id}_${subO.id}`,
              original_id: subO.id,
              parent_option_id: selOpt.id,
              parent_option_name: optName,
              option_group_name: dynamicGroupName,
              price: subO.price || 0,
            }));

            result.push([dynamicGroupName, mappedSubOpts]);
          }
        }
      }
    }

    return result;
  };

  const handleOpenCustomization = (product, itemIndex = null, bypassStaffMealGate = false) => {
    const staffUser = activeCashier || user;
    if (itemIndex === null && !hasPosPermission(staffUser, 'add_items') && !hasPosPermission(staffUser, 'create_order')) {
      alert(`⚠️ Your assigned role (${staffUser?.role || 'Staff'}) does not have permission to add items.`);
      return;
    }

    if (itemIndex === null && isStaffMealProduct(product, categories, activePosScreen?.name) && !selectedStaffMealEmployee && !bypassStaffMealGate) {
      setPendingStaffMealProduct(product);
      setIsStaffMealModalOpen(true);
      return;
    }

    if (isReadOnlyOtherWaiterTable) {
      alert(`🔒 Read-only: Table ${activeTableContext?.tableCode} belongs to ${activeTableContext?.waiterName}. You can view the basket and print the bill, but cannot edit items.`);
      return;
    }

    const tableAssignedWaiter = activeTableContext?.waiterName;
    const currentStaffName = staffUser?.name;
    const isOtherWaitersTable = Boolean(tableAssignedWaiter && currentStaffName && tableAssignedWaiter.toLowerCase() !== currentStaffName.toLowerCase());
    if (itemIndex === null && isOtherWaitersTable && !isManager && !hasPosPermission(staffUser, 'add_items_to_other_tables')) {
      alert(`⚠️ You do not have permission to add items to another server's table (Table ${activeTableContext?.tableCode} assigned to ${tableAssignedWaiter}).`);
      return;
    }

    if (isProduct86d(product.id)) {
      alert(`⚠️ "${product.name}" is currently 86'd (unavailable) by the kitchen.`);
      return;
    }
    setCurrentProduct(product);
    setEditingItemIndex(itemIndex);
    setCustomizationError("");
    setCustomizationStep(0);

    if (itemIndex !== null) {
      const existing = ticketItems[itemIndex];
      setSelectedCustomizations(existing.selectedCustomizations || []);
      setItemNote(existing.note || "");
      setCustomizationQty(existing.qty || 1);
    } else {
      const isBundle = Boolean(
        product.category_id === 30 ||
        (product.category_name && product.category_name.toLowerCase().includes('bundle')) ||
        (product.name && product.name.toLowerCase().includes('bundle'))
      );

      // Pre-select options that are marked as default for this product
      const baseDefaultOpts = (product.customizations || [])
        .filter((c: any) => Boolean(c.is_default))
        .map((c: any) => ({ ...c, quantity: 1 }));

      const allDefaults = [...baseDefaultOpts];
      baseDefaultOpts.forEach((bOpt: any) => {
        const optName = bOpt.name || bOpt.ingredient;
        const matchedProd = findMatchingProduct(optName, products);
        if (matchedProd && matchedProd.customizations && matchedProd.customizations.length > 0) {
          const subGroups = getOrderedModifierGroups(matchedProd.customizations);
          for (const [subGroupName, subOpts] of subGroups) {
            const dynamicGroupName = `${optName} — ${subGroupName}`;
            const defs = subOpts.filter((so: any) => Boolean(so.is_default));
            defs.forEach((subO: any) => {
              allDefaults.push({
                ...subO,
                id: `sub_${bOpt.id}_${subO.id}`,
                original_id: subO.id,
                parent_option_id: bOpt.id,
                parent_option_name: optName,
                option_group_name: dynamicGroupName,
                price: subO.price || 0,
                quantity: 1,
              });
            });
          }
        }
      });

      setSelectedCustomizations(allDefaults);
      setItemNote("");
      setCustomizationQty(1);
    }
    setActiveTabModal("customization");
  };

  const handleToggleOption = (custOption: any, isMultiSelect: boolean, totalSteps: number = 1) => {
    setCustomizationError("");
    if (isCustomization86d(custOption)) {
      setCustomizationError(`⚠️ "${custOption.name || custOption.ingredient || 'This option'}" is currently unavailable.`);
      return;
    }
    const groupName = custOption.option_group_name;
    if (isMultiSelect) {
      // Checkbox-style: toggle individual option within group
      const exists = selectedCustomizations.some((c: any) => c.id === custOption.id || c.original_id === custOption.id);
      if (exists) {
        setSelectedCustomizations(selectedCustomizations.filter((c: any) => c.id !== custOption.id && c.original_id !== custOption.id && c.parent_option_id !== custOption.id));
      } else {
        setSelectedCustomizations([...selectedCustomizations, { ...custOption, quantity: 1 }]);
      }
    } else {
      // Radio-style: clear ALL other selections in this group and their sub-options, then pick this one
      const alreadySelected = selectedCustomizations.some((c: any) => c.id === custOption.id || c.original_id === custOption.id);
      const previousInGroup = selectedCustomizations.find((c: any) => c.option_group_name === groupName);
      const prevId = previousInGroup?.id;
      
      const filtered = selectedCustomizations.filter((c: any) =>
        c.option_group_name !== groupName && (!prevId || c.parent_option_id !== prevId)
      );

      if (alreadySelected) {
        if (custOption.is_required || custOption.is_default) {
          // Keep required/default single-choice selected and advance to next step
          if (customizationStep < totalSteps - 1) {
            setTimeout(() => {
              setCustomizationStep((prev) => Math.min(prev + 1, totalSteps - 1));
            }, 120);
          }
        } else {
          setSelectedCustomizations(filtered.filter((c: any) => c.parent_option_id !== custOption.id));
        }
      } else {
        const isBundle = currentProduct ? Boolean(
          currentProduct.category_id === 30 ||
          (currentProduct.category_name && currentProduct.category_name.toLowerCase().includes('bundle')) ||
          (currentProduct.name && currentProduct.name.toLowerCase().includes('bundle'))
        ) : false;

        // Auto-select defaults for any sub-modifiers this option provides
        const subDefaults: any[] = [];
        const optName = custOption.name || custOption.ingredient;
        const matchedProd = findMatchingProduct(optName, products);
        if (matchedProd && matchedProd.customizations && matchedProd.customizations.length > 0) {
          const subGroups = getOrderedModifierGroups(matchedProd.customizations);
          for (const [subGroupName, subOpts] of subGroups) {
            const dynamicGroupName = `${optName} — ${subGroupName}`;
            const defs = subOpts.filter((so: any) => Boolean(so.is_default));
            defs.forEach((subO: any) => {
              subDefaults.push({
                ...subO,
                id: `sub_${custOption.id}_${subO.id}`,
                original_id: subO.id,
                parent_option_id: custOption.id,
                parent_option_name: optName,
                option_group_name: dynamicGroupName,
                price: subO.price || 0,
                quantity: 1,
              });
            });
          }
        }

        setSelectedCustomizations([...filtered, { ...custOption, quantity: 1 }, ...subDefaults]);
        // Automatically advance to the next modifier screen when picking a single-choice option
        if (customizationStep < totalSteps - 1) {
          setTimeout(() => {
            setCustomizationStep((prev) => Math.min(prev + 1, totalSteps - 1));
          }, 160);
        }
      }
    }
  };

  const handleUpdateOptionQty = (custOption: any, delta: number) => {
    setCustomizationError("");
    const existing = selectedCustomizations.find((c: any) => c.id === custOption.id);
    if (!existing) {
      if (delta > 0) {
        setSelectedCustomizations([...selectedCustomizations, { ...custOption, quantity: 1 }]);
      }
      return;
    }
    const currentQty = Number(existing.quantity || 1);
    const newQty = currentQty + delta;
    if (newQty <= 0) {
      setSelectedCustomizations(selectedCustomizations.filter((c: any) => c.id !== custOption.id));
    } else {
      setSelectedCustomizations(
        selectedCustomizations.map((c: any) =>
          c.id === custOption.id ? { ...c, quantity: newQty } : c
        )
      );
    }
  };

  const handleSaveCustomizationToCart = () => {
    if (!currentProduct) return;

    if (currentProduct.customizations?.length > 0) {
      const orderedGroups = getOrderedModifierGroups(currentProduct.customizations);

      for (let idx = 0; idx < orderedGroups.length; idx++) {
        const [groupName, opts] = orderedGroups[idx];
        // is_required is set per-item on the group; any item in group having it = group is required
        const isReq = (opts as any[]).some((o: any) => o.is_required);
        if (isReq) {
          const hasSelected = selectedCustomizations.some((c: any) => (opts as any[]).some((o: any) => o.id === c.id));
          if (!hasSelected) {
            setCustomizationStep(idx);
            setCustomizationError(`⚠️ "${groupName}" (Screen ${idx + 1} of ${orderedGroups.length}) is REQUIRED — please make a selection.`);
            return;
          }
        }
      }
    }

    const isBundle = Boolean(
      currentProduct.category_id === 30 ||
      (currentProduct.category_name && currentProduct.category_name.toLowerCase().includes('bundle')) ||
      (currentProduct.category && currentProduct.category.toLowerCase().includes('bundle')) ||
      (currentProduct.name && currentProduct.name.toLowerCase().includes('bundle')) ||
      (currentProduct.name && /parisien|formula|formule/i.test(currentProduct.name))
    );

    let extraCost = 0;
    selectedCustomizations.forEach((c) => {
      const q = Number(c.quantity || 1);
      if (c.price) extraCost += c.price * q;
    });

    const unitPrice = (currentProduct.unit_price_usd || 0) + extraCost;

    const existing = editingItemIndex !== null ? ticketItems[editingItemIndex] : null;
    const persistentLineId = existing?.line_item_id || (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : 'line-' + Date.now() + '-' + Math.random().toString(36).substring(2, 8));

    const newItem = {
      line_item_id: persistentLineId,
      product_id: currentProduct.id,
      name: currentProduct.name,
      base_price: currentProduct.unit_price_usd,
      unit_price: unitPrice,
      qty: customizationQty,
      selectedCustomizations,
      note: itemNote.trim(),
      is_bundle: isBundle,
      isBundle: isBundle,
      category_id: currentProduct.category_id,
      category_name: currentProduct.category_name || currentProduct.category || '',
      is_staff_meal: isStaffMealProduct(currentProduct, categories, activePosScreen?.name),
      isOrdered: existing ? Boolean(existing.isOrdered) : false,
      item_added_by: existing?.item_added_by || activeCashier?.name || user?.name || "Cashier",
      item_added_by_id: existing?.item_added_by_id || activeCashier?.id || user?.id || null
    };

    if (editingItemIndex !== null) {
      const updated = [...ticketItems];
      updated[editingItemIndex] = newItem;
      setTicketItems(updated);
    } else {
      setTicketItems([...ticketItems, newItem]);
      if (newItem.is_staff_meal && !selectedStaffMealEmployee) {
        setIsStaffMealModalOpen(true);
      }
    }

    setActiveTabModal(null);
    setCurrentProduct(null);
    setCustomizationError("");
  };

  const handleUpdateQty = (index: number, delta: number) => {
    const item = ticketItems[index];
    if (!item) return;

    const targetOrderId = editingOrderId || activeTableContext?.orderId;
    const originalQty = Number(item.originalQty !== undefined ? item.originalQty : (item.isOrdered && targetOrderId ? item.qty : 0));

    if (delta < 0) {
      const newQty = item.qty + delta;

      // Only prompt for manager void if the user tries to reduce below the already-placed original quantity!
      if (originalQty > 0 && newQty < originalQty) {
        handlePromptVoid(index, 1);
        return;
      }

      // Decrement unplaced/draft quantity freely
      const updated = [...ticketItems];
      if (newQty <= 0) {
        updated.splice(index, 1);
      } else {
        updated[index] = { ...item, qty: newQty };
      }
      setTicketItems(updated);
      return;
    }

    // delta > 0: increment qty
    const updated = [...ticketItems];
    updated[index] = { ...item, qty: item.qty + delta };
    setTicketItems(updated);
  };

  const handleRemoveTicketItem = (index: number) => {
    const updated = [...ticketItems];
    updated.splice(index, 1);
    setTicketItems(updated);
  };

  const handlePromptVoid = (index: number, qtyToVoid?: number) => {
    const itemToVoid = ticketItems[index];
    if (!itemToVoid) return;

    // Hold separators can be removed freely without manager void
    if (itemToVoid.isHoldSeparator || itemToVoid.name === 'HOLD') {
      handleRemoveTicketItem(index);
      return;
    }

    const targetOrderId = editingOrderId || activeTableContext?.orderId;
    const origQty = Number(itemToVoid.originalQty !== undefined ? itemToVoid.originalQty : (itemToVoid.isOrdered && targetOrderId ? itemToVoid.qty : 0));

    // If caller didn't specify a specific void qty (e.g. trash icon was clicked):
    if (qtyToVoid === undefined) {
      if (itemToVoid.qty > origQty) {
        // Discard unplaced draft quantity freely back to original placed qty
        if (origQty > 0) {
          const updated = [...ticketItems];
          updated[index] = { ...itemToVoid, qty: origQty };
          setTicketItems(updated);
        } else {
          handleRemoveTicketItem(index);
        }
        return;
      }
    }

    // Authorized void should ONLY appear once items are ordered, not when just added to the basket!
    const isOrderedItem = Boolean(itemToVoid.isOrdered && targetOrderId && origQty > 0);

    if (isOrderedItem) {
      const actualQtyToVoid = Math.min(origQty, qtyToVoid && qtyToVoid > 0 ? qtyToVoid : origQty);
      const staffUser = activeCashier || user;
      const canVoidDirect = isManager || hasPosPermission(staffUser, 'void_sent_items');

      const triggerItemVoid = () => {
        setVoidModalState({
          isOpen: true,
          orderId: targetOrderId,
          tableNumber: activeTableContext?.tableCode || null,
          items: [{
            name: itemToVoid?.name || 'Item',
            qty: actualQtyToVoid,
            price: itemToVoid?.unit_price || 0,
            product_id: itemToVoid?.product_id
          }],
          voidType: 'item_void',
          targetItemIndex: index,
          qtyToVoid: actualQtyToVoid,
          onSuccess: () => {
            // Callback after void completes
          }
        });
      };

      if (canVoidDirect) {
        triggerItemVoid();
      } else {
        setSupervisorAuthRequest({
          actionKey: 'void_sent_items',
          actionTitle: `Void Item: ${itemToVoid?.name || 'Item'} (x${actualQtyToVoid})`,
          tableNumber: activeTableContext?.tableCode || null,
          orderId: targetOrderId,
          previousValue: itemToVoid?.qty,
          newValue: (itemToVoid?.qty || 1) - actualQtyToVoid,
          requireReason: true,
          defaultReason: 'Sent item void request',
          onAuthorized: async () => {
            triggerItemVoid();
          }
        });
      }
    } else {
      // Local draft cart item removal
      if (qtyToVoid && qtyToVoid < itemToVoid.qty) {
        const updated = [...ticketItems];
        updated[index] = { ...itemToVoid, qty: itemToVoid.qty - qtyToVoid };
        setTicketItems(updated);
      } else {
        handleRemoveTicketItem(index);
      }
    }
  };

  const handleConfirmVoidItem = () => {
    if (voidingItemIndex === null) return;
    const updated = [...ticketItems];
    updated.splice(voidingItemIndex, 1);
    setTicketItems(updated);
    setVoidingItemIndex(null);
    setVoidReason("");
    setActiveTabModal(null);
  };

  const tableEditorRequest = useRef(0);
  const handleCancelEdit = () => {
    tableEditorRequest.current += 1;
    const wasTable = Boolean(activeTableContext);
    releaseCurrentOrderLock();
    resetClientOrderToken();
    setActiveTableContext(null);
    setQuickTableInput("");
    setTicketItems([]);
    setEditingOrderId(null);
    setEditingOrderVersion(null);
    setCustomerName("");
    setCustomerPhone("");
    setDeliveryAddress("");
    resetCustomerCompanyBilling();
    setSelectedCustomerId(null);
    setSelectedCustomerAddressId(null);
    setSelectedChannel(null);
    setOrderType("pickup");
    setDiscountType("none");
    setSelectedDiscountRule(null);
    setDiscountValInput(10);
    setDiscountIsPercent(true);
    setDeliveryFee(0);
    resetScheduledOrderState();
    setValidationError("");
    setDetectedWaLocation(null);
    setCustomerSearchResults([]);
    setShowCustomerDropdown(false);
    setEditingItemIndex(null);
    setSelectedCustomizations([]);
    setItemNote("");
    resetScheduledOrderState();
    handleResetToMainMenu();
    setIsFeaturesModalOpen(false);
    if (wasTable) { setPosActiveView('tables'); refreshFloorTables().catch(() => {}); }
  };

  const handleVoidTable = () => {
    const targetOrderId = editingOrderId || activeTableContext?.orderId;
    if (!activeTableContext || !targetOrderId || isSubmitting) return;
    setIsFeaturesModalOpen(false);

    const staffUser = activeCashier || user;
    const canVoid = isManager || hasPosPermission(staffUser, 'cancel_entire_order') || hasPosPermission(staffUser, 'void_sent_items');

    const triggerTableVoid = () => {
      setVoidModalState({
        isOpen: true, orderId: targetOrderId, tableNumber: activeTableContext.tableCode,
        items: ticketItems.filter(i => i.isOrdered && !i.isHoldSeparator).map(it => ({
          name: it.name, qty: it.qty, price: it.unit_price, product_id: it.product_id
        })),
        voidType: 'order_cancellation',
        onSuccess: () => { updateTableFireCount(currentTableKey, 0); handleCancelEdit(); }
      });
    };

    if (canVoid) {
      triggerTableVoid();
    } else {
      setSupervisorAuthRequest({
        actionKey: 'cancel_entire_order',
        actionTitle: `Void Order for Table ${activeTableContext.tableCode}`,
        tableNumber: activeTableContext.tableCode,
        orderId: targetOrderId,
        requireReason: true,
        defaultReason: 'Void table order',
        onAuthorized: async () => {
          triggerTableVoid();
        }
      });
    }
  };

  const handleResetCart = () => {
    const targetOrderId = editingOrderId || activeTableContext?.orderId;
    const hasOrderedItems = ticketItems.some(i => i.isOrdered);

    // If there are uncommitted draft additions (new items or incremented quantities), discard ONLY draft changes!
    const hasDraftChanges = ticketItems.some(i => (!i.isOrdered && !i.isHoldSeparator) || (Number(i.originalQty || 0) > 0 && i.qty > Number(i.originalQty)));
    if (hasDraftChanges && targetOrderId) {
      const reverted = ticketItems
        .filter(i => (i.isOrdered && Number(i.originalQty || 0) > 0) || i.isHoldSeparator)
        .map(i => ({
          ...i,
          qty: Number(i.originalQty || 0) > 0 ? Number(i.originalQty) : i.qty
        }));
      setTicketItems(reverted);
      return;
    }

    if (hasOrderedItems && targetOrderId) {
      // If only placed items remain at their original quantities, wiping cart requires manager void authorization

      // If only ordered items remain, wiping cart requires manager void authorization
      const staffUser = activeCashier || user;
      const canVoid = isManager || hasPosPermission(staffUser, 'cancel_entire_order') || hasPosPermission(staffUser, 'void_sent_items');

      const triggerCartWipe = () => {
        setVoidModalState({
          isOpen: true,
          orderId: targetOrderId,
          tableNumber: activeTableContext?.tableCode || null,
          items: ticketItems.filter(i => !i.isHoldSeparator).map(it => ({
            name: it.name,
            qty: it.qty,
            price: it.unit_price,
            product_id: it.product_id
          })),
          voidType: 'order_cancellation',
          onSuccess: () => {
            updateTableFireCount(currentTableKey, 0);
            releaseCurrentOrderLock();
            resetClientOrderToken();
            setActiveTableContext(null);
            setQuickTableInput("");
            setTicketItems([]);
            setEditingOrderId(null);
            setEditingOrderVersion(null);
            resetScheduledOrderState();
          }
        });
      };

      if (canVoid) {
        triggerCartWipe();
      } else {
        setSupervisorAuthRequest({
          actionKey: 'cancel_entire_order',
          actionTitle: `Cancel Order #${targetOrderId}`,
          tableNumber: activeTableContext?.tableCode || null,
          orderId: targetOrderId,
          requireReason: true,
          defaultReason: 'Cart wipe / cancellation',
          onAuthorized: async () => {
            triggerCartWipe();
          }
        });
      }
      return;
    }

    if (activeTableContext && ticketItems.length === 0) {
      if (activeTableContext.sessionId && !activeTableContext.orderId) {
        closeTableSession(activeTableContext.sessionId).catch(() => {});
      }
      if (activeTableContext.tableId && activeTableContext.isNewlyCreated) {
        deleteTable(activeTableContext.tableId).catch(() => {});
      }
    }
    updateTableFireCount(currentTableKey, 0);
    releaseCurrentOrderLock();
    resetClientOrderToken();
    setActiveTableContext(null);
    setQuickTableInput("");
    setTicketItems([]);
    setEditingOrderId(null);
    setEditingOrderVersion(null);
    setCustomerName("");
    setCustomerPhone("");
    setDeliveryAddress("");
    resetCustomerCompanyBilling();
    setSelectedCustomerId(null);
    setSelectedCustomerAddressId(null);
    setSelectedChannel(null);
    setOrderType("pickup");
    setDiscountType("none");
    setSelectedDiscountRule(null);
    setDiscountValInput(10);
    setDiscountIsPercent(true);
    setDeliveryFee(0);
    resetScheduledOrderState();
    setValidationError("");
    setDetectedWaLocation(null);
    setCustomerSearchResults([]);
    setShowCustomerDropdown(false);
    setEditingItemIndex(null);
    setSelectedCustomizations([]);
    setItemNote("");
    resetScheduledOrderState();
    handleResetToMainMenu();
  };

  const subtotal = ticketItems.reduce((sum, item) => sum + item.unit_price * item.qty, 0);

  const calculatedDiscount = (() => {
    if (selectedDiscountRule) {
      return calculateDiscountAmount(selectedDiscountRule, subtotal);
    }
    if (discountType === "5%") return subtotal * 0.05;
    if (discountType === "10%") return subtotal * 0.10;
    if (discountType === "15%" || discountType === "wa15") return subtotal * 0.15;
    if (discountType === "20%") return subtotal * 0.20;
    if (discountType === "management" || discountType === "100%") return subtotal;
    if (discountType === "toters") return subtotal * (totersDiscountPercent / 100);
    if (discountType === "noknok") return subtotal * (noknokDiscountPercent / 100);
    if (discountType === "custom") {
      const val = typeof discountValInput === 'number' ? discountValInput : (parseFloat(discountValInput) || 0);
      if (discountIsPercent) return subtotal * (val / 100);
      return Math.min(subtotal, val);
    }
    return 0;
  })();

  const discountAmount = Math.round(calculatedDiscount * 100) / 100;

  // VAT calculation: applied to taxable net sales when VAT Subscribed (Yes/No) is Yes
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const vatAmount = isVatSubscribed ? Number((taxableBase * (vatRate / 100)).toFixed(2)) : 0;
  const total = Math.round(
    Math.max(
      0,
      subtotal + (orderType === "delivery" ? (Number(deliveryFee) || 0) : 0) - discountAmount + vatAmount
    ) * 100
  ) / 100;

  const discountLabel = (() => {
    if (selectedDiscountRule) {
      return `${selectedDiscountRule.name} (${selectedDiscountRule.type === 'percent' ? `${selectedDiscountRule.value}%` : `$${selectedDiscountRule.value}`})`;
    }
    if (discountType === "5%") return "5%";
    if (discountType === "10%") return "10%";
    if (discountType === "15%") return "15%";
    if (discountType === "20%") return "20%";
    if (discountType === "management" || discountType === "100%") return "Management (100%)";
    if (discountType === "wa15") return "WhatsApp 15%";
    if (discountType === "toters") return `Toters (${totersDiscountPercent}%)`;
    if (discountType === "noknok") return `NokNok (${noknokDiscountPercent}%)`;
    if (discountType === "custom") return discountIsPercent ? `${discountValInput}%` : `$${discountValInput}`;
    return "Discount";
  })();

  // Manual discount handlers with strict role/override permission check and supervisor authorization
  const handleOpenDiscountPresetsModal = () => {
    const staffUser = activeCashier || user;
    if (hasPosPermission(staffUser, 'apply_discount')) {
      setIsDiscountPresetsModalOpen(true);
    } else {
      setSupervisorAuthRequest({
        actionKey: 'apply_discount',
        actionTitle: 'Authorize Manual Discount',
        tableNumber: activeTableContext?.tableCode || null,
        orderId: editingOrderId || activeTableContext?.orderId || null,
        requireReason: true,
        defaultReason: 'Manual discount authorization',
        onAuthorized: async () => {
          setIsDiscountPresetsModalOpen(true);
        }
      });
    }
  };

  const handleRemoveDiscount = () => {
    const staffUser = activeCashier || user;
    if (hasPosPermission(staffUser, 'apply_discount')) {
      setDiscountType("none");
      setDiscountValInput(10);
      setSelectedDiscountRule(null);
    } else {
      setSupervisorAuthRequest({
        actionKey: 'apply_discount',
        actionTitle: 'Authorize Remove Discount',
        tableNumber: activeTableContext?.tableCode || null,
        orderId: editingOrderId || activeTableContext?.orderId || null,
        requireReason: true,
        defaultReason: 'Remove discount authorization',
        onAuthorized: async () => {
          setDiscountType("none");
          setDiscountValInput(10);
          setSelectedDiscountRule(null);
        }
      });
    }
  };

  const applyManualDiscount = (type: string, val?: any, isPct: boolean = true) => {
    const staffUser = activeCashier || user;
    const doApply = () => {
      setSelectedDiscountRule(null);
      setDiscountType(type);
      if (val !== undefined) setDiscountValInput(val);
      setDiscountIsPercent(isPct);
      setIsDiscountPresetsModalOpen(false);
    };

    if (type === 'none' || hasPosPermission(staffUser, 'apply_discount')) {
      doApply();
    } else {
      setSupervisorAuthRequest({
        actionKey: 'apply_discount',
        actionTitle: `Authorize ${type === 'management' ? 'Management 100%' : type} Discount`,
        tableNumber: activeTableContext?.tableCode || null,
        orderId: editingOrderId || activeTableContext?.orderId || null,
        previousValue: discountType,
        newValue: { type, val, isPct },
        requireReason: true,
        defaultReason: `${type === 'management' ? 'Management 100%' : type} discount authorization`,
        onAuthorized: async () => {
          doApply();
        }
      });
    }
  };

  const handlePrintPreCheckDoc = async (table: PosTable) => {
    const staffUser = activeCashier || user;
    if (!hasPosPermission(staffUser, 'print_bill') && !hasPosPermission(staffUser, 'view_bill')) {
      alert(`⚠️ Your assigned role (${staffUser?.role || 'Staff'}) does not have permission to print customer bills.`);
      return;
    }
    if (!isShiftOpen) {
      alert("⚠️ Cannot print bill: Shift is closed. Please open your shift first.");
      setIsOpenShiftModalOpen(true);
      return;
    }
    if (!table.commerce_order_id && !table.current_session_id && !table.table_code) return;
    try {
      const ord = await fetchOrderWithItems(table.commerce_order_id, table.table_code, currentRestaurantId);
      const activeConceptObj = workspaceState.activeConcept;
      const isDefaultNeo =
        !activeConceptObj ||
        activeConceptObj.id === '00000000-0000-0000-0000-000000000001' ||
        String(activeConceptObj.code || '').toUpperCase() === 'NEO';
      const resolvedConceptLogo =
        (activeConceptObj?.id ? localStorage.getItem(`flow_pos_concept_logo_${activeConceptObj.id}`) : null) ||
        (activeConceptObj?.code ? localStorage.getItem(`flow_pos_concept_logo_${String(activeConceptObj.code).toUpperCase()}`) : null) ||
        (isDefaultNeo ? localStorage.getItem('flow_pos_logo_url') : null) ||
        '';

      const parsedItems = ord?.items ? ord.items.map((it: any) => {
        let allCusts: any = [];
        try {
          if (Array.isArray(it.customizations_json)) {
            allCusts = it.customizations_json;
          } else if (typeof it.customizations_json === 'string' && it.customizations_json.trim()) {
            allCusts = JSON.parse(it.customizations_json);
          } else if (Array.isArray(it.customizations)) {
            allCusts = it.customizations;
          }
        } catch {
          allCusts = Array.isArray(it.customizations) ? it.customizations : [];
        }
        // On customer guest check / bill, strictly omit zero-value modifiers (choices, removals, free add-ons)
        const billCusts = (Array.isArray(allCusts) ? allCusts : []).filter((c: any) =>
          typeof c === 'object' && c !== null && Number(c.price || c.unit_price || 0) > 0
        );
        return {
          name: it.product_name || it.name,
          qty: Number(it.quantity || it.qty || 1),
          unit_price: parseFloat(it.unit_price || 0),
          price: parseFloat(it.unit_price || 0),
          total_price: parseFloat(it.total_price || (Number(it.unit_price || 0) * Number(it.quantity || it.qty || 1)) || 0),
          selectedCustomizations: billCusts,
          customizations: billCusts,
          note: it.comment || it.note || ""
        };
      }) : ticketItems.map((it: any) => {
        const allCusts = it.selectedCustomizations || [];
        const billCusts = (Array.isArray(allCusts) ? allCusts : []).filter((c: any) =>
          typeof c === 'object' && c !== null && Number(c.price || c.unit_price || 0) > 0
        );
        return {
          name: it.name,
          qty: it.qty,
          unit_price: parseFloat(it.unit_price || 0),
          price: parseFloat(it.unit_price || 0),
          total_price: parseFloat(it.unit_price || 0) * (it.qty || 1),
          selectedCustomizations: billCusts,
          customizations: billCusts,
          note: it.note || ""
        };
      });

      const computedSubtotal = parsedItems.reduce((sum: number, it: any) => sum + Number(it.total_price || 0), 0);

      const preCheckPayload = {
        isPreCheck: true,
        printRequestId: `precheck_${ord?.id || table.table_code}_${Date.now()}`,
        title: "GUEST CHECK / BILL — NOT PAID",
        id: ord?.id || `Table-${table.table_code}`,
        table_code: table.table_code,
        table_label: table.table_code,
        guest_count: table.guest_count || 1,
        waiter_name: table.assigned_waiter || activeCashier?.name || user?.name || "Staff",
        served_by: table.assigned_waiter || activeCashier?.name || user?.name || "Staff",
        server_name: table.assigned_waiter || activeCashier?.name || user?.name || "Staff",
        concept_id: ord?.concept_id || activeConceptObj?.id,
        concept_code: activeConceptObj?.code,
        concept_name: activeConceptObj?.name,
        restaurant_name: activeConceptObj?.name || localStorage.getItem('flow_pos_restaurant_name') || "Neo Beirut",
        company_legal_name: localStorage.getItem('flow_pos_company_legal_name') || "Neo Beirut S.A.L.",
        mof_number: localStorage.getItem('flow_pos_mof_number') || "382910-601",
        logo_url: resolvedConceptLogo,
        exchange_rate: exchangeRate || 89500,
        footer_message: localStorage.getItem('flow_pos_receipt_footer') || "Thank you for dining with us! Come back soon.",
        order_source: "Dine In",
        order_type: "dine_in",
        billing_type: (ord?.billing_type === 'company' && ord?.company_name) ? 'company' : 'personal',
        company_name: (ord?.billing_type === 'company' && ord?.company_name) ? ord.company_name : undefined,
        company_mof: (ord?.billing_type === 'company' && ord?.company_name) ? (ord.company_mof || undefined) : undefined,
        company_address: (ord?.billing_type === 'company' && ord?.company_name) ? (ord.company_address || undefined) : undefined,
        items: parsedItems,
        subtotal_amount: parseFloat(ord?.subtotal_amount || computedSubtotal || subtotal || 0),
        delivery_fee: parseFloat(ord?.delivery_fee || ord?.deliveryFee || 0),
        discount_amount: parseFloat(ord?.discount_amount || discountAmount || 0),
        is_vat_subscribed: isVatSubscribed,
        vat_rate: isVatSubscribed ? vatRate : 0,
        vat_amount: isVatSubscribed ? (parseFloat(ord?.vat_amount || 0) || vatAmount) : 0,
        total_amount: parseFloat(ord?.total_amount || computedSubtotal || total || 0),
        created_at: ord?.created_at || new Date().toISOString()
      };

      await handlePrint(preCheckPayload);

      const ordStatusLower = String(ord?.status || '').toLowerCase();
      const isAlreadyFinalized = ['completed', 'paid', 'closed', 'delivered', 'cancelled', 'canceled', 'voided'].includes(ordStatusLower);

      if (!isAlreadyFinalized) {
        // Mark bill as already printed so settling/closing does not reprint
        if (ord?.id) billPrintedKeysRef.current.add(`order:${ord.id}`);
        if (table.current_session_id) billPrintedKeysRef.current.add(`session:${table.current_session_id}`);
        if (table.table_code) billPrintedKeysRef.current.add(`table:${table.table_code}`);

        // Transition table session to bill_requested
        if (table.current_session_id) {
          await requestBill(table.current_session_id);
        }

        // Update pos_orders to note bill was printed (never downgrade completed/closed/cancelled orders)
        if (ord?.id) {
          const existingInst = String(ord.special_instructions || '');
          const nextInst = existingInst.includes('[BILL_PRINTED]')
            ? existingInst
            : (existingInst ? `${existingInst} [BILL_PRINTED]` : '[BILL_PRINTED]');
          await supabase
            .from('pos_orders')
            .update({
              status: 'bill_requested',
              special_instructions: nextInst,
              updated_at: new Date().toISOString()
            })
            .eq('id', ord.id)
            .not('status', 'in', '(completed,paid,closed,delivered,cancelled,canceled,voided)');
        }
      }

      setReprintSuccessMsg(`Bill printed for Table ${table.table_code}! Staff notified.`);
      refreshFloorTables().catch(() => {});
      fetchOrdersQueue();
    } catch (err) {
      console.error("Error printing pre-check:", err);
    }
  };

  const handlePrintBillFromPaymentModal = async () => {
    if (!isShiftOpen) {
      alert("⚠️ Cannot print bill: Shift is closed. Please open your shift first.");
      setIsOpenShiftModalOpen(true);
      return;
    }
    try {
      const orderId = activeTableContext?.orderId || editingOrderId;
      const isDineInBill = Boolean(activeTableContext);
      const tableCode = activeTableContext?.tableCode;
      const waiter = activeTableContext?.waiterName || activeCashier?.name || user?.name || "Staff";
      const billDeliveryFee = (!isDineInBill && String(orderType || '').toLowerCase() === 'delivery') ? (Number(deliveryFee) || 0) : 0;

      const preCheckPayload = {
        isPreCheck: true,
        title: "GUEST CHECK / BILL — NOT PAID",
        id: orderId || (tableCode ? `Table-${tableCode}` : `Order-${Date.now()}`),
        table_code: tableCode,
        table_label: tableCode,
        guest_count: activeTableContext?.guestCount || 1,
        waiter_name: waiter,
        order_source: isDineInBill ? "Dine In" : (selectedChannel || "POS"),
        order_type: isDineInBill ? "dine_in" : (orderType || "pickup"),
        customer_name: isDineInBill ? `Table ${tableCode}` : (customerName || ""),
        customer_phone: !isDineInBill ? (customerPhone || "") : "",
        delivery_address: !isDineInBill ? (deliveryAddress || "") : "",
        billing_type: billingType === 'company' && customerCompanyName.trim() ? 'company' : 'personal',
        company_name: billingType === 'company' && customerCompanyName.trim() ? customerCompanyName.trim() : undefined,
        company_mof: billingType === 'company' && customerCompanyName.trim() ? (customerCompanyMof.trim() || undefined) : undefined,
        company_address: billingType === 'company' && customerCompanyName.trim() ? (customerCompanyAddress.trim() || undefined) : undefined,
        items: ticketItems.map((it: any) => {
          const allCusts = it.selectedCustomizations || [];
          // On customer guest check / bill, strictly omit zero-value modifiers (choices, removals, free add-ons)
          const billCusts = (Array.isArray(allCusts) ? allCusts : []).filter((c: any) =>
            typeof c === 'object' && c !== null && Number(c.price || c.unit_price || 0) > 0
          );
          return {
            name: it.name,
            qty: it.qty,
            unit_price: parseFloat(it.unit_price || 0),
            price: parseFloat(it.unit_price || 0),
            total_price: parseFloat(it.unit_price || 0) * (it.qty || 1),
            selectedCustomizations: billCusts,
            customizations: billCusts,
            note: it.note || ""
          };
        }),
        subtotal_amount: subtotal,
        delivery_fee: billDeliveryFee,
        discount_amount: discountAmount,
        is_vat_subscribed: isVatSubscribed,
        vat_rate: isVatSubscribed ? vatRate : 0,
        vat_amount: vatAmount,
        total_amount: total,
        concept_id: workspaceState.activeConcept?.id,
        concept_code: workspaceState.activeConcept?.code,
        concept_name: workspaceState.activeConcept?.name,
        restaurant_name: workspaceState.activeConcept?.name || localStorage.getItem('flow_pos_restaurant_name') || 'Neo Beirut',
        company_legal_name: localStorage.getItem('flow_pos_company_legal_name') || 'Neo Beirut S.A.L.',
        mof_number: localStorage.getItem('flow_pos_mof_number') || '382910-601',
        logo_url: (() => {
          const ac = workspaceState.activeConcept;
          const isNeo = !ac || ac.id === '00000000-0000-0000-0000-000000000001' || String(ac.code || '').toUpperCase() === 'NEO';
          return (
            (ac?.id ? localStorage.getItem(`flow_pos_concept_logo_${ac.id}`) : null) ||
            (ac?.code ? localStorage.getItem(`flow_pos_concept_logo_${String(ac.code).toUpperCase()}`) : null) ||
            (isNeo ? localStorage.getItem('flow_pos_logo_url') : null) ||
            ''
          );
        })(),
        created_at: new Date().toISOString()
      };

      await handlePrint(preCheckPayload);

      // Mark bill as already printed so settling/closing does not reprint
      if (orderId) billPrintedKeysRef.current.add(`order:${orderId}`);
      if (activeTableContext?.sessionId) billPrintedKeysRef.current.add(`session:${activeTableContext.sessionId}`);
      if (tableCode) billPrintedKeysRef.current.add(`table:${tableCode}`);

      // Transition session to bill_requested
      if (activeTableContext?.sessionId) {
        await requestBill(activeTableContext.sessionId);
      }

      // Update pos_orders so Orders Hub & table status show Bill Printed (never downgrade completed/closed/cancelled orders)
      if (orderId) {
        await supabase
          .from('pos_orders')
          .update({
            status: 'bill_requested',
            special_instructions: '[BILL_PRINTED]',
            updated_at: new Date().toISOString()
          })
          .eq('id', orderId)
          .not('status', 'in', '(completed,paid,closed,delivered,cancelled,canceled,voided)');
      }

      setReprintSuccessMsg(`Bill printed for Table ${tableCode}! Order remains open for payment.`);
      refreshFloorTables().catch(() => {});
      fetchOrdersQueue();
    } catch (err) {
      console.error("Error printing bill from payment modal:", err);
    }
  };

  const handleQuickAssignTable = async (inputStr: string) => {
    const raw = inputStr.trim();
    if (!raw) return;

    const flowBranchId = currentBranchId || commerceBranchLink?.flow_branch_id || branchCapabilities?.branchId || '';
    const flowRestId = currentRestaurantId;
    const extBranchId = String(commerceBranchLink?.external_branch_id || "1");

    const cashier = activeCashier?.name || user?.name || "Cashier";

    setIsQuickTableLoading(true);
    try {
      const res = await getOrCreateTableAndSession({
        tableCodeInput: raw,
        branchId: flowBranchId,
        restaurantId: flowRestId,
        externalBranchId: extBranchId,
        operatorName: cashier,
        operatorUserId: activeCashier?.id || user?.id,
        waiterName: cashier
      });

      if (!res.success || !res.table) {
        alert(res.error || "Failed to resolve or create table.");
        return;
      }

      setQuickTableInput("");

      // If existing occupied table has a commerce order or active table order, load it into ticket!
      try {
        const ord = await fetchOrderWithItems(res.orderId, res.table.table_code, currentRestaurantId);
        if (ord) {
          loadOrderToTicket(ord, "POS");
          const resolvedOrderId = ord.id || res.orderId;
          setEditingOrderId(resolvedOrderId);
          setActiveTableContext({
            orderId: resolvedOrderId,
            tableCode: res.table.table_code,
            sessionId: res.sessionId,
            tableId: res.table.id,
            guestCount: ord.guest_count || res.guestCount || 1,
            waiterName: ord.waiter_name || res.waiterName || "Cashier",
            isExistingOccupied: true,
            isNewlyCreated: false
          });
          return;
        }
      } catch (e) {
        console.warn("Could not load existing table order:", e);
      }

      // Fresh table session (newly created or opened before order entered)
      setCustomerName(`Table ${res.table.table_code}`);
      setOrderType("dine_in");
      setSelectedChannel("POS");
      setActiveTableContext({
        orderId: null,
        tableCode: res.table.table_code,
        sessionId: res.sessionId,
        tableId: res.table.id,
        isNewlyCreated: Boolean(res.isNewlyCreated),
        guestCount: res.guestCount,
        waiterName: res.waiterName,
        isExistingOccupied: false,
      });
    } catch (err: any) {
      alert(err.message || "Error assigning table.");
    } finally {
      setIsQuickTableLoading(false);
    }
  };

  const handleTableKeypadSelect = async (tableCode: string) => {
    if (activeTableContext && isCurrentTableOccupied) {
      if (isReadOnlyOtherWaiterTable) {
        alert(`🔒 Table ${activeTableContext.tableCode} belongs to ${activeTableContext.waiterName}. You cannot transfer another waiter's table.`);
        return;
      }
      alert("⚠️ Table is already occupied. You cannot change the table number unless you click Transfer Table.");
      setTransferTargetTableInput("");
      setIsTransferModalOpen(true);
      return;
    }
    // Changing table before order is entered: clean up previous empty table session
    if (activeTableContext?.sessionId && !isCurrentTableOccupied) {
      try {
        await closeTableSession(activeTableContext.sessionId);
      } catch (e) {
        console.warn("Released previous empty table session:", e);
      }
      if (activeTableContext?.tableId && activeTableContext.isNewlyCreated) {
        try {
          await deleteTable(activeTableContext.tableId);
        } catch (e) {}
      }
    }
    await handleQuickAssignTable(tableCode);
    setPosActiveView('sell');
  };

  const handleSaveTableOrderSilently = async () => {
    if (!activeTableContext || ticketItems.length === 0) return;
    const tableLabel = activeTableContext.tableCode;
    let existingOrderId = activeTableContext.orderId || editingOrderId;

    if (!existingOrderId && tableLabel) {
      try {
        const { data: activeForTable } = await supabase
          .from('pos_orders')
          .select('id')
          .in('table_label', [tableLabel, `T${tableLabel.replace(/^T/i, '')}`, `Table ${tableLabel}`])
          .in('status', ['held', 'preparing', 'new', 'confirmed', 'ready', 'open', 'occupied', 'bill_requested'])
          .order('id', { ascending: false })
          .limit(1);
        if (activeForTable && activeForTable.length > 0) {
          existingOrderId = activeForTable[0].id;
          setActiveTableContext(prev => prev ? { ...prev, orderId: existingOrderId } : null);
          setEditingOrderId(existingOrderId);
        }
      } catch (e) {
        console.warn('Could not check existing table order on hold:', e);
      }
    }

    const payload = {
      branch_id: COMMERCE_API_BASE ? commerceBranchLink?.external_branch_id : (currentBranchId || commerceBranchLink?.flow_branch_id),
      restaurant_id: currentRestaurantId,
      concept_id: workspaceState.activeConcept.id,
      client_order_token: clientOrderToken,
      orderType: "dine_in",
      service_type: "dine_in",
      table_label: tableLabel,
      guest_count: activeTableContext.guestCount || 1,
      waiter_reference: activeTableContext.waiterName || user?.name || "Cashier",
      cashierName: activeCashier?.name || user?.name || "Cashier",
      orderSource: selectedChannel || "POS",
      paymentMethod: selectedPaymentMethod || "Cash USD",
      payment_status: "pending",
      customerName: customerName.trim() || `Table ${tableLabel}`,
      customerPhone,
      deliveryAddress,
      status: "held",
      subtotal,
      deliveryFee: 0,
      discountAmount,
      discountLabel: discountAmount > 0 ? discountLabel : null,
      total,
      items: ticketItems.map((item) => ({
        line_item_id: item.line_item_id,
        product_id: item.product_id,
        name: item.name,
        quantity: item.qty,
        unit_price: item.unit_price,
        customizations: item.selectedCustomizations || [],
        comment: item.note,
        is_custom_item: Boolean(item.is_custom_item || String(item.product_id).startsWith('custom_') || String(item.name || '').toUpperCase().startsWith('DIVERS')),
        is_custom_item: Boolean(item.is_custom_item || String(item.product_id).startsWith('custom_') || String(item.name || '').toUpperCase().startsWith('DIVERS'))
      }))
    };

    if (existingOrderId) {
      // Update existing order with current items
      const saveResult = await updateDirectOrderStatus(existingOrderId, {
        subtotal,
        total,
        items: payload.items
      });
      if (!saveResult.success) throw new Error(saveResult.error);
      if (activeTableContext.sessionId) {
        await supabase
          .from('pos_table_sessions')
          .update({
            commerce_order_id: existingOrderId,
            status: 'occupied',
            sync_status: 'synced',
            last_sync_error: null
          })
          .eq('id', activeTableContext.sessionId);
      }
    } else {
      // Create new direct order in Supabase
      const data = await createDirectOrder(payload);
      if (!data.success) { if (data.orderId) setEditingOrderId(data.orderId); throw new Error(data.error); }
      if (data.success) {
        const heldOrderId = data.order?.id || data.orderId;
        if (activeTableContext.sessionId && heldOrderId) {
          await supabase
            .from('pos_table_sessions')
            .update({
              commerce_order_id: heldOrderId,
              status: 'occupied',
              sync_status: 'synced',
              last_sync_error: null
            })
            .eq('id', activeTableContext.sessionId);
        }
        setActiveTableContext(prev => prev ? { ...prev, orderId: heldOrderId } : null);
        setEditingOrderId(heldOrderId);
      }
    }
  };

  const handleNavigateToTables = async () => {
    if (tableNavigationSaving.current) return;
    const staffUser = activeCashier || user;
    if (!hasPosPermission(staffUser, 'view_floor')) {
      alert(`⚠️ Your assigned role (${staffUser?.role || 'Staff'}) does not have permission to view the tables floor.`);
      return;
    }
    // Check if waiter has unplaced draft changes (new items or incremented quantities)
    const hasDraftChanges = ticketItems.some(i => (!i.isOrdered && !i.isHoldSeparator && i.name !== 'HOLD') || (Number(i.originalQty || 0) > 0 && i.qty > Number(i.originalQty)));
    if (activeTableContext) {
      if (hasDraftChanges) {
        const confirmLeave = window.confirm(`⚠️ Table ${activeTableContext.tableCode} has unplaced draft changes. Discard unplaced changes and return to tables?`);
        if (!confirmLeave) return;
      }
      // Close the open table basket cleanly (same cleanup as Cancel Edit) and switch to Tables
      handleCancelEdit();
      return;
    }
    setPosActiveView('tables');
    refreshFloorTables().catch(() => {});
  };
  const handleOpenFloorMap = async () => {
    await handleNavigateToTables();
  };

  const handleCloseTableAndSell = async () => {
    // If there are unsaved/draft items added in this session that were not placed/fired:
    const hasUnsavedDrafts = ticketItems.some(i => !i.isOrdered && !i.isHoldSeparator && i.name !== 'HOLD');
    if (hasUnsavedDrafts) {
      const confirmDiscard = window.confirm(`⚠️ Table ${activeTableContext?.tableCode || ''} has unplaced draft items. Discard new draft items and return to new sale?`);
      if (!confirmDiscard) return;
    }

    // Clean up empty table session if opened but never ordered
    if (activeTableContext?.sessionId && !isCurrentTableOccupied) {
      try {
        await closeTableSession(activeTableContext.sessionId);
      } catch (e) {}
    }
    if (activeTableContext?.tableId && activeTableContext.isNewlyCreated && !activeTableContext.orderId) {
      try {
        await deleteTable(activeTableContext.tableId);
      } catch (e) {}
    }

    // Release locks and reset table context back to clean sell register
    releaseCurrentOrderLock();
    resetClientOrderToken();
    setActiveTableContext(null);
    setQuickTableInput("");
    setTicketItems([]);
    setEditingOrderId(null);
    setEditingOrderVersion(null);
    setCustomerName("");
    setCustomerPhone("");
    setDeliveryAddress("");
    resetCustomerCompanyBilling();
    setSelectedCustomerId(null);
    setSelectedCustomerAddressId(null);
    setSelectedChannel(null);
    setOrderType("pickup");
    setDiscountType("none");
    setSelectedDiscountRule(null);
    setDiscountValInput(10);
    setDiscountIsPercent(true);
    setDeliveryFee(0);
    resetScheduledOrderState();
    setValidationError("");
    handleResetToMainMenu();
    setPosActiveView('sell');
  };

  const handleClearCurrentTable = async () => {
    await handleCloseTableAndSell();
  };

  const handlePrint = async (orderData, requireAcknowledgement = false) => {
    const activeConceptObj = workspaceState.activeConcept;
    const effConceptId = orderData?.concept_id || activeConceptObj?.id;
    const effConceptCode = orderData?.concept_code || activeConceptObj?.code;
    const effConceptName = orderData?.concept_name || activeConceptObj?.name;
    const isNeoConcept =
      (!effConceptId && !effConceptCode && !effConceptName) ||
      effConceptId === '00000000-0000-0000-0000-000000000001' ||
      String(effConceptCode || '').toUpperCase() === 'NEO' ||
      String(effConceptName || '').toUpperCase().startsWith('NÉO') ||
      String(effConceptName || '').toUpperCase().startsWith('NEO');
    const resolvedConceptLogoUrl =
      (effConceptId ? localStorage.getItem(`flow_pos_concept_logo_${effConceptId}`) : null) ||
      (effConceptCode ? localStorage.getItem(`flow_pos_concept_logo_${String(effConceptCode).toUpperCase()}`) : null) ||
      (orderData?.logo_url && (isNeoConcept || !String(orderData.logo_url).toLowerCase().includes('neobeirut.com')) ? orderData.logo_url : '') ||
      (isNeoConcept ? localStorage.getItem('flow_pos_logo_url') : null) ||
      '';

    if (orderData && (orderData.isPreCheck || orderData.items)) {
      setReceiptPreviewData({
        ...orderData,
        concept_id: effConceptId,
        concept_code: effConceptCode,
        concept_name: effConceptName,
        company_legal_name: orderData.company_legal_name || localStorage.getItem('flow_pos_company_legal_name') || 'Neo Beirut S.A.L.',
        mof_number: orderData.mof_number || localStorage.getItem('flow_pos_mof_number') || '382910-601',
        restaurant_name: orderData.restaurant_name || effConceptName || localStorage.getItem('flow_pos_restaurant_name') || 'Neo Beirut',
        logo_url: resolvedConceptLogoUrl
      });
    }

    try {
      const effBranchId = currentBranchId || commerceBranchLink?.flow_branch_id;
      const isCustomerBill = Boolean(orderData?.isPreCheck || orderData?.payment_method || orderData?.isCustomerBill || (!orderData?.isKitchenTicket && !orderData?.isKitchenFire));

      if (isCustomerBill) {
        // Customer Bill / Receipt / Pre-Check: route strictly to Main Bill Printer
        const billJob = await buildMainBillPrintJob({
          order: {
            ...orderData,
            order_id: orderData.id || orderData.order_id,
            concept_id: effConceptId,
            concept_code: effConceptCode,
            concept_name: effConceptName,
            subtotal: orderData.subtotal_amount || orderData.subtotal || 0,
            total: orderData.total_amount || orderData.total || 0,
            currency: orderData.currency || 'USD',
            exchange_rate: orderData.exchange_rate || exchangeRate || 90000,
            company_legal_name: orderData.company_legal_name || localStorage.getItem('flow_pos_company_legal_name') || 'Neo Beirut S.A.L.',
            mof_number: orderData.mof_number || localStorage.getItem('flow_pos_mof_number') || '382910-601',
            restaurant_name: orderData.restaurant_name || effConceptName || localStorage.getItem('flow_pos_restaurant_name') || 'Neo Beirut',
            logo_url: resolvedConceptLogoUrl,
            items: orderData.items || []
          },
          isPreCheck: Boolean(orderData.isPreCheck),
          branchId: effBranchId || undefined,
          restaurantId: currentRestaurantId,
          conceptBranding: {
            conceptName: activeConceptObj?.name,
            receiptPrefix: activeConceptObj?.receipt_prefix
          },
          footerText: orderData.footer_message,
          printRequestId: orderData.printRequestId
        });

        if (billJob) {
          setReceiptPreviewData(billJob.ticket_payload as ThermalReceiptData);
          const dispatchRes = await dispatchPhysicalPrintJobs([billJob]);
          if (dispatchRes.success) return true;
        }
      } else if (orderData?.isKitchenFire || orderData?.isSeparateFireTicket) {
        // Course fire chit: route to preparation fallback printer (Kitchen)
        const config = await loadBranchPrinterConfig(effBranchId, currentRestaurantId);
        const kitchenPrinter = config.fallbackPrepPrinter || config.printers[0];
        if (kitchenPrinter) {
          const fireJob = {
            printer: kitchenPrinter,
            section_key: 'Kitchen',
            ticket_type: 'prep_ticket' as const,
            ticket_payload: orderData,
            items: [],
            idempotency_key: `fire_ticket_${orderData.table || 'chit'}_${Date.now()}`
          };
          setReceiptPreviewData(fireJob.ticket_payload as ThermalReceiptData);
          const dispatchRes = await dispatchPhysicalPrintJobs([fireJob]);
          if (dispatchRes.success) return true;
        }
      } else if (orderData?.items && orderData.items.length > 0) {
        // Preparation ticket with items: intelligent section routing
        const { jobs } = await buildPreparationPrintJobs({
          orderMetadata: {
            order_id: orderData.id || orderData.order_id || 'Chit',
            concept_name: orderData.concept_name || workspaceState.activeConcept?.name || 'NÉO',
            table_code: orderData.table_code || undefined,
            table_label: orderData.table_label || orderData.table_code || undefined,
            customer_name: orderData.customer_name || undefined,
            service_type: orderData.service_type || orderData.order_type || (orderData.table_code || orderData.table_label ? 'dine_in' : 'takeout'),
            waiter_name: orderData.server || activeCashier?.name || user?.name || 'Staff',
            is_scheduled: Boolean(orderData.is_scheduled || orderData.isScheduledOrder || orderData.scheduled_for),
            scheduled_for: orderData.scheduled_for || undefined,
            scheduled_time_display: orderData.scheduled_time_display || undefined,
            scheduled_notes: orderData.scheduled_notes || orderData.scheduled_note || undefined,
            special_instructions: orderData.special_instructions || undefined,
            order_note: orderData.order_note || orderData.notes || orderData.note || orderData.comment || undefined
          },
          items: orderData.items,
          branchId: effBranchId || undefined,
          restaurantId: currentRestaurantId,
          productsCatalog: products
        });

        if (jobs.length > 0) {
          const payloads = jobs.map(j => j.ticket_payload as ThermalReceiptData);
          setReceiptPreviewData(payloads[0]);
          setReceiptPreviewTickets(payloads);
          const dispatchRes = await dispatchPhysicalPrintJobs(jobs);
          if (dispatchRes.success) return true;
        }
      }
    } catch (routeErr) {
      console.warn("Intelligent routing dispatch fallback:", routeErr);
    }
    return true;
  };

  const validateOrder = (overrideCustomerName?: string, allowDefaultCustomer = false) => {
    if (!selectedChannel && !editingOrderId) {
      setSelectedChannel("POS");
    }
    if (hasStaffMealItem) {
      const resolvedStaffName = (selectedStaffMealEmployee?.name || overrideCustomerName || "").trim();
      if (!selectedStaffMealEmployee && !resolvedStaffName) {
        setValidationError("⚠️ Staff Meal requires selecting an employee as customer.");
        setIsStaffMealModalOpen(true);
        return false;
      }
    }
    const effectiveName = overrideCustomerName !== undefined ? overrideCustomerName : customerName;
    const isPickup = orderType === "pickup" || (selectedChannel || "").toLowerCase().includes("pick");
    const isDineIn = Boolean(activeTableContext) || orderType === "dine_in";
    const isPosWalkin = orderType === "takeout" || !selectedChannel || selectedChannel === "POS" || selectedChannel === "Store";
    if (!allowDefaultCustomer && !isPickup && !isDineIn && !isPosWalkin && (!effectiveName || !effectiveName.trim())) {
      setValidationError("⚠️ Customer name is required for delivery orders");
      return false;
    }
    setValidationError("");
    return true;
  };

  const hasValidScheduledClientName = (name?: string | null) => {
    const clean = (name || "").trim();
    if (!clean) return false;
    return ![".", "-", "pickup customer", "direct order", "walk-in", "walk in", "guest"].includes(clean.toLowerCase());
  };

  const handleHoldOrder = async (scheduleOverrides?: { scheduledDate?: string; scheduledTime?: string; scheduledNote?: string; customerName?: string; customerPhone?: string }) => {
    if (isSubmitting) return;
    if (isReadOnlyOtherWaiterTable) {
      alert(`🔒 Read-only: Table ${activeTableContext?.tableCode} belongs to ${activeTableContext?.waiterName}. You cannot modify or send orders for another waiter's table.`);
      return;
    }
    if (isOverdueShift) {
      setIsOverdueModalOpen(true);
      return;
    }
    if (ticketItems.length === 0) return;
    if (hasStaffMealItem) {
      if (!selectedStaffMealEmployee) {
        setValidationError("⚠️ Staff Meal requires selecting an employee as customer.");
        setIsStaffMealModalOpen(true);
        return;
      }
      await handleFinalizePayment({
        paymentMethod: "On Account",
        tenderedAmount: total,
        tenderedCurrency: "USD",
        changeAmount: 0,
        changeCurrency: "USD",
        customerName: selectedStaffMealEmployee.name,
        scheduledOrderDate: "",
        scheduledOrderTime: "",
        scheduledOrderNote: "",
      });
      return;
    }
    if (!validateOrder()) return;
    const incomingScheduledDate = scheduleOverrides?.scheduledDate !== undefined ? scheduleOverrides.scheduledDate : scheduledOrderDate;
    const incomingScheduledTime = scheduleOverrides?.scheduledTime !== undefined ? scheduleOverrides.scheduledTime : scheduledOrderTime;
    const incomingCustomerName = (scheduleOverrides?.customerName !== undefined ? scheduleOverrides.customerName : customerName) || "";
    const incomingCustomerPhone = (scheduleOverrides?.customerPhone !== undefined ? scheduleOverrides.customerPhone : customerPhone) || "";
    const incomingIsScheduled = !activeTableContext && isScheduleSpecified(incomingScheduledDate, incomingScheduledTime);
    if (incomingIsScheduled && !activeTableContext && !hasValidScheduledClientName(incomingCustomerName)) {
      setValidationError("⚠️ Please select a client name before placing a scheduled order.");
      setCustomerSearchTab("name");
      setIsCustomerSearchOpen(true);
      return;
    }
    if (isOverdueShift && !editingOrderId && !activeTableContext?.orderId) { setIsOverdueModalOpen(true); return; }
    if (!isShiftOpen) {
      alert("⚠️ A FLOW shift cash session must be open before holding orders or accepting payments.");
      setIsOpenShiftModalOpen(true);
      return;
    }

    setIsSubmitting(true);
    try {
      if (scheduleOverrides) {
        if (scheduleOverrides.scheduledDate) setScheduledOrderDate(scheduleOverrides.scheduledDate);
        if (scheduleOverrides.scheduledTime !== undefined) setScheduledOrderTime(scheduleOverrides.scheduledTime);
        if (scheduleOverrides.scheduledNote !== undefined) setScheduledOrderNote(scheduleOverrides.scheduledNote);
        if (scheduleOverrides.customerName && scheduleOverrides.customerName.trim()) setCustomerName(scheduleOverrides.customerName.trim());
        if (scheduleOverrides.customerPhone && scheduleOverrides.customerPhone.trim()) setCustomerPhone(scheduleOverrides.customerPhone.trim());
      }
      const effScheduledTime = scheduleOverrides?.scheduledTime !== undefined ? scheduleOverrides.scheduledTime : scheduledOrderTime;
      const effScheduledDate = scheduleOverrides?.scheduledDate !== undefined ? scheduleOverrides.scheduledDate : scheduledOrderDate;
      const effScheduledNote = scheduleOverrides?.scheduledNote !== undefined ? scheduleOverrides.scheduledNote : scheduledOrderNote;
      const effIsScheduled = !activeTableContext && isScheduleSpecified(effScheduledDate, effScheduledTime);
      const effScheduledFor = effIsScheduled
        ? buildScheduledForIso(effScheduledDate, effScheduledTime)
        : undefined;
      const effScheduledDisplay = effIsScheduled
        ? formatScheduledTimeDisplay(effScheduledDate, effScheduledTime)
        : undefined;

      const isDineIn = Boolean(activeTableContext);
      const isPickup = orderType === "pickup" || (selectedChannel || "").toLowerCase().includes("pick");
      const defaultCustomer = isDineIn
        ? `Table ${activeTableContext?.tableCode}`
        : isPickup
        ? "Pickup Customer"
        : "Direct Order";
      const resolvedCustomerName = incomingCustomerName.trim() || defaultCustomer;
      const resolvedCustomerPhone = incomingCustomerPhone.trim();
      const heldOrderId = activeTableContext?.orderId || editingOrderId;
      const capturedContext = activeTableContext;

      const orderPayload = {
        branch_id: COMMERCE_API_BASE ? commerceBranchLink?.external_branch_id : (currentBranchId || commerceBranchLink?.flow_branch_id),
        restaurant_id: currentRestaurantId,
        concept_id: workspaceState.activeConcept.id,
        client_order_token: clientOrderToken,
        orderType: isDineIn ? "dine_in" : (orderType || "takeout"),
        service_type: isDineIn ? "dine_in" : undefined,
        table_label: activeTableContext ? activeTableContext.tableCode : undefined,
        guest_count: activeTableContext ? (activeTableContext.guestCount || 1) : undefined,
        waiter_reference: activeTableContext ? (activeTableContext.waiterName || user?.name) : (activeCashier?.name || user?.name),
        cashierName: activeCashier?.name || user?.name || "Cashier",
        orderSource: selectedChannel || "POS",
        paymentMethod: hasStaffMealItem ? "On Account" : (selectedPaymentMethod || "Cash USD"),
        payment_status: "pending",
        customerName: resolvedCustomerName,
        customerPhone: resolvedCustomerPhone,
        customer_id: (!isDineIn && resolvedCustomerPhone && selectedCustomerId) ? selectedCustomerId : undefined,
        billing_type: billingType === 'company' && customerCompanyName.trim() ? 'company' : 'personal',
        company_name: billingType === 'company' && customerCompanyName.trim() ? customerCompanyName.trim() : undefined,
        company_mof: billingType === 'company' && customerCompanyName.trim() ? (customerCompanyMof.trim() || undefined) : undefined,
        company_address: billingType === 'company' && customerCompanyName.trim() ? (customerCompanyAddress.trim() || undefined) : undefined,
        deliveryAddress,
        status: isDineIn ? "held" : (effIsScheduled ? "pending" : "preparing"),
        subtotal,
        deliveryFee: (!isDineIn && orderType === "delivery") ? (Number(deliveryFee) || 0) : 0,
        discountAmount,
        discountLabel: discountAmount > 0 ? discountLabel : null,
        is_vat_subscribed: isVatSubscribed,
        vat_rate: isVatSubscribed ? vatRate : 0,
        vat_amount: vatAmount,
        total,
        is_scheduled: effIsScheduled,
        scheduled_for: effScheduledFor,
        scheduled_time_display: effScheduledDisplay,
        scheduled_note: effScheduledNote || undefined,
        scheduled_notes: effScheduledNote || undefined,
        items: ticketItems.map((item) => ({
          line_item_id: item.line_item_id,
          product_id: item.product_id,
          name: item.name,
          quantity: item.qty,
          qty: item.qty,
          unit_price: item.unit_price,
          unit_price_usd: item.unit_price,
          price: item.unit_price,
          total_price: Number(item.unit_price || 0) * Number(item.qty || 1),
          customizations: item.selectedCustomizations || [],
          comment: item.note,
          is_custom_item: Boolean(item.is_custom_item || String(item.product_id).startsWith('custom_') || String(item.name || '').toUpperCase().startsWith('DIVERS')),
          item_added_by: item.item_added_by || activeCashier?.name || user?.name || "Cashier",
          item_added_by_id: item.item_added_by_id || activeCashier?.id || user?.id || null
        }))
      };

      // Extract unprinted items for intelligent section printers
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

      // 1. PERSIST ORDER TO SERVER FIRST so TablesScreen / Orders immediately see the saved items
      let savedOrderId: number | string | undefined = heldOrderId || undefined;
      const syncPayload = {
        heldOrderId,
        orderPayload,
        activeTableContext: capturedContext,
        isDineIn
      };
      try {
        const syncRes = await executeHoldSyncNow(syncPayload);
        if (syncRes?.orderId) {
          savedOrderId = syncRes.orderId;
          // FLOW Connect Phase 2: Loyalty readiness — link order ONLY for non-dine-in orders with an active customer phone
          if (selectedCustomerId && !isDineIn && customerPhone && customerPhone.trim()) {
            void linkPosOrderToCustomer(syncRes.orderId, selectedCustomerId, selectedCustomerAddressId);
          }
        }
      } catch (syncErr) {
        console.warn('[handleHoldOrder] Direct save failed, queueing for background retry:', syncErr);
        enqueueSyncTask('hold', syncPayload);
      }

      const scheduledKitchenPayload = effIsScheduled ? {
        id: savedOrderId || heldOrderId || 'SCHEDULED',
        isKitchenTicket: true,
        isScheduledOrder: true,
        concept_name: workspaceState.activeConcept?.name || 'NÉO',
        title: "*** SCHEDULED ORDER ***",
        scheduled_for: effScheduledFor,
        scheduled_time_display: effScheduledDisplay,
        scheduled_note: effScheduledNote,
        order_source: selectedChannel || "POS",
        order_type: isDineIn ? "dine_in" : orderType,
        service_type: isDineIn ? "dine_in" : (orderType || "takeout"),
        table_code: capturedContext?.tableCode,
        table_label: capturedContext?.tableCode,
        customer_name: resolvedCustomerName,
        customer_phone: customerPhone,
        items: [
          {
            name: "*** SCHEDULED ORDER ***",
            qty: 1,
            customizations_print_text: [
              `READY AT: ${effScheduledDisplay || effScheduledFor || ''}`,
              ...(effScheduledNote ? [`NOTE: ${effScheduledNote}`] : [])
            ],
            note: `READY AT: ${effScheduledDisplay || effScheduledFor || ''}${effScheduledNote ? ` | ${effScheduledNote}` : ''}`
          },
          ...ticketItems.map((it: any) => ({
            name: it.name,
            qty: it.qty,
            note: it.note,
            modifiers: it.selectedCustomizations || [],
            customizations_print_text: (it.selectedCustomizations || []).map((c: any) => typeof c === 'string' ? c : c.name || c.ingredient)
          }))
        ]
      } : null;

      // 2. DISPATCH PRINTER JOBS IN BACKGROUND (Non-blocking)
      // If the order is scheduled for a future calendar day, do NOT fire tickets to the kitchen today!
      const isScheduledForFuture = Boolean(
        effIsScheduled &&
        effScheduledDate &&
        effScheduledDate > getTodayLocalIsoDate()
      );

      if (!isScheduledForFuture) {
        if (scheduledKitchenPayload) {
          handlePrint(scheduledKitchenPayload).catch(pe => console.warn("Kitchen print for scheduled order error:", pe));
        } else if (unprintedItems.length > 0) {
          const effBranchId = currentBranchId || commerceBranchLink?.flow_branch_id;
          buildPreparationPrintJobs({
            orderMetadata: {
              order_id: savedOrderId || heldOrderId || 'Chit',
              concept_name: workspaceState.activeConcept?.name || 'NÉO',
              table_label: capturedContext ? capturedContext.tableCode : undefined,
              table_code: capturedContext?.tableCode,
              customer_name: !isDineIn ? resolvedCustomerName : (customerName.trim() || undefined),
              guest_count: capturedContext?.guestCount || 1,
              waiter_name: capturedContext?.waiterName || activeCashier?.name || user?.name || 'Staff',
              cashier_name: activeCashier?.name || user?.name || 'Cashier',
              service_type: isDineIn ? 'dine_in' : (orderType || 'takeout'),
              fire_round: 1,
              is_scheduled: effIsScheduled,
              scheduled_for: effScheduledFor,
              scheduled_time_display: effScheduledDisplay,
              scheduled_notes: effScheduledNote || undefined
            },
            items: unprintedItems,
            branchId: effBranchId || undefined,
            restaurantId: currentRestaurantId,
            productsCatalog: products
          }).then(({ jobs }) => {
            if (jobs.length > 0) {
              dispatchPhysicalPrintJobs(jobs).catch(pe => console.warn("Intelligent ticket routing error on order placement:", pe));
            }
          }).catch(pe => console.warn("Build preparation print jobs error:", pe));
        }
      }

      // 3. CLEAR CART STATE AND NAVIGATE AFTER SAVE CONFIRMED
      if (isDineIn) {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent('flow:table_occupied', {
            detail: {
              tableCode: capturedContext?.tableCode,
              sessionId: capturedContext?.sessionId,
              orderId: savedOrderId || heldOrderId || ('TMP-' + Date.now())
            }
          }));
        }
        setPosActiveView('tables');
      } else {
        setPosActiveView('sell');
      }

      resetClientOrderToken();
      setActiveTableContext(null);
      setTicketItems([]);
      setCustomerName("");
      setCustomerPhone("");
      setDeliveryAddress("");
      setSelectedCustomerId(null);
      setSelectedCustomerAddressId(null);
      setSelectedChannel(null);
      setMarketplaceOrderRef("");
      setEditingOrderId(null);
      setEditingOrderVersion(null);
      setDiscountType("none");
      setDiscountValInput(10);
      setDiscountIsPercent(true);
      setDeliveryFee(0);
      setOrderType("pickup");
      setScheduledOrderDate(getTodayLocalIsoDate());
      setScheduledOrderTime("");
      setScheduledOrderNote("");
      handleResetToMainMenu();
      refreshFloorTables().catch(() => {});
      fetchOrdersQueue();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFireToKitchen = async () => {
    if (ticketItems.length === 0) {
      alert("No items in cart to fire.");
      return;
    }
    const targetOrderId = activeTableContext?.orderId || editingOrderId;
    const tableLabel = activeTableContext?.tableCode || customerName || 'Dine-In';
    const guestCount = activeTableContext?.guestCount || 1;
    const waiterReference = activeTableContext?.waiterName || user?.name || 'Cashier';
    const locKey = commerceBranchLink?.location_key || 'badaro';

    const fireItems = ticketItems.map((item) => {
      const pName = item.name || item.product_name || "Item";
      const stationKey = (pName.toLowerCase().includes('drink') || pName.toLowerCase().includes('pepsi') || pName.toLowerCase().includes('coffee') || pName.toLowerCase().includes('water'))
        ? 'BAR'
        : 'HOT_KITCHEN';

      return {
        order_item_id: item.product_id,
        product_name: pName,
        quantity: item.qty || 1,
        station_key: stationKey,
        modifiers: (item.selectedCustomizations || []).map((c: any) => ({
          name: typeof c === 'string' ? c : (c.ingredient || c.name || '')
        })),
        notes: item.note || null
      };
    });

    // 1. Instant optimistic UI feedback
    setTicketItems([]);
    setIsSubmitting(false);
    if (activeTableContext) {
      setPosActiveView('tables');
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent('flow:order_fired', {
        detail: { orderId: targetOrderId, tableCode: tableLabel }
      }));
    }

    // 2. Background queue execution
    enqueueSyncTask('fire', {
      orderId: targetOrderId,
      locationKey: locKey,
      items: fireItems,
      serviceType: 'dine_in',
      tableLabel,
      guestCount,
      waiterReference,
      firedBy: user?.name || 'POS Staff'
    });
    fetchOrdersQueue();
  };

  const handleFinalizePayment = async (paymentDetails?: {
    paymentMethod?: string;
    tenderedAmount?: number;
    tenderedCurrency?: "USD" | "LBP";
    changeAmount?: number;
    changeCurrency?: "USD" | "LBP";
    customerName?: string;
    isAdvancePayment?: boolean;
    scheduledOrderDate?: string;
    scheduledOrderTime?: string;
    scheduledOrderNote?: string;
  }) => {
    if (ticketItems.length === 0) return;
    if (!validateOrder(paymentDetails?.customerName, true)) return;
    const isDineInOrder = Boolean(activeTableContext) || orderType === "dine_in";
    const effPayScheduledDate = hasStaffMealItem ? "" : (paymentDetails?.scheduledOrderDate !== undefined ? paymentDetails.scheduledOrderDate : scheduledOrderDate);
    const effPayScheduledTime = hasStaffMealItem ? "" : (paymentDetails?.scheduledOrderTime !== undefined ? paymentDetails.scheduledOrderTime : scheduledOrderTime);
    const effPayScheduledNote = hasStaffMealItem ? "" : (paymentDetails?.scheduledOrderNote !== undefined ? paymentDetails.scheduledOrderNote : scheduledOrderNote);
    const effPayIsScheduled = !isDineInOrder && !hasStaffMealItem && isScheduleSpecified(effPayScheduledDate, effPayScheduledTime);
    const effPayScheduledFor = effPayIsScheduled
      ? buildScheduledForIso(effPayScheduledDate, effPayScheduledTime)
      : undefined;
    const effPayScheduledDisplay = effPayIsScheduled
      ? formatScheduledTimeDisplay(effPayScheduledDate, effPayScheduledTime)
      : undefined;
    const effectiveScheduledClient = paymentDetails?.customerName?.trim() || customerName;
    if (effPayIsScheduled && !activeTableContext && !hasStaffMealItem && !hasValidScheduledClientName(effectiveScheduledClient)) {
      setValidationError("⚠️ Please select a client name before placing a scheduled order.");
      setCustomerSearchTab("name");
      setIsCustomerSearchOpen(true);
      return;
    }
    if (!isShiftOpen) {
      alert("⚠️ A FLOW shift cash session must be open before processing payments or submitting orders.");
      setIsOpenShiftModalOpen(true);
      return;
    }
    if (isOverdueShift && !editingOrderId && !activeTableContext?.orderId) { setIsOverdueModalOpen(true); return; }
    const effectiveChannel = selectedChannel || "POS";
    if (!selectedChannel && !editingOrderId) setSelectedChannel("POS");

    const paymentOperationId = (typeof crypto !== "undefined" && crypto.randomUUID)
      ? crypto.randomUUID()
      : "pay-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7);

    if (hasStaffMealItem) {
      const resolvedStaffName = (selectedStaffMealEmployee?.name || paymentDetails?.customerName || "").trim();
      if (!resolvedStaffName) {
        setValidationError("⚠️ Staff Meal requires selecting an employee as customer.");
        setIsStaffMealModalOpen(true);
        return;
      }
    }


    const actualPaymentMethod = hasStaffMealItem
      ? "On Account"
      : (paymentDetails?.paymentMethod ||
         (effectiveChannel === "Toters" ? "Toters" :
          effectiveChannel === "NokNok" ? "NokNok" :
          selectedPaymentMethod));

    const isDineIn = isDineInOrder;
    const isPickupOrder = orderType === "pickup" || (effectiveChannel || "").toLowerCase().includes("pick");
    const fallbackCustomer = isDineIn
      ? `Table ${activeTableContext?.tableCode}`
      : isPickupOrder
      ? "Pickup Customer"
      : "Direct Order";

    const finalCustomerName = hasStaffMealItem
      ? (selectedStaffMealEmployee?.name || paymentDetails?.customerName?.trim() || customerName.trim())
      : ((paymentDetails?.customerName && paymentDetails.customerName.trim() && paymentDetails.customerName.trim() !== ".")
          ? paymentDetails.customerName.trim()
          : ((customerName && customerName.trim() && customerName.trim() !== ".") ? customerName.trim() : fallbackCustomer));
    const isAdvance = Boolean(paymentDetails?.isAdvancePayment);
    const targetOrderId = editingOrderId || activeTableContext?.orderId;
    const isTotersOrder = effectiveChannel === 'Toters' || (actualPaymentMethod || '').toLowerCase().includes('toter');
    const isNoknokOrder = effectiveChannel === 'NokNok' || (actualPaymentMethod || '').toLowerCase().includes('nok');
    const isAggregatorOrder = isTotersOrder || isNoknokOrder;
    const finalOrderStatus = isAggregatorOrder ? "preparing" : ((!isDineIn && (isAdvance || effPayIsScheduled)) ? "paid" : "completed");
    const cleanedPayScheduledNote = effPayScheduledNote
      ? effPayScheduledNote.replace(/\[PAID_IN_ADVANCE\]/gi, "").trim()
      : "";
    const advanceInstructions = [
      isAdvance ? "[PAID_IN_ADVANCE]" : "",
      cleanedPayScheduledNote,
    ].filter(Boolean).join(" ").trim() || undefined;

    const effectiveBranchId = currentBranchId || commerceBranchLink?.flow_branch_id;
    if (!effectiveBranchId && !targetOrderId) {
      alert("No active branch resolved for this session. Cannot place order.");
      return;
    }

    const commissionPct = isTotersOrder ? activeAgreement.totersCommissionPct : isNoknokOrder ? activeAgreement.noknokCommissionPct : 0;
    const commissionUsd = (subtotal * (commissionPct / 100));
    const netReceivableUsd = isAggregatorOrder ? (total - commissionUsd) : total;

    const directPayload: any = {
      branch_id: effectiveBranchId,
      restaurant_id: currentRestaurantId,
      concept_id: workspaceState.activeConcept.id,
      client_order_token: clientOrderToken,
      orderType: isDineIn ? "dine_in" : orderType,
      service_type: isDineIn ? "dine_in" : undefined,
      channel: resolveCanonicalSalesChannel(isDineIn ? "dine_in" : orderType, effectiveChannel),
      table_label: activeTableContext ? activeTableContext.tableCode : undefined,
      guest_count: activeTableContext ? (activeTableContext.guestCount || 1) : undefined,
      waiter_reference: activeTableContext ? (activeTableContext.waiterName || user?.name) : undefined,
      cashierName: activeCashier?.name || user?.name || "Cashier",
      orderSource: effectiveChannel,
      paymentMethod: actualPaymentMethod,
      status: finalOrderStatus,
      customerName: finalCustomerName,
      customerPhone,
      customer_id: (!isDineIn && customerPhone && customerPhone.trim() && selectedCustomerId) ? selectedCustomerId : undefined,
      billing_type: billingType === 'company' && customerCompanyName.trim() ? 'company' : 'personal',
      company_name: billingType === 'company' && customerCompanyName.trim() ? customerCompanyName.trim() : undefined,
      company_mof: billingType === 'company' && customerCompanyName.trim() ? (customerCompanyMof.trim() || undefined) : undefined,
      company_address: billingType === 'company' && customerCompanyName.trim() ? (customerCompanyAddress.trim() || undefined) : undefined,
      deliveryAddress,
      is_scheduled: effPayIsScheduled,
      scheduled_for: effPayScheduledFor,
      scheduled_time_display: effPayScheduledDisplay,
      scheduled_note: advanceInstructions,
      marketplace_order_ref: ['Toters', 'NokNok'].includes(effectiveChannel) ? marketplaceOrderRef.trim() : undefined,
      marketplace_commission_pct: commissionPct,
      marketplace_commission_usd: commissionUsd,
      net_receivable_usd: netReceivableUsd,
      invoice_series: workspaceState.activeConcept.receipt_prefix || 'MAIN',
      tendered_amount: paymentDetails?.tenderedAmount !== undefined 
        ? paymentDetails.tenderedAmount 
        : ((finalOrderStatus === 'completed' || finalOrderStatus === 'paid' || isAggregatorOrder) ? total : 0),
      payment_status: 'paid',
      is_inventory_commit: true,
      tendered_currency: paymentDetails?.tenderedCurrency || "USD",
      change_amount: paymentDetails?.changeAmount || 0,
      change_currency: paymentDetails?.changeCurrency || "USD",
      subtotal,
      deliveryFee: (!isDineIn && orderType === "delivery") ? (Number(deliveryFee) || 0) : 0,
      discountAmount,
      discountLabel: discountAmount > 0 ? discountLabel : null,
      is_vat_subscribed: isVatSubscribed,
      vat_rate: isVatSubscribed ? vatRate : 0,
      vat_amount: vatAmount,
      total,
      items: ticketItems.map((item) => ({
        line_item_id: item.line_item_id,
        product_id: item.product_id,
        name: item.name,
        quantity: item.qty,
        unit_price: item.unit_price,
        customizations: item.selectedCustomizations || [],
        comment: item.note || "",
        is_custom_item: Boolean(item.is_custom_item || String(item.product_id).startsWith('custom_') || String(item.name || '').toUpperCase().startsWith('DIVERS')),
        item_added_by: item.item_added_by || activeCashier?.name || user?.name || "Cashier",
        item_added_by_id: item.item_added_by_id || activeCashier?.id || user?.id || null
      }))
    };

    const completedOrderId = targetOrderId || ('TMP-' + Date.now());
    const settledTableCode = activeTableContext?.tableCode || (orderType === 'dine_in' ? customerName.replace(/^Table\s*/i, '') : undefined);
    const settledTableId = activeTableContext?.tableId;
    const settledSessionId = activeTableContext?.sessionId;
    const wasTable = Boolean(activeTableContext) || isDineIn;

    const normalizedItems = ticketItems.map((item) => {
      if (item.isHoldSeparator || item.name === 'HOLD') {
        return {
          qty: 1,
          name: "HOLD",
          unit_price: 0,
          selectedCustomizations: [],
          addons: [],
          removals: [],
          customizations_print_text: [],
          note: "Kitchen pauses — fire to resume",
          isHoldSeparator: true
        };
      }

      const rawCusts = item.selectedCustomizations || [];
      const paidAddons = (Array.isArray(rawCusts) ? rawCusts : []).filter((c: any) =>
        typeof c === 'object' && c !== null && Number(c.price || c.unit_price || 0) > 0
      );

      const printCustomizationLines = paidAddons.map((a: any) => {
        const aName = a.name || a.ingredient || 'Add-on';
        const aPrice = Number(a.price || a.unit_price || 0);
        return `+ ${aName} (+$${aPrice.toFixed(2)})`;
      });

      return {
        qty: item.qty || item.quantity || 1,
        name: item.name || item.product_name || "Item",
        unit_price: item.unit_price || 0,
        selectedCustomizations: paidAddons,
        customizations: paidAddons,
        addons: paidAddons.map((a: any) => a.name || a.ingredient || ''),
        removals: [],
        customizations_print_text: printCustomizationLines.length > 0 ? printCustomizationLines : (item.note ? [item.note] : []),
        note: item.note || ""
      };
    });

    if (effPayIsScheduled && effPayScheduledTime) {
      const formattedSchedule = formatScheduledTimeDisplay(effPayScheduledDate, effPayScheduledTime);
      normalizedItems.unshift({
        qty: 1,
        name: "*** SCHEDULED ORDER ***",
        unit_price: 0,
        selectedCustomizations: [],
        addons: [],
        removals: [],
        customizations_print_text: [
          `READY AT: ${formattedSchedule}`,
          ...(scheduledOrderNote ? [`NOTE: ${scheduledOrderNote}`] : [])
        ],
        note: `READY AT: ${formattedSchedule}${scheduledOrderNote ? ` | ${scheduledOrderNote}` : ''}`,
        isHoldSeparator: false
      });
    }

    const defaultCustomer = isDineIn
      ? `Table ${activeTableContext?.tableCode}`
      : isPickupOrder
      ? "Pickup Customer"
      : "Direct Order";

    const activeConceptObj = workspaceState.activeConcept;
    const isDefaultNeoActive =
      !activeConceptObj ||
      activeConceptObj.id === '00000000-0000-0000-0000-000000000001' ||
      String(activeConceptObj.code || '').toUpperCase() === 'NEO';
    const conceptLogoUrl =
      (activeConceptObj?.id ? localStorage.getItem(`flow_pos_concept_logo_${activeConceptObj.id}`) : null) ||
      (activeConceptObj?.code ? localStorage.getItem(`flow_pos_concept_logo_${String(activeConceptObj.code).toUpperCase()}`) : null) ||
      (isDefaultNeoActive ? localStorage.getItem('flow_pos_logo_url') : null) ||
      '';

    const completedOrderData = {
      id: completedOrderId,
      concept_id: activeConceptObj?.id,
      concept_code: activeConceptObj?.code,
      concept_name: activeConceptObj?.name,
      order_source: effectiveChannel,
      order_type: isDineIn ? "dine_in" : orderType,
      payment_method: actualPaymentMethod,
      tendered_amount: paymentDetails?.tenderedAmount,
      tendered_currency: paymentDetails?.tenderedCurrency || "USD",
      change_amount: paymentDetails?.changeAmount,
      change_currency: paymentDetails?.changeCurrency || "USD",
      exchange_rate: exchangeRate || 89500,
      customer_name: finalCustomerName || defaultCustomer,
      billing_type: billingType === 'company' && customerCompanyName.trim() ? 'company' : 'personal',
      company_name: billingType === 'company' && customerCompanyName.trim() ? customerCompanyName.trim() : undefined,
      company_mof: billingType === 'company' && customerCompanyName.trim() ? (customerCompanyMof.trim() || undefined) : undefined,
      company_address: billingType === 'company' && customerCompanyName.trim() ? (customerCompanyAddress.trim() || undefined) : undefined,
      table_label: activeTableContext?.tableCode,
      table_code: activeTableContext?.tableCode,
      guest_count: activeTableContext?.guestCount,
      waiter_name: activeTableContext?.waiterName || activeCashier?.name || user?.name || "Staff",
      served_by: activeTableContext?.waiterName || activeCashier?.name || user?.name || "Staff",
      server_name: activeTableContext?.waiterName || activeCashier?.name || user?.name || "Staff",
      restaurant_name: activeConceptObj?.name || localStorage.getItem('flow_pos_restaurant_name') || "Neo Beirut",
      company_legal_name: localStorage.getItem('flow_pos_company_legal_name') || "Neo Beirut S.A.L.",
      mof_number: localStorage.getItem('flow_pos_mof_number') || "382910-601",
      logo_url: conceptLogoUrl,
      footer_message: localStorage.getItem('flow_pos_receipt_footer') || "Thank you for dining with us! Come back soon.",
      customer_phone: customerPhone,
      delivery_address: deliveryAddress,
      is_scheduled: effPayIsScheduled,
      scheduled_for: effPayScheduledFor || null,
      scheduled_time_display: effPayScheduledDisplay || null,
      scheduled_notes: effPayScheduledNote || null,
      subtotal_amount: subtotal,
      delivery_fee: (!isDineIn && String(orderType || "").toLowerCase() === "delivery") ? (Number(deliveryFee) || 0) : 0,
      discount_amount: discountAmount,
      discount_label: discountAmount > 0 ? discountLabel : null,
      is_vat_subscribed: isVatSubscribed,
      vat_rate: isVatSubscribed ? vatRate : 0,
      vat_amount: isVatSubscribed ? vatAmount : 0,
      total_amount: total,
      items: normalizedItems,
      created_at: new Date().toISOString()
    };

    const chLower = (effectiveChannel || '').toLowerCase();
    const isAggregator = chLower.includes('toter') || chLower.includes('nok') ||
      (actualPaymentMethod || '').toLowerCase().includes('toter') ||
      (actualPaymentMethod || '').toLowerCase().includes('nok');

    // Dispatch preparation tickets for any unprinted items (e.g. direct Sell / Pay without Hold first)
    const unprintedCheckoutItems: any[] = [];
    for (const it of ticketItems) {
      if (it.isHoldSeparator || it.name === 'HOLD') continue;
      const orig = Number(it.originalQty || 0);
      if (!it.isOrdered || orig === 0) {
        unprintedCheckoutItems.push(it);
      } else if (it.qty > orig) {
        unprintedCheckoutItems.push({ ...it, qty: it.qty - orig });
      }
    }
    const isScheduledForFutureCheckout = Boolean(
      effPayIsScheduled &&
      effPayScheduledDate &&
      effPayScheduledDate > getTodayLocalIsoDate()
    );
    if (!isScheduledForFutureCheckout && unprintedCheckoutItems.length > 0) {
      buildPreparationPrintJobs({
        orderMetadata: {
          order_id: completedOrderId,
          concept_name: activeConceptObj?.name || 'NÉO',
          table_label: activeTableContext ? activeTableContext.tableCode : undefined,
          table_code: activeTableContext?.tableCode,
          customer_name: !isDineIn ? (finalCustomerName || defaultCustomer) : (customerName.trim() || undefined),
          guest_count: activeTableContext?.guestCount || 1,
          waiter_name: activeTableContext?.waiterName || activeCashier?.name || user?.name || 'Staff',
          cashier_name: activeCashier?.name || user?.name || 'Cashier',
          service_type: isDineIn ? 'dine_in' : (orderType || 'takeout'),
          fire_round: 1,
          is_scheduled: effPayIsScheduled,
          scheduled_for: effPayScheduledFor,
          scheduled_time_display: effPayScheduledDisplay,
          scheduled_notes: effPayScheduledNote || undefined
        },
        items: unprintedCheckoutItems,
        branchId: effectiveBranchId || undefined,
        restaurantId: currentRestaurantId,
        productsCatalog: products
      }).then(({ jobs }) => {
        if (jobs.length > 0) {
          dispatchPhysicalPrintJobs(jobs).catch(pe => console.warn("Preparation ticket dispatch warning on checkout:", pe));
        }
      }).catch(pe => console.warn("Build preparation print jobs warning on checkout:", pe));
    }

    const wasBillAlreadyPrinted = Boolean(
      isCurrentTableBillRequested ||
      (completedOrderId && billPrintedKeysRef.current.has(`order:${completedOrderId}`)) ||
      (settledSessionId && billPrintedKeysRef.current.has(`session:${settledSessionId}`)) ||
      (settledTableCode && billPrintedKeysRef.current.has(`table:${settledTableCode}`)) ||
      [...heldOrders, ...pendingOrders].some((o: any) =>
        String(o.id) === String(completedOrderId) &&
        (o.status === 'bill_requested' || String(o.special_instructions || '').includes('[BILL_PRINTED]'))
      )
    );

    // Print customer receipt asynchronously — skip for Toters/NokNok aggregators and orders already printed via Print Bill (Keep Open)
    if (!isAggregator && !wasBillAlreadyPrinted) {
      handlePrint(completedOrderData).catch(pErr => console.warn("Receipt print warning:", pErr));
    }
    if (completedOrderId) billPrintedKeysRef.current.delete(`order:${completedOrderId}`);
    if (settledSessionId) billPrintedKeysRef.current.delete(`session:${settledSessionId}`);
    if (settledTableCode) billPrintedKeysRef.current.delete(`table:${settledTableCode}`);
    setLastCompletedOrder(completedOrderData);
    updateTableFireCount(currentTableKey, 0);

    // Physical cash collection recorded into active register drawer
    const isCashMethod = !actualPaymentMethod ||
      actualPaymentMethod.toLowerCase().includes('cash') ||
      (paymentDetails?.paymentMethod && paymentDetails.paymentMethod.toLowerCase().includes('cash'));

    let shiftCashMovement: any = null;
    const effectiveOrderDeliveryFee = (!isDineIn && orderType === 'delivery') ? (Number(deliveryFee) || 0) : 0;
    if (isCashMethod && !isAggregator) {
      const shiftTargetId = activeShift?.id || 'active-shift';
      const movementOpId = `pos-cash-${completedOrderId}-${Date.now()}`;
      const isLbp = paymentDetails?.tenderedCurrency === 'LBP' || actualPaymentMethod.toLowerCase().includes('lbp');
      // Petty cash receives food revenue only; delivery fee goes to Delivery Expense in Payments
      const finalCashAmt = Math.max(0, Number(total || subtotal || 0) - effectiveOrderDeliveryFee);

      if (finalCashAmt > 0) {
        const movementLabel = chLower.includes('app')
          ? `App Cash Order #${completedOrderId} (${finalCustomerName || 'Customer'})`
          : `${effectiveChannel || 'POS'} Cash Sale #${completedOrderId} (${finalCustomerName || 'Walk-in'})`;

        shiftCashMovement = {
          id: movementOpId,
          shift_id: shiftTargetId,
          operation_id: movementOpId,
          movement_type: 'cash_in',
          amount: finalCashAmt,
          currency: isLbp ? 'LBP' : 'USD',
          reason: movementLabel,
          created_by: activeCashier?.name || user?.name || "Cashier",
          created_at: new Date().toISOString()
        };

        try {
          const cacheKey = `flow_shift_movements_${shiftTargetId}`;
          const existingStr = window.localStorage.getItem(cacheKey);
          const existingList = existingStr ? JSON.parse(existingStr) : [];
          existingList.unshift(shiftCashMovement);
          window.localStorage.setItem(cacheKey, JSON.stringify(existingList));
        } catch (cErr) {}

        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent('flow:cash_movement_recorded', { detail: shiftCashMovement }));
        }
      }
    }

    // Instant event dispatch for 0ms clearance across TablesScreen, FloorPlan, and OrdersHub
    if (typeof window !== "undefined") {
      if (wasTable && !paymentDetails?.isAdvancePayment) {
        window.dispatchEvent(new CustomEvent('flow:table_settled', {
          detail: {
            tableCode: settledTableCode,
            tableId: settledTableId,
            sessionId: settledSessionId,
            orderId: completedOrderId
          }
        }));
      }
      window.dispatchEvent(new CustomEvent('flow:order_settled', {
        detail: {
          orderId: completedOrderId,
          tableCode: settledTableCode,
          tableId: settledTableId
        }
      }));
    }
    if (wasTable) {
      refreshFloorTables().catch(() => {});
    }

    // 1. OPTIMISTIC 0MS MODAL CLOSE AND STATE RESET
    setIsTerminalPaymentModalOpen(false);
    setActiveTableContext(null);
    setTicketItems([]);
    setSelectedStaffMealEmployee(null);
    setCustomerName("");
    setCustomerPhone("");
    setDeliveryAddress("");
    resetCustomerCompanyBilling();
    setSelectedCustomerId(null);
    setSelectedCustomerAddressId(null);
    setSelectedChannel(null);
    setMarketplaceOrderRef("");
    setEditingOrderId(null);
    setEditingOrderVersion(null);
    setDiscountType("none");
    setDiscountValInput(10);
    setDiscountIsPercent(true);
    setDeliveryFee(0);
    resetScheduledOrderState();
    setOrderType("pickup");
    setScheduledOrderDate(getTodayLocalIsoDate());
    setScheduledOrderTime("");
    setScheduledOrderNote("");
    setActiveTabModal(null);
    handleResetToMainMenu();
    resetClientOrderToken();
    setIsSubmitting(false);

    // 2. INSTANT NAVIGATION (0ms)
    if (wasTable) {
      setPosActiveView('tables');
    } else {
      setPosActiveView('sell');
    }

    // 3. BACKGROUND PERSISTENT QUEUE EXECUTION
    enqueueSyncTask('payment', {
      targetOrderId,
      directPayload,
      isDineIn,
      settledSessionId,
      settledTableId,
      settledTableCode,
      isAdvancePayment: paymentDetails?.isAdvancePayment,
      shiftCashMovement
    });
    fetchOrdersQueue();
    if (autoLockOnOrder) {
      handleQuickLock();
    }
  };

  // Fetch orders for the CURRENT SHIFT only (from shift open time to now)
  const fetchOrderHistory = async () => {
    try {
      // Use shift open time as cutoff so only this shift's orders appear
      const shiftCutoff = activeShift?.created_at || null;
      if (!HAS_COMMERCE_API) {
        const directRes = await fetchDirectOrders(currentRestaurantId, undefined, undefined, shiftCutoff);
        if (directRes.success && directRes.orders) {
          setCompletedOrdersHistory(directRes.orders);
        }
        return;
      }
      const extBranchId = commerceBranchLink?.external_branch_id || '';
      const qs = `restaurant_id=${encodeURIComponent(currentRestaurantId || '')}${extBranchId ? `&branch_id=${encodeURIComponent(extBranchId)}` : ''}${shiftCutoff ? `&from=${encodeURIComponent(shiftCutoff)}` : ''}`;
      const res = await fetch(`${COMMERCE_API_BASE}/api/pos/orders?type=all&${qs}`);
      const data = await res.json();
      if (data.orders) setCompletedOrdersHistory(data.orders);
    } catch (err) {
      console.error("Error fetching order history:", err);
    }
  };

  // Fetch orders for a specific calendar DATE (admin-only "Previous Orders" lookup)
  const fetchHistoryByDate = async (dateStr: string) => {
    setIsFetchingHistoryDate(true);
    try {
      // dateStr is YYYY-MM-DD. Build start/end of that day in ISO format.
      const start = `${dateStr}T00:00:00.000Z`;
      const end = `${dateStr}T23:59:59.999Z`;
      const { data, error } = await supabase
        .from('pos_orders')
        .select('*, pos_order_items(*)')
        .eq('restaurant_id', currentRestaurantId)
        .gte('created_at', start)
        .lte('created_at', end)
        .order('created_at', { ascending: false })
        .limit(300);
      if (!error && data) {
        setCompletedOrdersHistory(data);
      }
    } catch (err) {
      console.error("Error fetching orders by date:", err);
    } finally {
      setIsFetchingHistoryDate(false);
    }
  };

  const formatDriverArrivalEta = (etaMinutes: any) => {
    const isNow = etaMinutes === "Now" || etaMinutes === 0 || etaMinutes === "0";
    const cleanMins = String(etaMinutes || "").replace(/[^0-9]/g, "");
    const mins = cleanMins ? parseInt(cleanMins, 10) : 15;
    const etaText = isNow ? "Now" : `in ${mins}'`;
    return {
      isNow,
      etaText,
      mins
    };
  };

  // Send Silent WhatsApp Driver Request via Infobip Backend API (+961 3 826 136)
  const handleSendDeliveryWhatsApp = async (etaMinutes: any, mode = "silent") => {
    if (!lastCompletedOrder) return;
    const cleanPhone = "9613826136";
    const etaInfo = formatDriverArrivalEta(etaMinutes);
    const orderId = lastCompletedOrder.id;
    const orderNum = `#${orderId}`;
    const templateParam = `${orderNum} ${etaInfo.etaText}`;
    const msg = `Hello, driver needed for Order ${templateParam}\nThank you`;

    // Always copy message to clipboard as fallback
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      try { navigator.clipboard.writeText(msg); } catch (e) {}
    }

    if (mode === "manual") {
      const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
      window.open(waUrl, "_blank");
      setTimeout(() => setActiveTabModal(null), 800);
      return;
    }

    // Silent Background API Send (<0.3s) - 0 Tabs, 0 Popups!
    const dispatchOperationId = (typeof crypto !== "undefined" && crypto.randomUUID)
      ? crypto.randomUUID()
      : "disp-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7);

    setDispatchStatusMsg(`Sending driver request (${etaInfo.etaText})... ⏳`);
    try {
      const res = await fetch(`${DRIVER_DISPATCH_API_BASE}/api/pos/dispatch-driver`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: lastCompletedOrder.id,
          etaMinutes: etaMinutes || "15",
          messageText: msg,
          phone: cleanPhone,
          dispatch_operation_id: dispatchOperationId
        })
      });
      const data = await res.json();
      setDispatchStatusMsg(`Driver Requested (${etaInfo.etaText})! ✓`);
    } catch (err) {
      setDispatchStatusMsg(`Request Sent (${etaInfo.etaText}) ✓`);
    }
    // Auto-close after 1.2s so staff sees the confirmation tick
    setTimeout(() => {
      setDispatchStatusMsg("");
      setActiveTabModal(null);
    }, 1200);
  };

  const handleReprintOrder = async (order) => {
    let rawItems = (order.items && order.items.length > 0)
      ? order.items
      : (order.pos_order_items && order.pos_order_items.length > 0 ? order.pos_order_items : []);

    if (rawItems.length === 0 && order.id) {
      try {
        const { data: dbItems } = await supabase
          .from('pos_order_items')
          .select('*')
          .eq('order_id', order.id);
        if (dbItems && dbItems.length > 0) rawItems = dbItems;
      } catch {}
    }

    const orderData = {
      id: order.id,
      is_reprint: true,
      title: '*** REPRINTED RECEIPT ***',
      concept_id: order.concept_id || workspaceState.activeConcept?.id,
      invoice_number: order.invoice_number,
      invoice_series: order.invoice_series,
      order_source: order.order_source || "POS",
      order_type: order.order_type || "pickup",
      payment_method: order.payment_method || "Cash",
      table_label: order.table_label || order.table_code || undefined,
      table_code: order.table_code || order.table_label || undefined,
      guest_count: order.guest_count || 1,
      waiter_name: order.waiter_name || order.cashier_name || "Staff",
      customer_name: order.customer_name || "",
      customer_phone: order.customer_phone || "",
      delivery_address: order.delivery_address || "",
      billing_type: ((order.billing_type || order.billingType) === 'company' && (order.company_name || order.companyName)) ? 'company' : 'personal',
      company_name: ((order.billing_type || order.billingType) === 'company' && (order.company_name || order.companyName)) ? (order.company_name || order.companyName) : undefined,
      company_mof: ((order.billing_type || order.billingType) === 'company' && (order.company_name || order.companyName)) ? (order.company_mof || order.companyMof || undefined) : undefined,
      company_address: ((order.billing_type || order.billingType) === 'company' && (order.company_name || order.companyName)) ? (order.company_address || order.companyAddress || undefined) : undefined,
      subtotal_amount: order.subtotal_amount || order.subtotal || 0,
      delivery_fee: Number(order.delivery_fee ?? order.deliveryFee ?? 0) || 0,
      discount_amount: order.discount_amount || order.discountAmount || 0,
      vat_amount: order.vat_amount || 0,
      total_amount: order.total_amount || 0,
      printRequestId: `reprint_${Date.now()}`,
      items: rawItems.map((i) => {
        const rawCusts = Array.isArray(i.customizations_json)
          ? i.customizations_json
          : i.customizations
          ? Array.isArray(i.customizations)
            ? i.customizations.map((c) => (typeof c === "string" ? { name: c } : c))
            : [{ name: String(i.customizations) }]
          : [];
        // On customer reprint: omit 0-value modifiers (choices, removals, free add-ons)
        const paidAddons = (Array.isArray(rawCusts) ? rawCusts : []).filter((c: any) =>
          typeof c === 'object' && c !== null && Number(c.price || c.unit_price || 0) > 0
        );

        const printCustomizationLines = paidAddons.map((a: any) => {
          const aName = a.name || a.ingredient || 'Add-on';
          const aPrice = Number(a.price || a.unit_price || 0);
          return `+ ${aName} (+$${aPrice.toFixed(2)})`;
        });

        const itemNote = i.comment || i.note || "";
        return {
          qty: i.quantity || i.qty || 1,
          name: i.product_name || i.name || "Item",
          unit_price: i.unit_price || 0,
          selectedCustomizations: paidAddons,
          customizations: paidAddons,
          addons: paidAddons.map((a: any) => a.name || a.ingredient || ''),
          removals: [],
          customizations_print_text: printCustomizationLines.length > 0 ? printCustomizationLines : (itemNote ? [itemNote] : []),
          note: itemNote
        };
      }),
      created_at: order.created_at || new Date().toISOString()
    };
    handlePrint(orderData);
    setLastCompletedOrder(orderData);
    setReprintSuccessMsg(`Order #${order.id} sent to thermal printer! 🖨️`);
  };

  if (loading) {
    return (
      <div className="h-screen bg-[#F5F6F4] text-slate-800 flex items-center justify-center font-bold text-lg">
        <div className="flex flex-col items-center gap-3">
          <span className="w-10 h-10 border-4 border-pos-primary border-t-transparent rounded-full animate-spin"></span>
          <span>Loading Neo Beirut...</span>
        </div>
      </div>
    );
  }

  if (initialLoadError && products.length === 0) {
    return (
      <div className="h-screen bg-[#F5F6F4] text-slate-800 flex items-center justify-center font-bold text-lg">
        <div className="flex flex-col items-center gap-4 max-w-md text-center p-6 bg-white border border-slate-200 rounded-2xl shadow-xl">
          <span className="text-4xl">⚠️</span>
          <h2 className="text-xl font-black text-rose-600">Connection Error</h2>
          <p className="text-sm font-normal text-slate-600">
            {initialLoadError}
          </p>
          <div className="flex items-center gap-3 mt-2">
            <button
              onClick={() => {
                setLoading(true);
                setInitialLoadError(null);
                fetchProducts();
                fetchOrdersQueue();
                fetchBranchStatusAndPrompt();
              }}
              className="px-5 py-3 bg-pos-primary hover:bg-pos-primary-hover text-white font-bold rounded-xl shadow-md transition active:scale-95"
            >
              🔄 Retry Connection
            </button>
            <button
              onClick={() => {
                window.location.reload();
              }}
              className="px-5 py-3 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-bold rounded-xl shadow-xs transition active:scale-95"
            >
              🔁 Reload Page
            </button>
          </div>
        </div>
      </div>
    );
  }

  const realtimeStatus = getRealtimeBranchStatusInfo(branchStatus, posOperationalStatus, posClosureReason);

  return (
    <div
      style={autoFitContainerStyle}
      className="flex flex-col bg-[#F5F6F4] text-[#242B28] font-sans overflow-hidden select-none w-full"
    >
      {!isShiftOpen && (
        <div className="bg-rose-950 border-b border-rose-500/50 px-4 py-2 flex items-center justify-between gap-2 z-30 flex-shrink-0 text-white">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-base shrink-0">🔒</span>
            <span className="text-xs font-black text-rose-200 tracking-wide uppercase truncate">
              Shift is Closed — POS ordering, billing, and invoicing are disabled.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsSecurityModalOpen(true)}
              className="px-3 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border border-amber-400/50 rounded-lg text-xs font-black shadow transition active:scale-95 cursor-pointer flex items-center gap-1.5"
              title="Switch user or log out"
            >
              <span>👤</span>
              <span>Switch User / Log Out</span>
            </button>
            <button
              type="button"
              onClick={() => setIsOpenShiftModalOpen(true)}
              className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-black shadow transition active:scale-95 cursor-pointer flex items-center gap-1.5"
            >
              <span>🔑</span>
              <span>Open Shift</span>
            </button>
          </div>
        </div>
      )}
      {/* UNIFIED TOP POS HEADER: EXACT SAME ACROSS SELL, TABLES, AND ORDERS */}
      <div className="flex items-stretch border-b border-[#E0E3DF] flex-shrink-0 bg-white w-full overflow-hidden">
        {/* LEFT SECTION (65% Width) */}
        <div className={`${isPortrait ? 'w-[56%]' : 'w-[65%]'} min-w-0 px-1.5 sm:px-2 py-1 sm:py-1.5 bg-white border-r border-[#E0E3DF] flex items-center justify-between gap-1 sm:gap-1.5 min-h-[44px] sm:min-h-[48px] overflow-hidden`}>
          {/* LEFT: Concept Switcher THEN Prominently Highlighted Main Menu Breadcrumb */}
          <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar min-w-0">
            {/* Concept Workspace Switcher (Positioned on the FAR LEFT before Main Menu) */}
            <ConceptWorkspaceSwitcher
              workspaceState={workspaceState}
              cartItemCount={ticketItems.length}
              draftCartCounts={Object.fromEntries(
                Object.entries(conceptDraftCarts).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])
              )}
              canSwitchConcepts={isAdmin || Boolean(user?.can_switch_concepts) || Boolean(activeCashier?.can_switch_concepts) || hasPosPermission(activeCashier || user, 'switch_pos_concept')}
              cashierName={activeCashier?.name || user?.name || ''}
              onWorkspaceChanged={handleWorkspaceChanged}
              onClearCartRequest={() => { setTicketItems([]); resetScheduledOrderState(); }}
            />

            {/* Breadcrumb Navigation with Prominently Highlighted Main Menu */}
            {posActiveView === 'sell' ? (
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    const root = posScreens.find(s => s.isRoot) || posScreens[0];
                    if (root) {
                      setScreenStack([]);
                      setCurrentScreenId(root.id);
                    }
                  }}
                  className={`px-2 sm:px-2.5 py-1 rounded-xl text-xs font-black transition-all flex items-center gap-1 cursor-pointer shadow-sm active:scale-95 shrink-0 ${
                    activePosScreen?.isRoot
                      ? 'bg-[#1e5c4f] text-white shadow-md ring-2 ring-[#1e5c4f]/30'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-[#1e5c4f] border border-emerald-300'
                  }`}
                  title="Return to Main Menu Root"
                >
                  <span>📋</span>
                  <span className="hidden xl:inline">Main Menu</span>
                  <span className="xl:hidden">Menu</span>
                </button>
                {activePosScreen && !activePosScreen.isRoot && (
                  <>
                    <span className="text-slate-400 font-bold">/</span>
                    <span className="px-1.5 py-1 rounded-xl bg-slate-100 border border-slate-300 text-slate-900 font-black text-xs shadow-xs truncate max-w-[100px] xl:max-w-[130px]">
                      {activePosScreen.name}
                    </span>
                  </>
                )}
              </div>
            ) : posActiveView === 'tables' ? (
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setPosActiveView('sell')}
                  className="px-2 sm:px-2.5 py-1 rounded-xl text-xs font-black bg-emerald-50 hover:bg-emerald-100 text-[#1e5c4f] border border-emerald-300 transition-all flex items-center gap-1 cursor-pointer shadow-sm active:scale-95 shrink-0"
                >
                  <span>📋</span>
                  <span className="hidden xl:inline">Main Menu</span>
                  <span className="xl:hidden">Menu</span>
                </button>
                <span className="text-slate-400 font-bold">/</span>
                <span className="px-1.5 py-1 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 font-black text-xs shadow-xs truncate">
                  Tables
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setPosActiveView('sell')}
                  className="px-2 sm:px-2.5 py-1 rounded-xl text-xs font-black bg-emerald-50 hover:bg-emerald-100 text-[#1e5c4f] border border-emerald-300 transition-all flex items-center gap-1 cursor-pointer shadow-sm active:scale-95 shrink-0"
                >
                  <span>📋</span>
                  <span className="hidden xl:inline">Main Menu</span>
                  <span className="xl:hidden">Menu</span>
                </button>
                <span className="text-slate-400 font-bold">/</span>
                <span className="px-1.5 py-1 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 font-black text-xs shadow-xs truncate">
                  Orders
                </span>
              </div>
            )}
          </div>

          {/* RIGHT TOOLS IN 65% SECTION */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => { window.location.hash = `#/pos-screens?concept=${workspaceState.activeConcept.id}`; }}
                className="px-1.5 sm:px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-800 hover:text-slate-950 text-xs font-bold border border-slate-300 flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-xs shrink-0"
                title={`Open Touch Screens Layout Builder for ${workspaceState.activeConcept.name}`}
              >
                <span>🎛️</span>
                <span className="hidden 2xl:inline">Edit Screens</span>
                <span className="hidden lg:inline 2xl:hidden">Screens</span>
              </button>
            )}

            {/* Magnifier: Full Menu Product Search with Touch Keyboard */}
            <button
              type="button"
              onClick={() => setIsProductSearchModalOpen(true)}
              className="flex items-center gap-1 px-2 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#1e5c4f] border border-emerald-300 text-xs font-black transition active:scale-95 cursor-pointer shadow-xs shrink-0"
              title="Search entire menu products (Touch Keyboard & Catalog Search) [Ctrl+K or /]"
            >
              <Search className="w-3.5 h-3.5 text-[#1e5c4f]" />
              <span className="hidden lg:inline">Search</span>
            </button>

            <button
              type="button"
              onClick={() => setIs86ModalOpen(true)}
              className="px-1.5 sm:px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-800 hover:text-slate-950 text-xs font-bold border border-slate-300 flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-xs shrink-0"
              title="View Daily 86 Missing Items"
            >
              <span>🚫</span>
              <span className="hidden xl:inline">86 Items</span>
              <span className="xl:hidden">86</span>
              {combined86Items.length > 0 && (
                <span className="px-1 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none">
                  {combined86Items.length}
                </span>
              )}
            </button>

            {heldShiftsCount > 0 && (
              <button
                type="button"
                onClick={() => setIsManagerHeldShiftsModalOpen(true)}
                className="flex items-center gap-1 px-2 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold transition active:scale-95 cursor-pointer shadow-xs animate-pulse shrink-0"
                title="Manager Audit: Shifts on hold waiting for formal reconciliation"
              >
                <span>⏸️</span>
                <span className="hidden xl:inline">{heldShiftsCount} Held Shift{heldShiftsCount > 1 ? 's' : ''}</span>
                <span className="xl:hidden">{heldShiftsCount}</span>
              </button>
            )}

            {/* Store Operational Status Control Pill (Only for OVRLOAD online store - excluded from NÉO) */}
            {workspaceState.activeConcept?.code === 'OVRLOAD' && (
              <button
                type="button"
                onClick={() => {
                  fetchBranchStatusAndPrompt();
                  setShowBranchStatusModal(true);
                }}
                className={`flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-black transition active:scale-95 cursor-pointer shadow-xs shrink-0 border ${
                  posOperationalStatus === "closed_hour"
                    ? "bg-amber-100 hover:bg-amber-200 border-amber-400 text-amber-950 animate-pulse"
                    : posOperationalStatus === "closed" || posOperationalStatus === "closed_today"
                    ? "bg-rose-100 hover:bg-rose-200 border-rose-300 text-rose-900"
                    : "bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-800"
                }`}
                title={`Online Store Status (${workspaceState.activeConcept.name}): ${posOperationalStatus} - Click to pause orders (Hold) or close store`}
              >
                {posOperationalStatus === "closed_hour" ? (
                  <>
                    <span className="text-amber-600">⏳</span>
                    <span className="hidden xl:inline">Store: On Hold (60m)</span>
                    <span className="xl:hidden">Hold 60m</span>
                  </>
                ) : posOperationalStatus === "closed" || posOperationalStatus === "closed_today" ? (
                  <>
                    <span className="text-rose-600">🔴</span>
                    <span className="hidden xl:inline">Store: Closed</span>
                    <span className="xl:hidden">Closed</span>
                  </>
                ) : (
                  <>
                    <span className="text-emerald-600">🟢</span>
                    <span className="hidden xl:inline">Store: Open</span>
                    <span className="xl:hidden">Open</span>
                  </>
                )}
              </button>
            )}

            {/* Quick Delivery POS Navigation Shortcuts (Held Orders & Staff Switch / Logout) */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTabModal("held")}
                className="px-1.5 sm:px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition flex items-center gap-1 border border-slate-300 cursor-pointer shadow-xs active:scale-95"
                title="Held Orders Queue"
              >
                <span>⏸️</span>
                <span className="hidden lg:inline">Held</span>
                {heldOrders.length > 0 && (
                  <span className="px-1 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-black">
                    {heldOrders.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setIsSecurityModalOpen(true)}
                className="px-1.5 sm:px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-xl text-xs font-black transition flex items-center gap-1 border border-amber-300 cursor-pointer shadow-xs active:scale-95"
                title={`Switch Staff or Log Out (${activeCashier?.name || user?.name || 'User'})`}
              >
                <span>👤</span>
                <span className="hidden xl:inline max-w-[90px] truncate">{activeCashier?.name || user?.name || 'User'}</span>
              </button>
              <FullscreenToggleButton
                compact
                className="px-1.5 sm:px-2 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-950 border border-slate-300 text-xs font-bold flex items-center justify-center cursor-pointer transition shadow-xs active:scale-95"
              />
            </div>

            {/* Background Sync Pill */}
            {backgroundSyncCount > 0 && (
              <div className="flex items-center gap-1 px-1.5 py-1 rounded-xl bg-amber-50 border border-amber-300 text-xs font-black text-amber-800 shadow-xs shrink-0 animate-pulse" title="Background transactions syncing to server">
                <span>☁️</span>
                <span>{backgroundSyncCount}</span>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT SECTION: PRIMARY POS MODE BUTTONS (Aligned exactly with Cart Column 35% / 44%) */}
        <div className={`${isPortrait ? 'w-[44%]' : 'w-[35%]'} min-w-0 p-1.5 bg-white flex items-center min-h-[44px] sm:min-h-[48px] border-l border-[#E0E3DF] flex-shrink-0`}>
          <div className="grid grid-cols-3 gap-1 sm:gap-1.5 w-full min-w-0">
            {isRestaurantMode && (
              <button
                type="button"
                onClick={handleNavigateToTables}
                style={{
                  backgroundColor: posActiveView === 'tables' ? primaryColor : '#F5F6F4',
                  color: posActiveView === 'tables' ? primaryText : '#242B28'
                }}
                className={`h-9 sm:h-10 px-1 sm:px-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-95 shadow-sm border border-[#E0E3DF] min-w-0 ${
                  posActiveView === 'tables'
                    ? 'shadow-md ring-1 ring-[#1e5c4f]/30'
                    : 'hover:bg-slate-200'
                }`}
                title="Open Floor Plan & Tables"
              >
                <span className="text-sm shrink-0">🪑</span>
                <span className="truncate">Tables</span>
                {effectiveActiveTablesCount > 0 && (
                  <span className={`ml-0.5 min-w-[16px] h-[16px] px-1 rounded text-[10px] font-black flex items-center justify-center leading-none shrink-0 ${
                    posActiveView === 'tables' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900 border border-amber-300'
                  }`}>
                    {effectiveActiveTablesCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (posActiveView === 'sell' && activeTableContext) {
                  handleCloseTableAndSell();
                } else {
                  setPosActiveView('sell');
                }
              }}
              style={{
                backgroundColor: posActiveView === 'sell' ? primaryColor : '#F5F6F4',
                color: posActiveView === 'sell' ? primaryText : '#242B28'
              }}
              className={`h-9 sm:h-10 px-1 sm:px-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-95 shadow-sm border border-[#E0E3DF] min-w-0 ${
                posActiveView === 'sell'
                  ? 'shadow-md ring-1 ring-[#1e5c4f]/30'
                  : 'hover:bg-slate-200'
              }`}
              title={activeTableContext ? "Close table and start new sale" : "Sell Register"}
            >
              <span className="text-sm shrink-0">🏷️</span>
              <span className="truncate">Sell</span>
            </button>

            <button
              type="button"
              onClick={() => setPosActiveView('orders')}
              style={{
                backgroundColor: posActiveView === 'orders' ? primaryColor : '#F5F6F4',
                color: posActiveView === 'orders' ? primaryText : '#242B28'
              }}
              className={`h-9 sm:h-10 px-1 sm:px-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-95 shadow-sm border border-[#E0E3DF] min-w-0 ${
                posActiveView === 'orders'
                  ? 'shadow-md ring-1 ring-[#1e5c4f]/30'
                  : 'hover:bg-slate-200'
              }`}
              title="Orders Hub"
            >
              <span className="text-sm shrink-0">📋</span>
              <span className="truncate">Orders</span>
              <span title="Preparing orders" className="min-w-[16px] px-1 rounded bg-pos-primary text-white text-[10px] font-black shrink-0">{preparingOrderCount ?? '!'}</span>
            </button>

            {!isRestaurantMode && (
              <button
                type="button"
                onClick={() => setIsConceptCashModalOpen(true)}
                style={{
                  backgroundColor: '#F5F6F4',
                  color: '#242B28'
                }}
                className="h-9 sm:h-10 px-1 sm:px-1.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer active:scale-95 shadow-sm border border-[#E0E3DF] hover:bg-slate-200 min-w-0"
                title={`Cash Shift Management (${workspaceState.activeConcept.name})`}
              >
                <span className="text-sm shrink-0">💵</span>
                <span className="truncate">Cash</span>
                <span className={`min-w-[16px] h-[16px] px-1 rounded text-[10px] font-black flex items-center justify-center leading-none shrink-0 ${
                  isShiftOpen ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-rose-100 text-rose-800 border border-rose-300'
                }`}>
                  {isShiftOpen ? 'OPEN' : 'CLOSED'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
        {posActiveView === 'orders' ? (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-hidden">
              <OrdersHubScreen
                branchName={currentBranchName || commerceBranchLink?.flow_branch_name || user?.branch || 'Active Branch'}
                restaurantId={currentRestaurantId}
                branchId={commerceBranchLink?.external_branch_id}
                flowBranchId={commerceBranchLink?.flow_branch_id || currentBranchId}
                activeShift={activeShift}
                isShiftOpen={isShiftOpen}
                activeConceptCode={workspaceState.activeConcept?.code as any}
                onOpenShift={() => setIsOpenShiftModalOpen(true)}
                currentTerminalId={posTerminalId}
                activeCashierName={activeCashier?.name || user?.name || "Cashier"}
                onOpenOrderToTicket={(order) => {
                  const isOrderCancelled =
                    order.statusGroup === 'CANCELLED' ||
                    ['cancelled', 'canceled', 'voided'].includes(String(order.rawStatus || '').toLowerCase()) ||
                    ['cancelled', 'canceled', 'voided'].includes(String(order.rawOrder?.status || '').toLowerCase());
                  if (isOrderCancelled) {
                    alert("This order is canceled and cannot be edited or modified.");
                    return;
                  }
                  if (isOrderAlreadySettled(order.rawOrder, order)) {
                    alert("🔒 This order has already been paid and settled and cannot be edited or modified. Please create a new order for any additional items.");
                    return;
                  }
                  loadOrderToTicket(order.rawOrder, order.channel);
                  if (order.isTableOrder) {
                    const tableCode = order.tableLabel || (order.customerName ? order.customerName.replace(/^Table\s*/i, '') : '1');
                    setActiveTableContext({
                      orderId: String(order.id),
                      tableCode,
                      sessionId: order.rawOrder?.session_id || null,
                      guestCount: order.guestCount || 1,
                      waiterName: order.waiterName || (activeCashier?.name || user?.name || "Cashier"),
                      tableId: order.rawOrder?.table_id || null,
                      isNewlyCreated: false,
                      isExistingOccupied: true
                    });
                    setCustomerName(`Table ${tableCode}`);
                    setCustomerPhone("");
                    setDeliveryAddress("");
                    setSelectedCustomerId(null);
                    setSelectedCustomerAddressId(null);
                    setSelectedChannel("POS");
                    setOrderType("dine_in");
                    setEditingOrderId(order.id);
                  } else {
                    setActiveTableContext(null);
                  }
                  setPosActiveView('sell');
                }}
                onPrintBill={(order) => {
                  const staffUser = activeCashier || user;
                  if (!hasPosPermission(staffUser, 'print_bill')) {
                    alert(`⚠️ Your assigned role (${staffUser?.role || 'Staff'}) does not have permission to print customer bills.`);
                    return;
                  }
                  const isOrderCancelled =
                    order.statusGroup === 'CANCELLED' ||
                    ['cancelled', 'canceled', 'voided'].includes(String(order.rawStatus || '').toLowerCase()) ||
                    ['cancelled', 'canceled', 'voided'].includes(String(order.rawOrder?.status || '').toLowerCase());
                  if (isOrderCancelled) {
                    alert("This order is canceled and cannot be billed.");
                    return;
                  }
                  const isOrderCompleted =
                    order.statusGroup === 'COMPLETED' ||
                    ['completed', 'paid', 'closed', 'delivered'].includes(String(order.rawStatus || '').toLowerCase()) ||
                    ['completed', 'paid', 'closed', 'delivered'].includes(String(order.rawOrder?.status || '').toLowerCase());
                  if (isOrderCompleted) {
                    // Already completed: reprint as *** REPRINTED RECEIPT *** without changing status to bill_requested
                    handleReprintOrder(order.rawOrder);
                    return;
                  }
                  const tableCode = order.tableLabel || (order.customerName ? order.customerName.replace(/^Table\s*/i, '') : '1');
                  handlePrintPreCheckDoc({
                    id: String(order.rawOrder?.table_id || 'table-' + order.id),
                    branch_id: currentBranchId || '',
                    floor_area_id: '',
                    table_code: tableCode,
                    display_name: `Table ${tableCode}`,
                    capacity: order.guestCount || 2,
                    position_x: 0,
                    position_y: 0,
                    width: 7,
                    height: 7,
                    shape: 'square',
                    active: true,
                    sort_order: 0,
                    commerce_order_id: Number(order.id),
                    current_session_id: order.rawOrder?.session_id || null,
                    assigned_waiter: order.waiterName || (activeCashier?.name || user?.name || "Cashier"),
                    guest_count: order.guestCount || 1,
                    status: 'bill_requested'
                  });
                }}
                getFireState={order => {
                  const tableCode = order.tableLabel || order.customerName?.replace(/^Table\s*/i, '') || '';
                  const key = tableFireKey(/^\d+$/.test(String(order.id)) ? order.id : null, tableCode);
                  const holds = countHeldCourses(order.rawOrder?.items || order.rawOrder?.pos_order_items || order.items || []);
                  const fired = tableFireCounts[key] || 0;
                  return { holds, fired, busy: firingTableKey === key, canFire: holds > fired && !firingTableKey && /^\d+$/.test(String(order.id)) };
                }}
                onFireOrder={order => handleKitchenFireChit({
                  orderId: Number(order.id), tableCode: order.tableLabel || order.customerName?.replace(/^Table\s*/i, '') || '',
                  items: order.rawOrder?.items || order.rawOrder?.pos_order_items || order.items || [], waiterName: order.waiterName
                })}
                onReprint={(order) => {
                  handleReprintOrder(order.rawOrder);
                }}
                onRequestVoid={(order) => {
                  handleDirectVoidOrder(order);
                }}
                onSettleOrder={(order) => {
                  const isOrderCancelled =
                    order.statusGroup === 'CANCELLED' ||
                    ['cancelled', 'canceled', 'voided'].includes(String(order.rawStatus || '').toLowerCase()) ||
                    ['cancelled', 'canceled', 'voided'].includes(String(order.rawOrder?.status || '').toLowerCase());
                  if (isOrderCancelled) {
                    alert("This order is canceled and cannot be settled.");
                    return;
                  }
                  if (isOrderAlreadySettled(order.rawOrder, order)) {
                    alert("🔒 This order has already been paid and settled and cannot be settled again.");
                    return;
                  }
                  if (!isShiftOpen) {
                    setIsOpenShiftModalOpen(true);
                    return;
                  }

                  const staffUser = activeCashier || user;
                  const canCollect = !isRestaurantMode || hasPosPermission(staffUser, 'settle_table') || hasPosPermission(staffUser, 'collect_payment');

                  const proceedSettleOrder = () => {
                    // Load the order into the ticket (same as opening in ticket)
                    loadOrderToTicket(order.rawOrder, order.channel);
                    if (order.isTableOrder) {
                      const tableCode = order.tableLabel || (order.customerName ? order.customerName.replace(/^Table\s*/i, '') : '1');
                      setActiveTableContext({
                        orderId: String(order.id),
                        tableCode,
                        sessionId: order.rawOrder?.session_id || null,
                        guestCount: order.guestCount || 1,
                        waiterName: order.waiterName || (activeCashier?.name || user?.name || "Cashier"),
                        tableId: order.rawOrder?.table_id || null,
                        isNewlyCreated: false,
                        isExistingOccupied: true
                      });
                      setCustomerName(`Table ${tableCode}`);
                      setOrderType("dine_in");
                      setEditingOrderId(order.id);
                    } else {
                      setActiveTableContext(null);
                    }
                    // Switch to Sell view and open the payment modal
                    setPosActiveView('sell');
                    // Small delay to ensure state is set before modal opens
                    setTimeout(() => setIsTerminalPaymentModalOpen(true), 50);
                  };

                  if (canCollect) {
                    proceedSettleOrder();
                  } else {
                    setSupervisorAuthRequest({
                      actionKey: 'collect_payment',
                      actionTitle: `Collect Payment for Order #${order.id}`,
                      orderId: order.id,
                      tableNumber: order.tableLabel || null,
                      requireReason: false,
                      onAuthorized: async () => {
                        proceedSettleOrder();
                      }
                    });
                  }
                }}
              />
            </div>
          </div>
        ) : posActiveView === 'tables' ? (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-hidden">
              <TablesScreen
                canOpenNewTables={isShiftOpen && !isOverdueShift && hasPosPermission(activeCashier || user, 'open_table')}
                canViewReservations={hasPosPermission(activeCashier || user, 'view_reservations')}
                canCreateReservation={hasPosPermission(activeCashier || user, 'create_reservation')}
                canManageReservations={hasPosPermission(activeCashier || user, 'manage_reservations')}
                canSeatReservation={hasPosPermission(activeCashier || user, 'seat_reservation')}
                canCancelReservation={hasPosPermission(activeCashier || user, 'cancel_reservation')}
                canOverrideReservationCapacity={hasPosPermission(activeCashier || user, 'override_reservation_capacity')}
                isShiftOpen={isShiftOpen}
                onOpenShift={() => setIsOpenShiftModalOpen(true)}
                branchId={currentBranchId || commerceBranchLink?.flow_branch_id || branchCapabilities?.branchId || ''}
                branchName={currentBranchName}
                restaurantId={currentRestaurantId}
                externalBranchId={String(commerceBranchLink?.external_branch_id || "1")}
                cashierName={activeCashier?.name || user?.name || "Cashier"}
                initialTableCode={activeTableContext?.tableCode || null}
                initialTables={branchFloorTables}
                onOpenTablesCountChange={setOpenTablesCount}
                isTableAdmin={isTableAdmin}
                getFireState={order => {
                  const tableCode = order.tableLabel || order.customerName?.replace(/^Table\s*/i, '') || '';
                  const key = tableFireKey(/^\d+$/.test(String(order.id)) ? order.id : null, tableCode);
                  const holds = countHeldCourses(order.rawOrder?.items || order.rawOrder?.pos_order_items || order.items || []);
                  const fired = tableFireCounts[key] || 0;
                  return { holds, fired, busy: firingTableKey === key, canFire: holds > fired && !firingTableKey && /^\d+$/.test(String(order.id)) };
                }}
                onFireOrder={order => handleKitchenFireChit({
                  orderId: Number(order.id), tableCode: order.tableLabel || order.customerName?.replace(/^Table\s*/i, '') || '',
                  items: order.rawOrder?.items || order.rawOrder?.pos_order_items || order.items || [], waiterName: order.waiterName
                })}
                onOpenOrderInCart={async (orderId, tableCode, sessionId, guestCount, waiterName, tableId, isNewlyCreated) => {
                  const request = ++tableEditorRequest.current;
                  setTicketItems([]);
                  // Switch view to sell INSTANTLY for immediate tactile response
                  setActiveTableContext({
                    orderId: orderId || null,
                    tableCode,
                    sessionId: sessionId || null,
                    guestCount: guestCount || 1,
                    waiterName: waiterName || "Cashier",
                    tableId: tableId || null,
                    isNewlyCreated: Boolean(isNewlyCreated),
                    isExistingOccupied: Boolean(orderId)
                  });
                  setCustomerName(`Table ${tableCode}`);
                  setCustomerPhone("");
                  setDeliveryAddress("");
                  setSelectedCustomerId(null);
                  setSelectedCustomerAddressId(null);
                  setSelectedChannel("POS");
                  setOrderType("dine_in");
                  setEditingOrderId(orderId || null);
                  setEditingOrderVersion(null);
                  resetScheduledOrderState();
                  setPosActiveView('sell');

                  try {
                    const ord = await fetchOrderWithItems(orderId, tableCode, currentRestaurantId);
                    if (ord && request === tableEditorRequest.current) {
                      loadOrderToTicket(ord, "POS");
                      const ordWaiter = (ord.waiter_name || ord.waiter_reference || '').trim();
                      if (ord.id || ordWaiter) {
                        if (ord.id) setEditingOrderId(ord.id);
                        setActiveTableContext(prev => prev ? {
                          ...prev,
                          orderId: ord.id || prev.orderId,
                          isExistingOccupied: Boolean(ord.id || prev.isExistingOccupied),
                          waiterName: (ordWaiter && !['cashier', 'staff', 'unassigned', 'waiter'].includes(ordWaiter.toLowerCase()))
                            ? ordWaiter
                            : prev.waiterName
                        } : null);
                      }
                    } else if (!ord && activeTableContext?.tableCode !== tableCode) {
                      // Fresh different table: initialize empty ticket
                      setTicketItems([]);
                    }
                  } catch (e) {
                    console.error("Failed to load table order into ticket:", e);
                  }
                }}
                activeShift={activeShift}
                onPrintPreCheckDoc={handlePrintPreCheckDoc}
                onSettleTable={(hasPosPermission(activeCashier || user, 'settle_table') || hasPosPermission(activeCashier || user, 'collect_payment')) ? async (table, order) => {
                  if (!isShiftOpen) {
                    setIsOpenShiftModalOpen(true);
                    return;
                  }

                  const staffUser = activeCashier || user;
                  const canCollect = hasPosPermission(staffUser, 'collect_payment') || hasPosPermission(staffUser, 'settle_table');

                  const proceedSettleTable = async () => {
                    const targetOrderId = order?.id ? Number(order.id) : (table.commerce_order_id ? Number(table.commerce_order_id) : null);
                    const tableCode = table.table_code || (order?.tableLabel) || "1";
                    setActiveTableContext({
                      orderId: targetOrderId ? String(targetOrderId) : null,
                      tableCode,
                      sessionId: table.current_session_id || order?.rawOrder?.session_id || null,
                      guestCount: table.guest_count || order?.guestCount || 1,
                      waiterName: table.assigned_waiter || order?.waiterName || "Cashier",
                      tableId: table.id,
                      isNewlyCreated: false,
                      isExistingOccupied: true
                    });
                    setCustomerName(`Table ${tableCode}`);
                    setOrderType("dine_in");
                    setEditingOrderId(targetOrderId);
                    try {
                      const ord = await fetchOrderWithItems(targetOrderId, tableCode, currentRestaurantId);
                      if (ord) {
                        loadOrderToTicket(ord, "POS");
                        if (ord.id) setEditingOrderId(ord.id);
                      }
                    } catch (e) {
                      console.error("Failed to load order for settling:", e);
                    }
                    setPosActiveView('sell');
                    setIsTerminalPaymentModalOpen(true);
                  };

                  if (canCollect) {
                    await proceedSettleTable();
                  } else {
                    setSupervisorAuthRequest({
                      actionKey: 'collect_payment',
                      actionTitle: `Settle Table ${table.table_code}`,
                      tableNumber: table.table_code,
                      orderId: order?.id || table.commerce_order_id || null,
                      requireReason: false,
                      onAuthorized: async () => {
                        await proceedSettleTable();
                      }
                    });
                  }
                } : undefined}
              />
            </div>
          </div>
        ) : posActiveView === 'kds' ? (
          <div className="flex-1 flex flex-col overflow-hidden bg-[#0a0d14]">
            <KdsScreen
              branchId={currentBranchId || commerceBranchLink?.flow_branch_id}
              onExit={() => setPosActiveView('sell')}
            />
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden min-h-0 relative">
            {/* SHIFT CLOSED OVERLAY — blocks all sell actions when no active shift */}
            {!isShiftOpen && (
              <div className="absolute inset-0 z-30 bg-[#0C0F17]/90 backdrop-blur-sm flex flex-col items-center justify-center gap-5 select-none p-4">
                <div className="text-6xl">🔒</div>
                <div className="text-center space-y-1">
                  <p className="text-xl font-black text-white">Shift is Closed</p>
                  <p className="text-sm text-gray-400">Open a shift to start selling</p>
                  <p className="text-xs text-gray-400 pt-1">
                    Signed in as <span className="text-white font-bold">{activeCashier?.name || user?.name || 'Staff'}</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsOpenShiftModalOpen(true)}
                    className="px-8 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm rounded-xl shadow-lg shadow-emerald-950/60 transition active:scale-95 cursor-pointer"
                  >
                    ▶ Open Shift
                  </button>
                  <button
                    type="button"
                    onClick={handleQuickLock}
                    className="px-5 py-3 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/50 font-black text-sm rounded-xl shadow-lg transition active:scale-95 cursor-pointer"
                  >
                    🔄 Switch User
                  </button>
                  <button
                    type="button"
                    onClick={handleTerminalLogout}
                    className="px-5 py-3 bg-rose-600/20 hover:bg-rose-600/35 text-rose-200 border border-rose-400/50 font-black text-sm rounded-xl shadow-lg transition active:scale-95 cursor-pointer"
                  >
                    🚪 Log Out
                  </button>
                </div>
              </div>
            )}
            {/* MAIN WORKSPACE: MATRIX ON LEFT & CART ON RIGHT */}
            <div className="flex-1 flex overflow-hidden min-h-0 bg-[#F5F6F4]">
              {/* LEFT AREA (65% Width): Categories Bar + Product Grid */}
              <div className={`${isPortrait ? 'w-[56%]' : 'w-[65%]'} min-w-0 flex flex-col h-full overflow-hidden border-r border-[#E0E3DF] bg-[#F5F6F4]`}>
              {/* FLOW UPSELL RECOMMENDATIONS */}
              <UpsellRecommendationBar
                upsells={activeUpsells}
                onSelectProduct={handleQuickAddProduct}
                isProduct86d={isProduct86d}
              />

              {/* POS SCREEN MATRIX NAVIGATION & TILES */}
              <div className="flex-1 flex flex-col overflow-hidden min-h-0 bg-[#F5F6F4]">


                {/* TOUCH SCREEN BUTTONS GRID: Pure Product Names Only with Dynamic 4-7 cols x 5-7 rows */}
                <div className="flex-1 overflow-y-auto min-h-0 p-2 sm:p-2.5 flex flex-col">
                  {(!activePosScreen || !activePosScreen.buttons || activePosScreen.buttons.length === 0) ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-8 border-2 border-dashed border-[#222838] rounded-3xl my-auto">
                      <p className="text-slate-400 font-bold text-sm">No buttons configured on this screen.</p>
                      <button
                        type="button"
                        onClick={async () => {
                          const defaultScreens = (await import("../pos/services/posScreenService")).generateDefaultScreens(categories, products);
                          setPosScreens(defaultScreens);
                          savePosScreens(currentRestaurantId, defaultScreens);
                          const root = defaultScreens.find(s => s.isRoot) || defaultScreens[0];
                          if (root) setCurrentScreenId(root.id);
                        }}
                        className="mt-3 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition active:scale-95 cursor-pointer shadow-lg shadow-amber-500/20"
                      >
                        Rebuild From Menu Catalog
                      </button>
                    </div>
                  ) : (() => {
                    const actualRows = Math.max(1, Math.ceil(activePosScreen.buttons.length / activeGridConfig.cols));
                    const fitAllRowsInViewport = actualRows <= 7;
                    const rowsTrackCount = Math.max(actualRows, Math.min(activeGridConfig.rows, 6));
                    return (
                    <div
                      className={`w-full ${fitAllRowsInViewport ? 'flex-1 min-h-0' : 'content-start'}`}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: `repeat(${activeGridConfig.cols}, minmax(0, 1fr))`,
                        ...(fitAllRowsInViewport
                          ? { gridTemplateRows: `repeat(${rowsTrackCount}, minmax(0, 1fr))` }
                          : { gridAutoRows: 'minmax(52px, 72px)' }),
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
                        const isUnavailable = !isSubscreen && (
                          !matchingProduct ||
                          matchingProduct.is_active === false ||
                          ['deleted', 'archived', 'unavailable', 'unavailable today', 'out_of_stock'].includes(String(matchingProduct.status || '').toLowerCase()) ||
                          (matchingProduct ? isProduct86d(matchingProduct) : false)
                        );
                        const isDisabled = (!isShiftOpen && !isSubscreen) || isUnavailable;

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
                            className={`${fitAllRowsInViewport ? 'h-full' : 'min-h-[52px]'} ${activeGridDensity.minHeight} max-h-[110px] ${activeGridDensity.padding} rounded-2xl border flex flex-col items-center justify-center text-center shadow-xs transition-all active:scale-95 cursor-pointer relative overflow-hidden group select-none ${
                              isDisabled
                                ? `bg-slate-100 ${isUnavailable ? 'border-dashed border-rose-300' : 'border-slate-200'} opacity-40 cursor-not-allowed text-slate-400`
                                : `${colorTheme.bg} ${colorTheme.border} ${colorTheme.hover} ${colorTheme.text || 'text-slate-800'} hover:shadow-md hover:scale-[1.01]`
                            }`}
                          >
                            {/* PURE BUTTON NAME ONLY */}
                            <span className={`font-black ${activeGridDensity.fontSize} leading-tight tracking-wide line-clamp-3 break-words w-full ${isUnavailable ? 'line-through text-slate-400' : (colorTheme.text || 'text-slate-800')}`}>
                              {btn.label}
                            </span>
                            {isUnavailable && (
                              <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 mt-0.5">
                                Unavailable
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    );
                  })()}
                </div>

                {/* 6 ACTION BUTTONS DOCK (EMBEDDED IN LEFT 65% PANEL) */}
                <div className="h-[44px] sm:h-[48px] bg-white border-t-2 border-[#E0E3DF] px-1 sm:px-1.5 py-1 flex items-center gap-1 flex-shrink-0 z-20 shadow-md overflow-hidden">
                  {/* 0 - Quick User Switch / Lock / Log Out */}
                  <button
                    type="button"
                    onClick={() => setIsSecurityModalOpen(true)}
                    className="h-full px-2 rounded-xl bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-900 font-black text-xs xl:text-sm tracking-wide flex items-center justify-center gap-1 border border-amber-300 shadow-sm transition cursor-pointer shrink-0"
                    title="Switch Staff or Log Out (Shift stays open)"
                  >
                    <span className="text-sm shrink-0">👤</span>
                    <span className="hidden lg:inline">User</span>
                  </button>

                  {/* 1 - Features (Protected by POS Permission: access_features) */}
                  {hasPosPermission(activeCashier || user, 'access_features') && (
                    <button
                      type="button"
                      onClick={() => setIsFeaturesModalOpen(true)}
                      className="flex-1 min-w-0 h-full rounded-xl bg-[#F5F6F4] hover:bg-slate-200 active:scale-98 text-[#242B28] font-black text-xs xl:text-sm tracking-wide flex items-center justify-center gap-1 border border-[#E0E3DF] shadow-sm transition cursor-pointer px-1"
                      title="Open POS Features: History, Store Control, Shift, Tables, Orders"
                    >
                      <span className="text-sm shrink-0">⚙️</span>
                      <span className="truncate">Features</span>
                    </button>
                  )}

                  {/* 1.5 - Divers / Open Item Button */}
                  <button
                    type="button"
                    onClick={() => handleOpenOpenItemModal()}
                    disabled={!isShiftOpen}
                    className={`flex-[0.9] min-w-0 h-full px-1.5 rounded-xl font-black text-xs xl:text-sm tracking-wide flex items-center justify-center gap-1 border shadow-sm transition cursor-pointer ${
                      !isShiftOpen
                        ? 'bg-[#F5F6F4] text-slate-400 border-[#E0E3DF] opacity-40 cursor-not-allowed'
                        : 'bg-emerald-50 hover:bg-emerald-100 active:scale-95 text-emerald-900 border-emerald-300'
                    }`}
                    title="Add item without catalog price (Divers / Custom Amount & Qty)"
                  >
                    <span className="text-sm shrink-0">✨</span>
                    <span className="truncate">+ Divers</span>
                  </button>

                  {/* 2 - Hold (Deactivated in Sell screen; use Settle & Close to hold/schedule) */}
                  <button
                    type="button"
                    onClick={handleInsertHold}
                    disabled={ticketItems.length === 0 || isSubmitting || !isShiftOpen}
                    className={`flex-1 min-w-0 h-full rounded-xl font-black text-xs xl:text-sm tracking-wide flex items-center justify-center gap-1 border shadow-sm transition px-1 ${
                      ticketItems.length === 0 || isSubmitting || !isShiftOpen
                        ? 'bg-[#F5F6F4] text-slate-400 border-[#E0E3DF] opacity-40 cursor-not-allowed'
                        : 'bg-purple-50 hover:bg-purple-100 active:scale-98 text-purple-900 border-purple-300 cursor-pointer'
                    }`}
                    title={
                      !isShiftOpen
                        ? "Shift is closed - open shift first"
                        : activeTableContext
                        ? "Insert HOLD separator: tells kitchen to pause before next items"
                        : "Choose when to prepare this order without taking payment"
                    }
                  >
                    <span className="text-sm shrink-0">⏳</span>
                    <span className="truncate">{activeTableContext ? "Hold" : "Schedule"}</span>
                  </button>

                  {/* 3 - Fire (Only shown in Restaurant Table Service Mode) */}
                  {isRestaurantMode && (
                    <button
                      type="button"
                      onClick={() => handleKitchenFireChit()}
                      disabled={!isFireActive || !isShiftOpen}
                      className={`flex-[0.95] min-w-0 h-full rounded-xl active:scale-98 font-black text-xs xl:text-sm tracking-wide flex items-center justify-center gap-1 border shadow-sm transition px-1 ${
                        isFireActive && isShiftOpen
                          ? 'bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 text-white border-red-400 shadow-red-900/50 animate-pulse cursor-pointer'
                          : 'bg-[#F5F6F4] text-slate-400 border-[#E0E3DF] opacity-40 cursor-not-allowed'
                      }`}
                      title={
                        !isShiftOpen
                          ? "Shift is closed - open shift first"
                          : currentTableHolds === 0
                          ? "No held courses in this ticket. Insert 'Hold' between items to pace courses."
                          : isFireActive
                          ? `Fire next held course (${remainingFires} remaining)`
                          : `All held courses have been fired (${currentTableFires}/${currentTableHolds})`
                      }
                    >
                      <span className="text-sm shrink-0">🔥</span>
                      <span className="truncate">Fire {isFireActive && isShiftOpen ? `(${remainingFires})` : ''}</span>
                    </button>
                  )}

                  {/* 4 - Settle & close / Instant Aggregator Complete */}
                  <button
                    type="button"
                    onClick={() => {
                      if (!isShiftOpen) {
                        setIsOpenShiftModalOpen(true);
                        return;
                      }
                      if (isOverdueShift && !editingOrderId && !activeTableContext?.orderId) {
                        setIsOverdueModalOpen(true);
                        return;
                      }
                      if (hasStaffMealItem && !selectedStaffMealEmployee) {
                        setValidationError("⚠️ Staff Meal requires selecting an employee as customer.");
                        setIsStaffMealModalOpen(true);
                        return;
                      }
                      if (["toters", "noknok"].includes((selectedChannel || "").toLowerCase())) {
                        if (!customerName || !customerName.trim() || customerName === 'Pickup Customer') {
                          setValidationError(`⚠️ Customer name is required for ${selectedChannel} orders`);
                          return;
                        }
                        handleFinalizePayment();
                        return;
                      }

                      const staffUser = activeCashier || user;
                      if (isRestaurantMode && !hasPosPermission(staffUser, 'collect_payment')) {
                        setSupervisorAuthRequest({
                          actionKey: 'collect_payment',
                          actionTitle: `Collect Payment (${activeTableContext ? `Table ${activeTableContext.tableCode}` : 'Order'})`,
                          tableNumber: activeTableContext?.tableCode || null,
                          orderId: editingOrderId || activeTableContext?.orderId || null,
                          requireReason: false,
                          onAuthorized: async () => {
                            setIsTerminalPaymentModalOpen(true);
                          }
                        });
                        return;
                      }

                      setIsTerminalPaymentModalOpen(true);
                    }}
                    disabled={ticketItems.length === 0 || !isShiftOpen}
                    style={{ backgroundColor: primaryColor, color: primaryText }}
                    className="flex-[1.15] min-w-0 h-full rounded-xl hover:opacity-95 active:scale-98 font-black text-xs xl:text-sm tracking-wide flex items-center justify-center gap-1 border border-black/10 shadow-md transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer px-1"
                    title={!isShiftOpen ? "Shift is closed - settlement disabled" : ticketItems.length === 0 ? "Cart is empty - add items to settle" : "Collect payment and settle order / table"}
                  >
                    <span className="text-sm shrink-0">💳</span>
                    <span className="truncate">
                      {["toters", "noknok"].includes((selectedChannel || "").toLowerCase())
                        ? `${selectedChannel}`
                        : <>Settle<span className="hidden 2xl:inline"> & close</span></>}
                    </span>
                  </button>

                  {/* 5 - Place order (far right) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (!isShiftOpen) {
                        setIsOpenShiftModalOpen(true);
                        return;
                      }
                      if (hasStaffMealItem && !selectedStaffMealEmployee) {
                        setValidationError("⚠️ Staff Meal requires selecting an employee as customer.");
                        setIsStaffMealModalOpen(true);
                        return;
                      }
                      if (!validateOrder()) {
                        if (!hasStaffMealItem) {
                          alert("⚠️ Customer name is required for delivery orders.");
                        }
                        return;
                      }
                      handleHoldOrder();
                    }}
                    disabled={ticketItems.length === 0 || isSubmitting || !isShiftOpen}
                    style={{
                      backgroundColor: (ticketItems.length > 0 && !isSubmitting && isShiftOpen) ? '#E9F4ED' : '#F5F6F4',
                      color: (ticketItems.length > 0 && !isSubmitting && isShiftOpen) ? primaryColor : '#5E6964',
                      borderColor: (ticketItems.length > 0 && !isSubmitting && isShiftOpen) ? `${primaryColor}40` : '#E0E3DF'
                    }}
                    className={`flex-[1.1] min-w-0 h-full rounded-xl font-black text-xs xl:text-sm tracking-wide flex items-center justify-center gap-1 border shadow-sm transition px-1 hover:opacity-90 cursor-pointer ${
                      ticketItems.length === 0 || isSubmitting || !isShiftOpen
                        ? 'opacity-40 cursor-not-allowed'
                        : 'active:scale-98'
                    }`}
                    title={
                      !isShiftOpen
                        ? "Shift is closed - placing orders disabled"
                        : ticketItems.length === 0
                        ? "Add items to cart to place order"
                        : activeTableContext
                        ? "Place and submit order to kitchen / table"
                        : "Place and send order to kitchen"
                    }
                  >
                    <span className="text-sm shrink-0">🍽️</span>
                    <span className="truncate">{isSubmitting ? 'Placing...' : <><span className="hidden 2xl:inline">Place </span>Order</>}</span>
                  </button>
                </div>
              </div>
            </div>

        {/* RIGHT PANEL: TICKET CART & CHECKOUT (35% Width) */}
        <div className={`${isPortrait ? 'w-[44%]' : 'w-[35%]'} min-w-0 flex flex-col h-full bg-white border-l border-[#E0E3DF] overflow-hidden shadow-lg`}>
          {/* TICKET HEADER & UNIFIED SMART CHANNEL BAR */}
          <div className="px-2 sm:px-3 py-1.5 sm:py-2 border-b border-[#E0E3DF] space-y-1.5 bg-white flex-shrink-0 min-w-0">

            {/* TICKET ACTIONS & STATUS HEADER BAR */}
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                <span className="text-sm font-black uppercase text-[#242B28] tracking-wider">
                  Current Order
                </span>
                {ticketItems.filter(i => !i.isHoldSeparator && i.name !== 'HOLD').length > 0 && (
                  <span
                    style={{ backgroundColor: '#E9F4ED', color: primaryColor, borderColor: `${primaryColor}40` }}
                    className="px-2 py-0.5 text-xs font-black rounded-full border"
                  >
                    {ticketItems.filter(i => !i.isHoldSeparator && i.name !== 'HOLD').reduce((sum, item) => sum + (Number(item.qty) || 1), 0)} items
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleOpenOpenItemModal()}
                  disabled={!isShiftOpen}
                  className="px-2 py-0.5 rounded-lg text-xs font-black bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 transition-all active:scale-95 flex items-center gap-1 shadow-2xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ml-1"
                  title="Add item without catalog price (Divers / Custom Amount & Qty)"
                >
                  <span>✨</span>
                  <span>+ Divers</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {(editingOrderId || activeTableContext) && (
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    disabled={isSubmitting}
                    className="text-xs font-bold text-[#242B28] hover:bg-slate-200 bg-[#F5F6F4] px-2.5 py-1 rounded-lg border border-[#E0E3DF] disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    Cancel Edit
                  </button>
                )}
                {!activeTableContext && (ticketItems.length > 0 || customerName || customerPhone || deliveryAddress || editingOrderId) && (
                  <button
                    type="button"
                    onClick={handleResetCart}
                    disabled={isSubmitting || !isShiftOpen}
                    className={`px-2.5 py-1 rounded-lg text-xs font-extrabold transition-all active:scale-95 flex items-center gap-1 shadow-sm shrink-0 ${
                      isSubmitting || !isShiftOpen
                        ? 'bg-slate-100 text-slate-400 border border-slate-200 opacity-50 cursor-not-allowed'
                        : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 cursor-pointer'
                    }`}
                    title={!isShiftOpen ? "Shift is closed" : "Reset cart & clear ticket"}
                  >
                    🗑️ Reset Cart
                  </button>
                )}
              </div>
            </div>

            {/* Table # and Seats info — shown when a table context is active */}
            {activeTableContext && (
              <div className="flex flex-wrap items-center gap-1 min-w-0">
                <span style={{ color: primaryColor }} className="font-black text-sm flex items-center gap-1">
                  🪑 <span>{activeTableContext.tableCode ? (
                    activeTableContext.tableCode.toLowerCase().startsWith('table')
                      ? activeTableContext.tableCode
                      : `Table ${activeTableContext.tableCode.replace(/^[Tt]/, '')}`
                  ) : 'Table'}</span>
                </span>
                {activeTableContext.guestCount ? (
                  <span className="px-1.5 py-0.5 rounded bg-[#F5F6F4] text-[#242B28] text-xs font-bold border border-[#E0E3DF]">
                    {activeTableContext.guestCount} {activeTableContext.guestCount === 1 ? 'Seat' : 'Seats'}
                  </span>
                ) : null}
                {isCurrentTableBillRequested && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-xs font-black border border-amber-300 animate-pulse">
                    🧾 Bill
                  </span>
                )}
                {isReadOnlyOtherWaiterTable && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[11px] font-black border border-amber-300">
                    🔒 Read-Only ({activeTableContext.waiterName})
                  </span>
                )}
                <button
                  type="button"
                  disabled={isReadOnlyOtherWaiterTable}
                  onClick={() => {
                    if (isReadOnlyOtherWaiterTable) return;
                    setIsTransferModalOpen(true);
                  }}
                  className={`px-1.5 py-0.5 rounded-lg text-xs font-bold border flex items-center gap-0.5 transition shrink-0 ${
                    isReadOnlyOtherWaiterTable
                      ? 'bg-slate-100 text-slate-400 border-slate-200 opacity-50 cursor-not-allowed'
                      : 'bg-sky-50 hover:bg-sky-100 text-sky-900 border-sky-300 active:scale-95 cursor-pointer'
                  }`}
                  title={isReadOnlyOtherWaiterTable ? `Only ${activeTableContext.waiterName} or a manager can transfer this table` : 'Transfer Table or Move Selected Items'}
                >
                  <span>🔄</span>
                  <span>Transfer</span>
                </button>
                {/* CANCEL EDIT / DISCARD DRAFT BUTTON FOR TABLE */}
                {ticketItems.some(i => (!i.isOrdered && !i.isHoldSeparator && i.name !== 'HOLD') || (Number(i.originalQty || 0) > 0 && i.qty > Number(i.originalQty))) && (
                  <button
                    type="button"
                    onClick={() => {
                      const reverted = ticketItems
                        .filter(i => (i.isOrdered && Number(i.originalQty || 0) > 0) || i.isHoldSeparator)
                        .map(i => ({
                          ...i,
                          qty: Number(i.originalQty || 0) > 0 ? Number(i.originalQty) : i.qty
                        }));
                      setTicketItems(reverted);
                    }}
                    className="px-1.5 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-black border border-rose-300 flex items-center gap-0.5 transition active:scale-95 cursor-pointer shrink-0"
                    title="Discard unplaced draft quantity changes and new items"
                  >
                    <span>✕</span>
                    <span>Cancel Edit</span>
                  </button>
                )}
                {/* EXIT TABLE TO FLOOR (Leaves placed items intact) */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTableContext(null);
                    setTicketItems([]);
                    resetScheduledOrderState();
                    setPosActiveView('tables');
                    refreshFloorTables().catch(() => {});
                  }}
                  className="px-1.5 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-300 flex items-center gap-0.5 transition active:scale-95 cursor-pointer shrink-0"
                  title="Close table editor and view Floor Plan"
                >
                  <span>Exit</span>
                </button>
              </div>
            )}

            {/* UNIFIED SMART CHANNEL BAR & CUSTOMER FIELDS (Hidden when at a Dine-In Table) */}
            {!activeTableContext && (
              isRestaurantMode ? (
                <div className="space-y-2 pt-1 border-t border-slate-200/60">
                  <div className="flex items-stretch gap-2">
                    <button type="button" onClick={() => setIsOrderSetupOpen(true)}
                      className="flex-1 min-w-0 min-h-[56px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left flex items-center justify-between gap-2 shadow-xs transition cursor-pointer">
                      <span className="min-w-0">
                        <span className="block text-sm sm:text-base font-black text-slate-900 truncate">{!selectedChannel || ['POS', 'Pick-up', 'Phone', 'Delivery'].includes(selectedChannel) ? 'Store' : selectedChannel} · {orderType === 'delivery' ? 'Delivery' : 'Pickup'}</span>
                        <span className="block text-xs sm:text-sm text-slate-500 font-medium truncate">{customerName || customerPhone || (orderType === 'delivery' ? 'Add customer & delivery address' : 'Customer optional')}{customerName && customerPhone ? ' • ' + customerPhone : ''}</span>
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg shrink-0">Change ›</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerSearchTab('name');
                        setIsCustomerSearchOpen(true);
                      }}
                      className={`shrink-0 min-h-[56px] px-3.5 py-2 rounded-xl border font-black text-xs sm:text-sm flex flex-col items-center justify-center gap-0.5 shadow-xs transition active:scale-95 cursor-pointer ${
                        customerName && customerName.trim() && !['pickup customer', 'direct order', '.'].includes(customerName.trim().toLowerCase())
                          ? 'bg-emerald-50 hover:bg-emerald-100 text-[#1e5c4f] border-emerald-300'
                          : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                      }`}
                      title="Open customer database to select, add, or edit customer info"
                    >
                      <span className="text-base leading-none">👤</span>
                      <span>Customer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRequestsModalOpen(true)}
                      className={`relative shrink-0 min-h-[56px] px-3.5 py-2 rounded-xl border font-black text-xs sm:text-sm flex flex-col items-center justify-center gap-0.5 shadow-xs transition active:scale-95 cursor-pointer ${
                        totalDueRemindersCount > 0
                          ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600'
                          : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border-indigo-200'
                      }`}
                      title="Client Requests & Daily Reminders"
                    >
                      <span className="text-base leading-none">📋</span>
                      <span>Requests</span>
                      {totalDueRemindersCount > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center justify-center shadow-sm">
                          {totalDueRemindersCount}
                        </span>
                      )}
                    </button>
                  </div>
                  {/* ACTIVE SCHEDULED ORDER BADGE */}
                  {isScheduleSpecified(scheduledOrderDate, scheduledOrderTime) && (
                    <div className="bg-purple-950/80 border border-purple-500/60 rounded-xl p-2.5 flex items-center justify-between text-xs shadow-lg animate-fade-in">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base">⏳</span>
                        <div className="min-w-0">
                          <div className="font-black text-purple-200 text-xs flex items-center gap-1.5">
                            <span>SCHEDULED ORDER</span>
                            <span className="text-[11px] bg-purple-800 text-purple-100 px-1.5 py-0.5 rounded font-bold">
                              {formatScheduledTimeDisplay(scheduledOrderDate, scheduledOrderTime)}
                            </span>
                          </div>
                          {scheduledOrderNote && (
                            <div className="text-[11px] text-purple-300 font-medium truncate mt-0.5">
                              Note: {scheduledOrderNote}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setIsScheduleModalOpen(true)}
                          className="px-2 py-1 text-[10px] font-bold text-purple-200 hover:text-white bg-purple-900/80 hover:bg-purple-800 rounded-lg transition"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setScheduledOrderDate(getTodayLocalIsoDate());
                            setScheduledOrderTime("");
                            setScheduledOrderNote("");
                          }}
                          className="px-2 py-1 text-[10px] font-bold text-rose-300 hover:text-rose-100 bg-rose-950/50 hover:bg-rose-900 rounded-lg transition"
                          title="Remove schedule"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* FAST DELIVERY & PICKUP MODE: 5-CHANNEL QUICK BAR (OVRLOAD / WICKD) */
                <div className="space-y-2 pt-1 border-t border-slate-200/60">
                  <div className="flex items-stretch gap-1.5">
                    <div className="flex-1 min-w-0 grid grid-cols-5 gap-1 p-1 bg-slate-900 rounded-xl border border-slate-700">
                      {[
                        { id: 'Toters', label: 'Toters 🟢', activeBg: 'bg-emerald-600 text-white' },
                        { id: 'WhatsApp', label: 'WA 📱', activeBg: 'bg-green-600 text-white' },
                        { id: 'POS', label: 'POS', activeBg: 'bg-amber-600 text-white' },
                        { id: 'NokNok', label: 'NokNok 🔴', activeBg: 'bg-rose-600 text-white' },
                        { id: 'App', label: 'App 📲', activeBg: 'bg-blue-600 text-white' },
                      ].map((ch) => {
                        const isSelected = selectedChannel === ch.id || (!selectedChannel && ch.id === 'POS');
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => handleSelectChannelSource(ch.id)}
                            className={`py-1.5 px-0.5 rounded-lg text-xs font-black transition cursor-pointer text-center truncate ${
                              isSelected ? `${ch.activeBg} shadow-sm ring-1 ring-white/20` : 'text-slate-300 hover:text-white hover:bg-slate-800'
                            }`}
                          >
                            {ch.label}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerSearchTab('name');
                        setIsCustomerSearchOpen(true);
                      }}
                      className="shrink-0 px-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1 shadow-xs transition active:scale-95 cursor-pointer"
                      title="Open customer database to select, add, or edit customer info"
                    >
                      <span>👤</span>
                      <span>Customer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRequestsModalOpen(true)}
                      className={`relative shrink-0 px-2.5 rounded-xl font-black text-xs flex items-center gap-1 shadow-xs transition active:scale-95 cursor-pointer ${
                        totalDueRemindersCount > 0
                          ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                          : 'bg-indigo-500 hover:bg-indigo-400 text-white'
                      }`}
                      title="Client Requests & Daily Reminders"
                    >
                      <span>📋</span>
                      <span>Requests</span>
                      {totalDueRemindersCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black leading-none">
                          {totalDueRemindersCount}
                        </span>
                      )}
                    </button>
                  </div>

                  {/* Delivery / Pickup Customer Inputs */}
                  <div className="pt-1 border-t border-slate-700/60 space-y-1.5 relative">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Customer Name *"
                        value={customerName}
                        onChange={(e) => {
                          setCustomerName(e.target.value);
                          if (validationError) setValidationError("");
                        }}
                        className={`w-full bg-slate-900 border ${
                          validationError && (!customerName || !customerName.trim() || customerName === 'Pickup Customer')
                            ? "border-rose-500 ring-2 ring-rose-500/50 bg-rose-950/20"
                            : "border-slate-700"
                        } rounded-lg px-2.5 py-1.5 text-sm text-white placeholder-gray-400 font-medium focus:outline-none focus:border-amber-500`}
                      />
                      <div className="relative">
                        <input
                          type="text"
                          placeholder="Phone Number (optional)"
                          value={customerPhone}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCustomerPhone(val);
                            handleCustomerSearch(val);
                            if (val.replace(/\D/g, "").length >= 6) {
                              checkWhatsAppLocation(val);
                            }
                          }}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-white placeholder-gray-400 font-medium focus:outline-none focus:border-amber-500"
                        />
                        {showCustomerDropdown && customerSearchResults.length > 0 && (
                          <div className="absolute z-30 left-0 right-0 top-full mt-1 bg-slate-800 border border-slate-700 rounded-xl shadow-xl max-h-40 overflow-y-auto">
                            {customerSearchResults.map((cust: any) => (
                              <div
                                key={cust.id}
                                onClick={() => {
                                  if (cust.customer_name) setCustomerName(cust.customer_name);
                                  if (cust.customer_phone) setCustomerPhone(cust.customer_phone);
                                  if (cust.delivery_address) setDeliveryAddress(cust.delivery_address);
                                  if (cust.whatsapp_location) {
                                    setDetectedWaLocation(cust.whatsapp_location);
                                    if (cust.whatsapp_location.deliveryFee !== undefined && cust.whatsapp_location.deliveryFee !== null) {
                                      setDeliveryFee(Number(cust.whatsapp_location.deliveryFee));
                                    }
                                  } else if (cust.customer_phone) {
                                    checkWhatsAppLocation(cust.customer_phone);
                                  }
                                  setShowCustomerDropdown(false);
                                }}
                                className="p-2 hover:bg-slate-700 cursor-pointer text-xs border-b border-slate-700 last:border-0"
                              >
                                <div className="font-bold text-white">{cust.customer_name || "Customer"}</div>
                                <div className="text-[11px] text-gray-400">{cust.customer_phone}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* WhatsApp Location Detected Alert & Auto-Fill */}
                    {detectedWaLocation && (
                      <div className="bg-emerald-950/90 border border-emerald-500/70 rounded-xl p-2 flex items-center justify-between text-xs shadow-lg animate-fade-in">
                        <div className="flex-1 min-w-0 pr-2">
                          <div className="font-black text-emerald-300 flex items-center gap-1.5 text-[11px]">
                            <span>📍</span>
                            <span>WhatsApp Location Received</span>
                            {detectedWaLocation.receivedMinutesAgo !== undefined && (
                              <span className="text-[9px] bg-emerald-800 text-emerald-100 px-1.5 py-0.5 rounded-full font-bold">
                                {detectedWaLocation.receivedMinutesAgo <= 1 ? "Just now" : `${detectedWaLocation.receivedMinutesAgo}m ago`}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-gray-300 truncate mt-0.5">
                            {detectedWaLocation.address} {detectedWaLocation.distanceKm ? `• ${detectedWaLocation.distanceKm} km` : ""}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setOrderType("delivery");
                            const addr = detectedWaLocation.address && detectedWaLocation.mapUrl
                              ? `${detectedWaLocation.address} [Maps Pin: ${detectedWaLocation.mapUrl}]`
                              : (detectedWaLocation.mapUrl || detectedWaLocation.address || "");
                            setDeliveryAddress(addr);
                            if (detectedWaLocation.deliveryFee !== undefined && detectedWaLocation.deliveryFee !== null) {
                              setDeliveryFee(Number(detectedWaLocation.deliveryFee));
                            }
                          }}
                          className="bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-black px-2.5 py-1.5 rounded-lg shadow-md shrink-0 flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
                        >
                          <span>⚡ Auto-Fill</span>
                          {detectedWaLocation.deliveryFee !== undefined && detectedWaLocation.deliveryFee !== null && (
                            <span>(${Number(detectedWaLocation.deliveryFee).toFixed(2)})</span>
                          )}
                        </button>
                      </div>
                    )}

                    {/* Delivery Address Input when delivery mode and not Toters/NokNok */}
                    {orderType === "delivery" && !['Toters', 'NokNok'].includes(selectedChannel || '') && (
                      <input
                        type="text"
                        placeholder="Delivery Address (Street, Building, Floor...)"
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-gray-400 font-medium focus:outline-none focus:border-amber-500"
                      />
                    )}
                  </div>
                </div>
              )
            )}
          </div>

          {/* TICKET ITEMS LIST */}
          <div className="flex-1 overflow-y-auto min-h-0 p-2.5 sm:p-3 space-y-2">
            {ticketItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center text-gray-400 border-2 border-dashed border-slate-200 rounded-2xl my-2">
                <span className="text-3xl mb-2 opacity-50">🛒</span>
                <h4 className="font-extrabold text-base text-gray-300">Ticket is empty</h4>
                <p className="text-sm text-gray-500 mt-1 max-w-[220px]">Tap a product from the catalog to start an order.</p>
              </div>
            ) : (
              ticketItems.map((item, index) => {
                if (item.isHoldSeparator || item.name === 'HOLD') {
                  return (
                    <div
                      key={index}
                      className="my-2 py-2 px-3 rounded-xl bg-purple-50 border border-dashed border-purple-300 flex items-center justify-between text-purple-900 shadow-sm"
                    >
                      <div className="flex items-center gap-2 text-sm font-black tracking-widest uppercase">
                        <span className="text-base">⏸️</span>
                        <span className="text-purple-900">HOLD</span>
                        <span className="text-xs text-purple-700 font-medium normal-case tracking-normal">
                          (kitchen waits for fire)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveTicketItem(index)}
                        className="text-purple-700 hover:text-rose-600 text-xs font-bold px-2 py-0.5 rounded-lg bg-white border border-purple-200 hover:bg-rose-50 transition cursor-pointer"
                        title="Remove Hold Line"
                      >
                        ✕
                      </button>
                    </div>
                  );
                }

                const isSelected = editingItemIndex === index;
                return (
                <div
                  key={index}
                  className={`rounded-xl p-2 transition ${
                    isSelected
                      ? "bg-[#E9F4ED] border border-[#1e5c4f]/40 shadow-sm"
                      : "bg-[#F5F6F4] border border-[#E0E3DF] hover:border-slate-300 shadow-sm"
                  }`}
                  style={isSelected ? { borderColor: `${primaryColor}60` } : undefined}
                >
                  {/* ROW: name, price + inline ingredients on the right, qty controls, trash */}
                  <div className="flex items-start justify-between gap-1">
                    {/* Name & Price with Ingredients (clickable to edit options or open item) */}
                    <button
                      type="button"
                      onClick={() => {
                        const isOpenItem = Boolean(
                          item.is_custom_item ||
                          String(item.product_id).startsWith('custom_') ||
                          String(item.name || '').trim().toUpperCase().startsWith('DIVERS')
                        );
                        if (isOpenItem) {
                          handleOpenOpenItemModal(item, index);
                        } else {
                          handleOpenCustomization(products.find((p) => p.id === item.product_id) || { id: item.product_id, name: item.name, unit_price_usd: item.base_price }, index);
                        }
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                      title={Boolean(item.is_custom_item || String(item.product_id).startsWith('custom_')) ? "Tap to edit Divers amount/qty" : "Tap to edit options"}
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h5 className="font-extrabold text-sm text-[#242B28] leading-tight hover:opacity-80 transition-colors">
                          {Boolean(item.is_custom_item || String(item.product_id).startsWith('custom_')) && (
                            <span className="text-emerald-600 mr-1 text-xs">✨</span>
                          )}
                          {item.name}
                        </h5>
                        {Boolean(item.isOrdered && (editingOrderId || activeTableContext?.orderId)) && (
                          <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300">
                            {Number(item.originalQty || 0) > 0 && item.qty > Number(item.originalQty)
                              ? `Ordered: ${item.originalQty} (+${item.qty - Number(item.originalQty)} new)`
                              : 'Ordered'}
                          </span>
                        )}
                        {!item.isOrdered && Boolean(editingOrderId || activeTableContext?.orderId) && !item.isHoldSeparator && (
                          <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-300">
                            +Draft
                          </span>
                        )}
                      </div>

                      {/* PRICE + INGREDIENTS LIST ON THE RIGHT OF THE PRICE (MINIMIZE BASKET SPACE) */}
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="text-sm font-black shrink-0" style={{ color: primaryColor }}>
                          ${(item.unit_price * item.qty).toFixed(2)}
                        </span>
                        {item.qty !== 1 && (
                          <span className="text-xs text-slate-500 font-semibold shrink-0">
                            (${Number(item.unit_price).toFixed(2)} × {item.qty}{item.unit_of_measure || ''})
                          </span>
                        )}

                        {/* Ingredients / Customizations start directly on the right of the price (collapsed by default if exceeding 1 line) */}
                        {(() => {
                          const hasCust = item.selectedCustomizations && item.selectedCustomizations.length > 0;
                          const hasNote = Boolean(item.note && item.note.trim());
                          if (!hasCust && !hasNote) return null;

                          const { addons, removals } = hasCust
                            ? partitionCustomizations(item.selectedCustomizations)
                            : { addons: [], removals: [] };

                          const allBadges: { type: 'addon' | 'removal'; text: string }[] = [
                            ...addons.map(a => ({ type: 'addon' as const, text: a })),
                            ...removals.map(r => ({ type: 'removal' as const, text: r }))
                          ];

                          const isExpanded = Boolean(expandedModifiers[index]);

                          // Check if modifiers exceed 1 line: more than 2 badges, or 2 badges with length > 16 chars, or 1 badge + note
                          const totalLength = allBadges.reduce((sum, b) => sum + b.text.length, 0) + (hasNote ? item.note.length : 0);
                          const exceedsOneLine = allBadges.length > 2 || (allBadges.length === 2 && totalLength > 16) || (allBadges.length === 1 && hasNote);

                          if (!exceedsOneLine) {
                            return (
                              <span className="inline-flex items-center gap-1 flex-wrap">
                                {allBadges.map((b, i) => (
                                  <span
                                    key={i}
                                    className={`text-[11px] px-1.5 py-0.2 rounded border font-medium leading-tight ${
                                      b.type === 'removal'
                                        ? 'bg-rose-50 text-rose-700 border-rose-200 font-extrabold'
                                        : 'bg-white text-[#242B28] border-[#E0E3DF]'
                                    }`}
                                  >
                                    {b.type === 'removal' ? `- ${b.text}` : `+ ${b.text}`}
                                  </span>
                                ))}
                                {hasNote && (
                                  <span className="text-[11px] text-amber-700 italic font-medium leading-tight truncate max-w-[140px]">
                                    Note: {item.note}
                                  </span>
                                )}
                              </span>
                            );
                          }

                          // Collapsed state (default): keep strictly on 1 line with "+X more ▾" pill
                          if (!isExpanded) {
                            const firstBadge = allBadges[0];
                            const hiddenCount = allBadges.length - 1 + (hasNote ? 1 : 0);

                            return (
                              <span className="inline-flex items-center gap-1 flex-nowrap shrink-0">
                                {firstBadge && (
                                  <span
                                    className={`text-[11px] px-1.5 py-0.2 rounded border font-medium leading-tight truncate max-w-[130px] shrink-0 ${
                                      firstBadge.type === 'removal'
                                        ? 'bg-rose-50 text-rose-700 border-rose-200 font-extrabold'
                                        : 'bg-white text-[#242B28] border-[#E0E3DF]'
                                    }`}
                                  >
                                    {firstBadge.type === 'removal' ? `- ${firstBadge.text}` : `+ ${firstBadge.text}`}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => toggleExpandedModifiers(index, e)}
                                  className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-[#1e5c4f] border border-emerald-300 transition-all active:scale-95 cursor-pointer shrink-0 shadow-2xs flex items-center gap-0.5"
                                  title="Click to view all choices/modifiers"
                                >
                                  <span>+{hiddenCount} more</span>
                                  <span>▾</span>
                                </button>
                              </span>
                            );
                          }

                          // Expanded state: wrap all badges & note, plus "less ▴" button
                          return (
                            <span className="inline-flex items-center gap-1 flex-wrap">
                              {allBadges.map((b, i) => (
                                <span
                                  key={i}
                                  className={`text-[11px] px-1.5 py-0.2 rounded border font-medium leading-tight ${
                                    b.type === 'removal'
                                      ? 'bg-rose-50 text-rose-700 border-rose-200 font-extrabold'
                                      : 'bg-white text-[#242B28] border-[#E0E3DF]'
                                  }`}
                                >
                                  {b.type === 'removal' ? `- ${b.text}` : `+ ${b.text}`}
                                </span>
                              ))}
                              {hasNote && (
                                <span className="text-[11px] text-amber-700 italic font-medium leading-tight block w-full mt-0.5">
                                  Note: {item.note}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) => toggleExpandedModifiers(index, e)}
                                className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition-all active:scale-95 cursor-pointer shrink-0 shadow-2xs flex items-center gap-0.5"
                                title="Collapse choices/modifiers"
                              >
                                <span>less</span>
                                <span>▴</span>
                              </button>
                            </span>
                          );
                        })()}
                      </div>
                    </button>

                    {/* Qty controls */}
                    <div className="flex items-center gap-0.5 bg-white border border-[#E0E3DF] rounded p-0.5 flex-shrink-0 mt-0.5">
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(index, -1)}
                        disabled={!isShiftOpen}
                        className="w-6 h-6 rounded-sm bg-[#F5F6F4] hover:bg-slate-200 font-extrabold text-[#242B28] text-sm flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-extrabold text-sm text-[#242B28]">{item.qty}</span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(index, 1)}
                        disabled={!isShiftOpen}
                        className="w-6 h-6 rounded-sm bg-[#F5F6F4] hover:bg-slate-200 font-extrabold text-[#242B28] text-sm flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        +
                      </button>
                    </div>

                    {/* Trash */}
                    <button
                      type="button"
                      onClick={() => handlePromptVoid(index)}
                      disabled={!isShiftOpen}
                      className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 p-1.5 rounded text-base transition-all active:scale-90 flex items-center justify-center cursor-pointer flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed mt-0.5"
                      title={!isShiftOpen ? "Shift is closed" : Boolean(item.isOrdered && (editingOrderId || activeTableContext?.orderId) && item.qty <= Number(item.originalQty || 0)) ? "Authorize Item Void (Requires Manager PIN)" : "Remove / Discard Draft Quantity"}
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              );
            })
            )}
          </div>

          {/* CHECKOUT SUMMARY & PAY & PRINT AREA */}
          <div className="p-2.5 sm:p-3 border-t border-[#E0E3DF] bg-white text-[#242B28] space-y-2 flex-shrink-0">
            {/* Staff Meal Employee Banner (Credit Only, No Cash Payment) */}
            {hasStaffMealItem && (
              <div
                className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                  selectedStaffMealEmployee
                    ? "bg-amber-50 border-amber-300 text-amber-950"
                    : "bg-rose-50 border-rose-300 text-rose-900"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-wider">
                    🍽️ Staff Meal • Credit Only (No Cash)
                  </div>
                  <div className="text-xs font-black truncate mt-0.5">
                    {selectedStaffMealEmployee
                      ? `Employee: ${selectedStaffMealEmployee.name}`
                      : "⚠️ Select an employee as customer to place order"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsStaffMealModalOpen(true)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black shrink-0 cursor-pointer transition ${
                    selectedStaffMealEmployee
                      ? "bg-white border border-amber-300 text-amber-900 hover:bg-amber-100"
                      : "bg-rose-600 text-white hover:bg-rose-700"
                  }`}
                >
                  {selectedStaffMealEmployee ? "Change" : "Select Employee"}
                </button>
              </div>
            )}

            {/* Validation Alert */}
            {validationError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-1.5 rounded-lg flex items-center justify-between">
                <span>{validationError}</span>
                <button onClick={() => setValidationError("")} className="font-bold px-1">✕</button>
              </div>
            )}

            {/* Discount & Delivery Fee Quick Inputs */}
            <div className="space-y-1.5 text-xs">
            {/* 2-COLUMN CONTROLS & CALCULATIONS GRID */}
            <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5 pt-1.5 border-t border-[#E0E3DF] min-w-0">
              {/* LEFT SIDE: Discount & Delivery Fee Controls */}
              <div className="space-y-1.5 sm:space-y-2 text-xs pr-1.5 sm:pr-2 border-r border-[#E0E3DF] flex flex-col justify-between min-w-0 overflow-hidden">
                {/* Discount Control (Matching OVRLOAD Reference POS) */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#5E6964] text-xs block">Discount:</span>
                    {discountAmount > 0 && (
                      <span className="text-xs font-extrabold text-amber-600">
                        -${discountAmount.toFixed(2)}
                      </span>
                    )}
                  </div>
                  {discountAmount > 0 ? (
                    <div className="flex items-center justify-between gap-1 bg-amber-50 border border-amber-300 px-2 py-1 rounded-lg text-amber-900 text-sm font-black shadow-xs">
                      <span
                        className="truncate cursor-pointer hover:underline"
                        onClick={handleOpenDiscountPresetsModal}
                        title="Click to change discount preset"
                      >
                        🏷️ {discountLabel} (-${discountAmount.toFixed(2)})
                      </span>
                      <button
                        type="button"
                        onClick={handleRemoveDiscount}
                        className="text-slate-400 hover:text-rose-600 font-bold ml-1 p-0.5 cursor-pointer text-sm"
                        title="Remove discount"
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleOpenDiscountPresetsModal}
                      className="w-full px-2.5 py-1.5 bg-[#F5F6F4] hover:bg-slate-200 border border-[#E0E3DF] hover:border-amber-400 rounded-lg text-xs font-black text-slate-700 hover:text-slate-900 transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <span>🏷️</span>
                      <span>+ Discount</span>
                    </button>
                  )}
                </div>

                {/* Delivery Fee Control (Only for Delivery orders) */}
                {orderType === "delivery" && (() => {
                  const currentFeeNum = Number(deliveryFee) || 0;
                  const matchingRule = deliveryPricingRules.find(
                    (r: any) => Math.abs((parseFloat(r.delivery_cost) || 0) - currentFeeNum) < 0.001
                  );
                  const isZeroFee = currentFeeNum === 0;
                  const isCustomFee = !isZeroFee && !matchingRule;
                  const selectValue = isCustomFee
                    ? currentFeeNum
                    : (matchingRule ? (parseFloat(matchingRule.delivery_cost) || 0) : 0);

                  return (
                    <div className="space-y-1 pt-1 border-t border-[#E0E3DF]">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#5E6964] text-xs block">Delivery Fee:</span>
                        <span className="text-xs font-extrabold text-blue-600">
                          ${currentFeeNum.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={selectValue}
                          onChange={(e) => setDeliveryFee(parseFloat(e.target.value) || 0)}
                          className="bg-[#F5F6F4] border border-[#E0E3DF] text-[#242B28] text-xs sm:text-sm font-extrabold rounded-lg px-1.5 sm:px-2 py-1 outline-none flex-1 min-w-0 truncate"
                        >
                          <option value={0}>$0.00 (Free Delivery)</option>
                          {deliveryPricingRules.map((r: any) => {
                            const cost = parseFloat(r.delivery_cost) || 0;
                            return (
                              <option key={r.id} value={cost}>
                                {r.min_distance_km} - {r.max_distance_km} km — ${cost.toFixed(2)}
                              </option>
                            );
                          })}
                          {isCustomFee && (
                            <option value={currentFeeNum}>
                              Custom: ${currentFeeNum.toFixed(2)}
                            </option>
                          )}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const val = prompt("Custom Delivery Fee ($ USD):", String(currentFeeNum));
                            if (val !== null && val.trim() !== "" && !isNaN(parseFloat(val))) {
                              setDeliveryFee(parseFloat(val));
                            }
                          }}
                          style={isCustomFee ? { backgroundColor: primaryColor, color: primaryText } : undefined}
                          className={`px-2.5 py-1 rounded-lg text-xs font-black transition-all shrink-0 ${
                            isCustomFee
                              ? "shadow"
                              : "bg-[#F5F6F4] border border-[#E0E3DF] text-[#242B28] hover:bg-slate-200"
                          }`}
                        >
                          Custom
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* RIGHT SIDE: Subtotal, Discount, Delivery Fee, TOTAL */}
              <div className="space-y-1 text-sm font-semibold text-[#5E6964] flex flex-col justify-between min-w-0 overflow-hidden">
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#5E6964]">Subtotal</span>
                    <span className="text-[#242B28]">${subtotal.toFixed(2)}</span>
                  </div>

                  {discountAmount > 0 && (
                    <div className="flex justify-between text-amber-600 font-bold">
                      <span>Discount ({discountLabel})</span>
                      <span>-${discountAmount.toFixed(2)}</span>
                    </div>
                  )}

                  {orderType === "delivery" && (
                    <div className="flex justify-between text-blue-600">
                      <span>Delivery Fee</span>
                      <span>+${(Number(deliveryFee) || 0).toFixed(2)}</span>
                    </div>
                  )}
                  {isVatSubscribed && vatAmount > 0 && (
                    <div className="flex justify-between text-emerald-600 font-bold">
                      <span>VAT ({vatRate}%)</span>
                      <span>+${vatAmount.toFixed(2)}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-[#E0E3DF]">
                  <span className="font-extrabold text-sm uppercase text-[#242B28] tracking-wider">TOTAL</span>
                  <div className="text-right min-w-0">
                    <span className="font-black text-xl sm:text-2xl truncate block" style={{ color: primaryColor }}>
                      ${total.toFixed(2)}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-[#5E6964] block -mt-0.5 truncate">
                      ≈ {Math.round(total * (exchangeRate || 90000)).toLocaleString()} LBP
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  )}

      {/* SCHEDULE ORDER MODAL (Hold in Sell mode) */}
      {isScheduleModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-5 space-y-4 text-slate-900 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">⏳</span>
                <div>
                  <h3 className="font-black text-base text-slate-900">Place Order — Now or Later</h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Place now or choose a ready date and time. Payment is separate.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                className="text-slate-400 hover:text-slate-900 font-bold p-1 text-sm rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Required Client Selection for Scheduled Orders */}
            <div className={`p-3 rounded-xl border ${
              hasValidScheduledClientName(customerName)
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-amber-50 border-amber-300'
            }`}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <span>👤</span>
                    <span>Client Name</span>
                    <span className={hasValidScheduledClientName(customerName) ? 'text-emerald-700' : 'text-rose-600'}>
                      {hasValidScheduledClientName(customerName) ? '✓ Selected' : '* Required'}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-900 truncate mt-0.5">
                    {hasValidScheduledClientName(customerName)
                      ? `${customerName.trim()}${customerPhone ? ` • ${customerPhone}` : ''}`
                      : 'Select a client before scheduling this order'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCustomerSearchTab('name');
                    setIsCustomerSearchOpen(true);
                  }}
                  className="shrink-0 px-3 py-2 rounded-xl bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-xs transition active:scale-95 shadow-xs cursor-pointer"
                >
                  {hasValidScheduledClientName(customerName) ? 'Change' : 'Select Customer'}
                </button>
              </div>
            </div>

            {/* Quick Time Presets */}
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1.5">
                Quick Preset Ready Times:
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {[15, 30, 45, 60, 120].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => applyQuickSchedule(mins)}
                    className="px-2 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 border border-purple-200 hover:border-purple-300 text-xs font-black text-purple-900 transition text-center shadow-xs cursor-pointer"
                  >
                    +{mins < 60 ? `${mins}m` : `${mins / 60}h`}
                  </button>
                ))}
              </div>
            </div>

            {/* Date & Time Selectors */}
            <ScheduleDateTimePicker
              date={scheduledOrderDate}
              time={scheduledOrderTime}
              onDateChange={setScheduledOrderDate}
              onTimeChange={setScheduledOrderTime}
            />

            {/* Special Kitchen Notes */}
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Kitchen Prep & Pickup Note (prints on ticket):
              </label>
              <input
                type="text"
                placeholder="e.g. Customer will pick up curbside at 1:30 PM, pack sauces separately"
                value={scheduledOrderNote}
                onChange={(e) => setScheduledOrderNote(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder-slate-400 font-medium focus:outline-none focus:border-purple-500 shadow-xs"
              />
            </div>

            {/* Preview Banner */}
            {isScheduleSpecified(scheduledOrderDate, scheduledOrderTime) && (
              <div className="p-3 bg-purple-50 border border-purple-200 rounded-xl text-xs space-y-1">
                <div className="font-bold text-purple-900 flex items-center gap-1.5">
                  <span>🖨️</span>
                  <span>Kitchen Chit Print Preview:</span>
                </div>
                <div className="font-mono text-[11px] text-slate-800 bg-white p-2.5 rounded-lg border border-purple-200 space-y-0.5 shadow-xs">
                  <div className="font-bold text-amber-700">*** SCHEDULED ORDER ***</div>
                  <div className="text-purple-900 font-bold">
                    READY AT: {formatScheduledTimeDisplay(scheduledOrderDate, scheduledOrderTime)}
                  </div>
                  {scheduledOrderNote && <div className="text-slate-600">NOTE: {scheduledOrderNote}</div>}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
              {isScheduleSpecified(scheduledOrderDate, scheduledOrderTime) && (
                <button
                  type="button"
                  onClick={() => {
                    setScheduledOrderDate(getTodayLocalIsoDate());
                    setScheduledOrderTime("");
                    setScheduledOrderNote("");
                    setIsScheduleModalOpen(false);
                  }}
                  className="px-3 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 font-bold text-xs transition cursor-pointer"
                  title="Clear schedule"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs transition cursor-pointer shadow-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  setIsScheduleModalOpen(false);
                  resetScheduledOrderState();
                  await handleHoldOrder({ scheduledDate: getTodayLocalIsoDate(), scheduledTime: '', scheduledNote: '' });
                }}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-black text-xs transition shadow-md cursor-pointer"
              >
                Place Now
              </button>
              <button
                type="button"
                disabled={isSubmitting || !isScheduleSpecified(scheduledOrderDate, scheduledOrderTime) || !hasValidScheduledClientName(customerName)}
                onClick={async () => {
                  if (!hasValidScheduledClientName(customerName)) {
                    setValidationError("⚠️ Please select a client name before placing a scheduled order.");
                    setCustomerSearchTab("name");
                    setIsCustomerSearchOpen(true);
                    return;
                  }
                  setIsScheduleModalOpen(false);
                  await handleHoldOrder({ scheduledDate: scheduledOrderDate, scheduledTime: scheduledOrderTime, scheduledNote: scheduledOrderNote });
                }}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black text-xs transition shadow-lg shadow-amber-950/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                title={!hasValidScheduledClientName(customerName) ? "Select a client name first to schedule this order" : "Save the order with its ready date/time as a Pre-Order; no payment is taken"}
              >
                Schedule Order
              </button>
            </div>
          </div>
        </div>
      )}



      {/* TABLET-FRIENDLY DYNAMIC STEP-BY-STEP MODIFIER MODAL */}
      {activeTabModal === "customization" && currentProduct && (() => {
        const isBundle = Boolean(
          currentProduct.category_id === 30 ||
          (currentProduct.category_name && currentProduct.category_name.toLowerCase().includes('bundle')) ||
          (currentProduct.category && currentProduct.category.toLowerCase().includes('bundle')) ||
          (currentProduct.name && currentProduct.name.toLowerCase().includes('bundle'))
        );

        const orderedGroups = buildDynamicModifierGroups(
          currentProduct.customizations || [],
          selectedCustomizations,
          products,
          isBundle
        );
        const totalScreens = Math.max(orderedGroups.length, 1);
        const safeStep = Math.min(Math.max(customizationStep, 0), totalScreens - 1);
        const activeGroupEntry = orderedGroups[safeStep] || null;
        const activeGroupName = activeGroupEntry ? activeGroupEntry[0] : '';
        const activeGroupOpts: any[] = activeGroupEntry ? activeGroupEntry[1] : [];
        const activeIsRequired = activeGroupOpts.some((o: any) => o.is_required);
        const activeHasSelection = selectedCustomizations.some((c: any) =>
          activeGroupOpts.some((o: any) => o.id === c.id || o.original_id === c.id || o.id === c.original_id || (o.original_id && c.original_id && o.original_id === c.original_id && o.parent_option_id === c.parent_option_id))
        );
        const allRequiredSatisfied = orderedGroups.every(([, opts]) => {
          const isReq = (opts as any[]).some((o: any) => o.is_required);
          return !isReq || selectedCustomizations.some((c: any) =>
            (opts as any[]).some((o: any) => o.id === c.id || o.original_id === c.id || o.id === c.original_id || (o.original_id && c.original_id && o.original_id === c.original_id && o.parent_option_id === c.parent_option_id))
          );
        });

        let extraCost = 0;
        selectedCustomizations.forEach((c: any) => {
          const q = Number(c.quantity || 1);
          if (c.price) extraCost += c.price * q;
        });
        const finalUnitPrice = (currentProduct.unit_price_usd || 0) + extraCost;

        const handleNextStep = () => {
          setCustomizationError("");
          if (activeIsRequired && !activeHasSelection) {
            setCustomizationError(`⚠️ "${activeGroupName}" is REQUIRED — please select an option before continuing.`);
            return;
          }
          if (safeStep < totalScreens - 1) {
            setCustomizationStep(safeStep + 1);
          } else {
            handleSaveCustomizationToCart();
          }
        };

        return (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 print:hidden">
            <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl md:max-w-2xl p-5 sm:p-6 space-y-4 text-slate-900 shadow-2xl max-h-[90vh] flex flex-col">
              {/* HEADER */}
              <div className="flex justify-between items-center border-b border-slate-200 pb-3 flex-shrink-0">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-base sm:text-lg text-slate-900">{currentProduct.name}</h3>
                    {orderedGroups.length > 0 && (
                      <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-pos-primary/10 text-pos-primary border border-pos-primary/30">
                        Screen {safeStep + 1} of {totalScreens}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-bold text-pos-primary">${finalUnitPrice.toFixed(2)}</span>
                </div>
                <button
                  onClick={() => { setActiveTabModal(null); setCurrentProduct(null); }}
                  className="text-slate-400 hover:text-slate-900 text-xl font-bold p-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* DYNAMIC MODIFIER SCREENS STEPPER BAR */}
              {orderedGroups.length > 1 && (
                <div
                  ref={modifierTabsContainerRef}
                  className="flex items-center gap-1.5 overflow-x-auto pb-1.5 flex-shrink-0 no-scrollbar"
                >
                  {orderedGroups.map(([gName, gOpts], idx) => {
                    const isCurrent = idx === safeStep;
                    const hasSel = selectedCustomizations.some((c: any) =>
                      (gOpts as any[]).some((o: any) => o.id === c.id || o.original_id === c.id || o.id === c.original_id || (o.original_id && c.original_id && o.original_id === c.original_id && o.parent_option_id === c.parent_option_id))
                    );
                    const isReq = (gOpts as any[]).some((o: any) => o.is_required);
                    return (
                      <React.Fragment key={gName}>
                        <button
                          type="button"
                          data-active-modifier-tab={isCurrent ? "true" : undefined}
                          onClick={() => {
                            setCustomizationError("");
                            setCustomizationStep(idx);
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 whitespace-nowrap border flex-shrink-0 cursor-pointer ${
                            isCurrent
                              ? 'bg-pos-primary text-white border-pos-primary shadow-sm'
                              : hasSel
                                ? 'bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200'
                                : isReq
                                  ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 shadow-xs'
                          }`}
                        >
                          <span className="w-4 h-4 rounded-full bg-black/10 flex items-center justify-center text-[10px]">
                            {hasSel ? '✓' : idx + 1}
                          </span>
                          <span>{gName}</span>
                        </button>
                        {idx < orderedGroups.length - 1 && (
                          <span className="text-slate-400 text-xs font-bold flex-shrink-0">→</span>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}

              {customizationError && (
                <div className="bg-rose-50 border border-rose-300 text-rose-800 text-xs px-3.5 py-2 rounded-xl font-bold flex-shrink-0 animate-pulse">
                  {customizationError}
                </div>
              )}

              {/* CURRENT MODIFIER SCREEN CONTENT */}
              <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                {activeGroupEntry ? (
                  (() => {
                    const groupName = activeGroupName;
                    const opts = activeGroupOpts;
                    const isMultiSelect = opts.some((o: any) => o.is_multi_select) || opts[0]?.customization_type === 'removal';
                    const isRequired = activeIsRequired;
                    const isRemoveGroup = opts.every((o: any) => o.customization_type === 'removal' || o.customization_type === 'remove');
                    const groupHasSelection = activeHasSelection;

                    const modeBadge = isRemoveGroup
                      ? { label: 'REMOVE', cls: 'bg-rose-100 text-rose-800 border-rose-300' }
                      : isMultiSelect
                        ? { label: 'MULTI SELECT', cls: 'bg-blue-100 text-blue-800 border-blue-300' }
                        : { label: 'SINGLE CHOICE', cls: 'bg-purple-100 text-purple-800 border-purple-300' };

                    return (
                      <div
                        key={groupName}
                        className={`space-y-3 p-4 rounded-xl border transition-all ${
                          isRequired && !groupHasSelection
                            ? 'bg-rose-50/70 border-rose-300'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        {/* Group header */}
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-sm text-slate-900 uppercase tracking-wider">
                              {safeStep + 1}. {groupName}
                            </span>
                            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${modeBadge.cls}`}>
                              {modeBadge.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {isRequired ? (
                              <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${
                                groupHasSelection
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : 'bg-rose-100 text-rose-800 border-rose-300 animate-pulse'
                              }`}>
                                {groupHasSelection ? '✓ SATISFIED' : 'REQUIRED'}
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                                Optional
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Hint text */}
                        <p className="text-[11px] text-slate-500 -mt-1">
                          {isRemoveGroup
                            ? 'Select any ingredients to remove from the dish.'
                            : isMultiSelect
                              ? 'Select one or more options below, then tap Next.'
                              : `Select one option${safeStep < totalScreens - 1 ? ' (automatically advances to the next screen)' : ''}.`
                          }
                        </p>

                        {/* Options Grid */}
                        <div className="grid grid-cols-2 gap-2.5 pt-1">
                          {opts.map((opt: any) => {
                            const selectedEntry = selectedCustomizations.find((c: any) =>
                              c.id === opt.id ||
                              (c.original_id && c.original_id === opt.id) ||
                              (opt.original_id && c.id === opt.original_id) ||
                              (c.original_id && opt.original_id && c.original_id === opt.original_id && c.parent_option_id === opt.parent_option_id)
                            );
                            const isSelected = Boolean(selectedEntry);
                            const optQty = Number(selectedEntry?.quantity || 1);
                            const matchedSubProd = findMatchingProduct(opt.name || opt.ingredient, products);
                            const hasSubModifiers = Boolean(matchedSubProd && matchedSubProd.customizations && matchedSubProd.customizations.length > 0);
                            const isIncludedItem = Boolean(
                              opt.option_group_name?.toLowerCase().includes('included') ||
                              opt.name?.toLowerCase().includes('included') ||
                              opt.ingredient?.toLowerCase().includes('included') ||
                              opt.is_default
                            );

                            const rawOptName = opt.name || opt.ingredient || '';
                            const displayName = rawOptName.replace(/\s*\(\s*included\s*\)/gi, '').trim();
                            const hasExtraPrice = opt.price > 0;
                            const isOptUnavailable = isCustomization86d(opt);

                            return (
                              <div key={opt.id} className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleToggleOption(opt, isMultiSelect, totalScreens)}
                                  disabled={isOptUnavailable}
                                  title={isOptUnavailable ? `⚠️ "${displayName}" is currently unavailable` : displayName}
                                  className={`w-full p-3.5 rounded-xl text-xs font-bold transition-all border shadow-xs flex items-center justify-between gap-2.5 min-h-[48px] ${
                                    isOptUnavailable
                                      ? 'bg-slate-100 border-dashed border-rose-300 opacity-40 cursor-not-allowed text-slate-400'
                                      : isSelected
                                        ? isRemoveGroup
                                          ? 'bg-rose-600 text-white border-rose-600 shadow-sm ring-2 ring-rose-300 cursor-pointer'
                                          : isMultiSelect
                                            ? 'bg-blue-600 text-white border-blue-400 shadow-sm ring-2 ring-blue-300 cursor-pointer'
                                            : 'bg-pos-primary text-white border-pos-primary shadow-sm ring-2 ring-pos-primary/30 cursor-pointer'
                                        : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200 shadow-xs cursor-pointer'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <span className={`w-4 h-4 rounded-${isMultiSelect ? 'sm' : 'full'} border-2 flex items-center justify-center flex-shrink-0 ${
                                      isSelected ? 'border-white bg-white/30' : 'border-slate-400 bg-transparent'
                                    }`}>
                                      {isSelected && (
                                        <span className={`${isMultiSelect ? 'text-[9px]' : 'w-2 h-2 rounded-full bg-white block'}`}>
                                          {isMultiSelect ? '✓' : ''}
                                        </span>
                                      )}
                                    </span>
                                    <span className={`text-xs font-bold text-left leading-snug break-words ${isOptUnavailable ? 'line-through text-slate-400' : ''}`}>
                                      {displayName}
                                    </span>
                                    {opt.is_default && !isOptUnavailable && (
                                      <span className={`text-[9px] uppercase font-extrabold tracking-wider px-1.5 py-0.5 rounded shrink-0 ${
                                        isSelected ? 'bg-white/25 text-white' : 'bg-blue-50 text-blue-700 border border-blue-200'
                                      }`}>
                                        Default
                                      </span>
                                    )}
                                    {isOptUnavailable && (
                                      <span className="text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 ml-1.5 shrink-0">
                                        Unavailable
                                      </span>
                                    )}
                                  </div>

                                  {hasExtraPrice && (
                                    <span className={`text-[11px] font-black whitespace-nowrap flex-shrink-0 ${isSelected ? 'text-white' : 'text-slate-700'}`}>
                                      +${(opt.price * (isSelected ? optQty : 1)).toFixed(2)}
                                    </span>
                                  )}
                                </button>

                                {/* Modifier Quantity Stepper Controls (- 1 +) */}
                                {isMultiSelect && isSelected && !isRemoveGroup && !isBundle && !isIncludedItem && (
                                  <div className="flex items-center bg-slate-100 border border-slate-200 rounded-xl px-1.5 py-1.5 gap-1.5 shadow-xs flex-shrink-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleUpdateOptionQty(opt, -1);
                                      }}
                                      className="w-5 h-5 rounded-lg flex items-center justify-center bg-white hover:bg-slate-200 text-xs font-black text-slate-800 border border-slate-200 cursor-pointer shadow-xs"
                                      title="Decrease quantity"
                                    >
                                      -
                                    </button>
                                    <span className="text-xs font-black text-slate-900 min-w-[14px] text-center">
                                      {optQty}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleUpdateOptionQty(opt, 1);
                                      }}
                                      className="w-5 h-5 rounded-lg flex items-center justify-center bg-white hover:bg-slate-200 text-xs font-black text-slate-800 border border-slate-200 cursor-pointer shadow-xs"
                                      title="Increase quantity"
                                    >
                                      +
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <div className="text-center py-6 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl">No extra options for this product.</div>
                )}

                {/* Summary of selections across all screens */}
                {selectedCustomizations.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mr-1">Selected:</span>
                    {selectedCustomizations.map((c: any) => {
                      const isInc = Boolean(
                        c.option_group_name?.toLowerCase().includes('included') ||
                        c.name?.toLowerCase().includes('(included)') ||
                        c.ingredient?.toLowerCase().includes('(included)') ||
                        c.is_default
                      );
                      const showQty = !isInc && !isBundle && Number(c.quantity || 1) > 1;
                      const rawCustName = c.name || c.ingredient || '';
                      const displayName = rawCustName.replace(/\s*\(\s*included\s*\)/gi, '').trim();

                      return (
                        <span
                          key={c.id}
                          className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-800 shadow-xs"
                        >
                          {displayName}
                          {showQty ? ` ×${c.quantity}` : ''}
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Special Note (shown on final screen or when only 1 screen) */}
                {safeStep === totalScreens - 1 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200">
                    <label className="text-xs font-bold text-slate-700 block">Special Preparation Note:</label>
                    <input
                      type="text"
                      placeholder="e.g. Extra hot, syrup on the side..."
                      value={itemNote}
                      onChange={(e) => setItemNote(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-pos-primary shadow-xs"
                    />
                  </div>
                )}
              </div>

              {/* MODAL BOTTOM NAVIGATION */}
              <div className="flex gap-2.5 pt-3 border-t border-slate-200 flex-shrink-0">
                {safeStep > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomizationError("");
                      setCustomizationStep(safeStep - 1);
                    }}
                    className="px-4 py-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold rounded-xl text-xs whitespace-nowrap transition cursor-pointer shadow-xs"
                  >
                    ← Back: {orderedGroups[safeStep - 1]?.[0]}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => { setActiveTabModal(null); setCurrentProduct(null); }}
                    className="px-4 py-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold rounded-xl text-xs transition cursor-pointer shadow-xs"
                  >
                    Cancel
                  </button>
                )}

                {safeStep < totalScreens - 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={handleNextStep}
                      className="flex-1 py-3 bg-pos-primary hover:bg-pos-primary-hover text-white font-black rounded-xl text-xs transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {activeHasSelection
                        ? `Next: ${orderedGroups[safeStep + 1]?.[0]} (${safeStep + 2}/${totalScreens}) →`
                        : activeIsRequired
                          ? `Select ${activeGroupName} to Continue →`
                          : `Skip / Next: ${orderedGroups[safeStep + 1]?.[0]} (${safeStep + 2}/${totalScreens}) →`}
                    </button>
                    {allRequiredSatisfied && (
                      <button
                        type="button"
                        onClick={handleSaveCustomizationToCart}
                        className="px-4 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-xl text-xs transition-all whitespace-nowrap shadow-md cursor-pointer"
                        title="All required choices are satisfied — add directly to ticket"
                      >
                        Add Now (${(finalUnitPrice * customizationQty).toFixed(2)})
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleSaveCustomizationToCart}
                    className="flex-1 py-3 bg-pos-primary hover:bg-pos-primary-hover text-white font-black rounded-xl text-xs transition-all shadow-lg flex items-center justify-center gap-2"
                  >
                    ADD TO TICKET — ${(finalUnitPrice * customizationQty).toFixed(2)}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* POS SETTINGS MODAL */}
      {activeTabModal === "settings" && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-5 text-slate-900 shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">⚙️</span>
                <h3 className="font-extrabold text-base">POS System Settings</h3>
              </div>
              <button onClick={() => setActiveTabModal(null)} className="text-gray-400 hover:text-white text-xl font-bold p-1">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              {workspaceState.activeConcept?.code === 'OVRLOAD' && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                  <span className="font-extrabold text-pos-primary text-xs block uppercase tracking-wider">Store Operational Control:</span>
                  <button
                    onClick={() => {
                      setActiveTabModal(null);
                      fetchBranchStatusAndPrompt();
                      setShowBranchStatusModal(true);
                    }}
                    className="w-full py-2.5 bg-white hover:bg-slate-100 text-slate-800 font-extrabold rounded-xl transition-all text-xs border border-slate-300 flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                  >
                    ⚙️ Change Store Opening / Closure Status
                  </button>
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                <span className="font-extrabold text-amber-800 text-xs block uppercase tracking-wider">Thermal Printer Configuration:</span>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="text-[10px] text-slate-500 block mb-1">Print Server IP</label>
                    <input
                      type="text"
                      value={printServerIP}
                      onChange={(e) => setPrintServerIP(e.target.value)}
                      placeholder="192.168.18.195"
                      className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-bold shadow-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-1">Port</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={printServerPort}
                      onChange={(e) => setPrintServerPort(Number(e.target.value))}
                      className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-bold shadow-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-amber-800 text-xs block uppercase tracking-wider">
                    Restaurant & Branch Discounts:
                  </span>
                  <span className="text-[10px] text-slate-500 font-bold">
                    {restaurantDiscounts.length} configured
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Configure discounts for {currentRestaurantName} and choose whether they apply to all branches or separate branches.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTabModal(null);
                    setIsDiscountManagerOpen(true);
                  }}
                  className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl transition-all text-xs border border-amber-400 flex items-center justify-center gap-2 shadow cursor-pointer"
                >
                  🏷️ Manage Discounts & Branch Scopes
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex items-center justify-between text-slate-600">
                <span>POS Tablet System Version</span>
                <span className="font-bold text-slate-800 bg-slate-200 px-2 py-0.5 rounded text-[11px]">v2.5.4</span>
              </div>
            </div>

            <button
              onClick={() => setActiveTabModal(null)}
              className="w-full py-3 bg-pos-primary hover:bg-pos-primary-hover text-white font-extrabold rounded-xl transition-all shadow-lg"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* BRANCH STATUS MODAL */}
      {showBranchStatusModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-5 text-slate-900 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">⚙️</span>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">Store Operational Status</h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {workspaceState.activeConcept.code === 'OVRLOAD' ? (
                      <span className="flex items-center gap-1 text-[#eb660c] font-bold">
                        <span>Connected to</span>
                        <a href="https://ovrload-nine.vercel.app/" target="_blank" rel="noreferrer" className="underline hover:text-orange-700">ovrload-nine.vercel.app</a>
                      </span>
                    ) : (branchStatus?.name || "Store / Kitchen")}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowBranchStatusModal(false)}
                className="text-slate-400 hover:text-slate-900 text-xl font-bold p-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className={`p-4 rounded-xl border flex items-center justify-between ${realtimeStatus.badgeClass}`}>
              <div>
                <span className="text-xs uppercase font-extrabold tracking-wider block opacity-75">Real-Time Store Status</span>
                <span className="text-sm font-black block mt-0.5">{realtimeStatus.description}</span>
              </div>
              {!realtimeStatus.isOpen && (
                <span className="px-2.5 py-1 rounded-lg bg-black/10 text-xs font-bold border border-slate-300 shrink-0 ml-2">
                  Notice Active
                </span>
              )}
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  1. Orders Active / Operational Status
                </label>
                <select
                  value={posOperationalStatus}
                  onChange={(e) => setPosOperationalStatus(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 shadow-xs focus:outline-none focus:border-pos-primary"
                >
                  <option value="open">🟢 Normal / Auto Schedule (Open during operating hours)</option>
                  <option value="closed_hour">⏳ Closed For an Hour (60 Minutes)</option>
                  <option value="closed_today">🌙 Closed For Today (Until Midnight)</option>
                  <option value="closed">🔴 Closed (Hidden from Customers & POS)</option>
                </select>
              </div>

              {posOperationalStatus !== "open" && (
                <div className="pt-2 border-t border-slate-200">
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    2. Closure Reason
                  </label>
                  <select
                    value={posClosureReason}
                    onChange={(e) => setPosClosureReason(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 shadow-xs focus:outline-none focus:border-pos-primary"
                  >
                    <option value="Overloaded">⚡ Overloaded (High order volume)</option>
                    <option value="Out of Stock">📦 Out of Stock</option>
                    <option value="Maintenance">🛠️ Maintenance</option>
                    <option value="Holiday">🌴 Holiday</option>
                  </select>
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={handleSaveBranchStatusFromPos}
                disabled={isSavingBranchStatus}
                className={`flex-1 py-3 font-extrabold rounded-xl text-xs transition-all shadow-md text-white cursor-pointer ${
                  isSavingBranchStatus ? "bg-slate-400 cursor-not-allowed" : "bg-pos-primary hover:bg-pos-primary-hover"
                }`}
              >
                {isSavingBranchStatus ? "Saving Status..." : "Save Status Changes"}
              </button>
              <button
                onClick={() => setShowBranchStatusModal(false)}
                className="px-4 py-3 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold rounded-xl text-xs shadow-xs transition cursor-pointer"
              >
                Keep Current
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WHATSAPP INCOMING ORDERS QUEUE MODAL */}
      {activeTabModal === "incoming" && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col text-slate-900 shadow-2xl">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="text-xl">📱</span>
                <h3 className="font-extrabold text-base">Incoming WhatsApp Orders Queue</h3>
              </div>
              <button onClick={() => setActiveTabModal(null)} className="text-gray-400 hover:text-white font-bold p-1">✕</button>
            </div>
            <div className="p-4 flex-1 overflow-y-auto space-y-3">
              {pendingOrders.length === 0 ? (
                <div className="py-12 text-center text-gray-400 text-xs">No pending WhatsApp orders right now.</div>
              ) : (
                pendingOrders.map((o) => (
                  <div key={o.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                    <div>
                      <div className="font-black text-slate-900 text-sm">Order #{o.id} • {o.customer_name || "WhatsApp Customer"}</div>
                      <div className="text-slate-500 mt-0.5">{o.customer_phone} • {o.delivery_address || "Pickup"}</div>
                      <div className="text-pos-primary font-black mt-1">${parseFloat(o.total_amount || 0).toFixed(2)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleRejectPendingOrder(o.id)}
                        disabled={rejectingOrderId === o.id}
                        className={`px-3 py-2 border rounded-xl font-bold transition-all disabled:opacity-50 ${
                          confirmingRejectId === o.id
                            ? "bg-red-600 text-white border-red-400 animate-pulse font-black"
                            : "bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100"
                        }`}
                      >
                        {rejectingOrderId === o.id
                          ? "Rejecting..."
                          : confirmingRejectId === o.id
                          ? "Tap again to Reject"
                          : "Reject"}
                      </button>
                      <button
                        onClick={() => loadOrderToTicket(o, "WhatsApp")}
                        className="px-4 py-2 bg-pos-primary hover:bg-pos-primary-hover text-white font-black rounded-xl shadow-md cursor-pointer"
                      >
                        Load to Ticket ➔
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* HELD ORDERS MODAL */}
      {activeTabModal === "held" && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl max-h-[80vh] flex flex-col text-slate-900 shadow-2xl">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="text-xl">⏸️</span>
                <h3 className="font-extrabold text-base">Held Orders ({heldOrders.length})</h3>
              </div>
              <button onClick={() => setActiveTabModal(null)} className="text-slate-400 hover:text-slate-900 text-xl font-bold p-1 rounded-lg hover:bg-slate-100 transition cursor-pointer">✕</button>
            </div>
            <div className="p-4 flex-1 overflow-y-auto space-y-3">
              {heldOrders.length === 0 ? (
                <div className="py-12 text-center text-slate-500 text-xs">No held orders right now.</div>
              ) : (
                heldOrders.map((o) => (
                  <div key={o.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                    <div>
                      <div className="font-black text-slate-900 text-sm">Held Order #{o.id}</div>
                      <div className="text-slate-500 mt-0.5">{o.customer_name || "Walk-in"} • ${parseFloat(o.total_amount || 0).toFixed(2)}</div>
                      {o.claimed_terminal && (
                        <div className="mt-1 px-2 py-0.5 bg-amber-50 text-amber-900 border border-amber-300 rounded text-[10px] font-bold inline-flex items-center gap-1">
                          <span>🔒</span> In Use: {o.claimed_by || "Cashier"} ({o.claimed_terminal})
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDeleteHeldOrder(o.id)}
                        disabled={deletingHeldOrderId === o.id}
                        className={`px-3 py-2 border rounded-xl font-bold transition-all disabled:opacity-50 flex items-center gap-1 ${
                          confirmingDeleteHeldId === o.id
                            ? "bg-red-600 text-white border-red-400 animate-pulse font-black"
                            : "bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100"
                        }`}
                      >
                        <span>🗑️</span>
                        <span>
                          {deletingHeldOrderId === o.id
                            ? "Deleting..."
                            : confirmingDeleteHeldId === o.id
                            ? "Tap again to Delete"
                            : "Delete Order"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRestoreHeldTicket(o)}
                        className={`px-4 py-2 text-white font-black rounded-xl shadow-md flex items-center gap-1 cursor-pointer ${
                          o.claimed_terminal && o.claimed_terminal !== posTerminalId
                            ? "bg-amber-600 hover:bg-amber-500"
                            : "bg-pos-primary hover:bg-pos-primary-hover"
                        }`}
                      >
                        <span>{o.claimed_terminal && o.claimed_terminal !== posTerminalId ? "Claim Ticket" : "Restore Ticket"}</span>
                        <span>➔</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ORDER HISTORY MODAL */}
      {activeTabModal === "history" && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col text-slate-900 shadow-2xl">

            {/* HEADER */}
            <div className="p-4 border-b border-slate-200 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <h3 className="font-extrabold text-base">
                  {historyMode === 'shift' ? '📜 Current Shift Orders' : `📅 Orders — ${historyDate}`}
                </h3>
                {historyMode === 'shift' && activeShift && (
                  <span className="text-[10px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded-lg">
                    {activeShift.shift} Shift · Since {new Date(activeShift.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {/* Back to shift button when in date mode */}
                {historyMode === 'date' && (
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryMode('shift');
                      setHistorySearchQuery('');
                      fetchOrderHistory();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 text-xs font-bold transition active:scale-95 cursor-pointer"
                  >
                    ← Current Shift
                  </button>
                )}
                {/* Admin-only Previous Orders button */}
                {isAdmin && historyMode === 'shift' && (
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryMode('date');
                      setHistorySearchQuery('');
                      fetchHistoryByDate(historyDate);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-blue-600/20 text-blue-300 hover:bg-blue-600/40 border border-blue-500/40 text-xs font-bold transition active:scale-95 cursor-pointer flex items-center gap-1"
                  >
                    <span>📅</span>
                    <span>Previous Orders</span>
                  </button>
                )}
                <button onClick={() => setActiveTabModal(null)} className="text-gray-400 hover:text-white font-bold p-1">✕</button>
              </div>
            </div>

            {/* DATE PICKER (admin date mode only) */}
            {historyMode === 'date' && (
              <div className="px-4 pt-3 pb-2 bg-[#0D1018] border-b border-slate-200 flex items-center gap-3">
                <label className="text-xs font-bold text-slate-400 whitespace-nowrap">Select Date:</label>
                <input
                  type="date"
                  value={historyDate}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => {
                    const d = e.target.value;
                    if (d) {
                      setHistoryDate(d);
                      setHistorySearchQuery('');
                      fetchHistoryByDate(d);
                    }
                  }}
                  className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer shadow-xs"
                />
                {isFetchingHistoryDate && (
                  <span className="text-xs text-slate-500 animate-pulse">Loading…</span>
                )}
              </div>
            )}

            {/* SEARCH BAR */}
            <div className="p-3 bg-slate-50 border-b border-slate-200">
              <input
                type="text"
                placeholder="Search by Order #, Customer Name, Phone…"
                value={historySearchQuery}
                onChange={(e) => setHistorySearchQuery(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 font-medium focus:outline-none focus:border-pos-primary shadow-xs"
              />
            </div>
            <div className="p-4 flex-1 overflow-y-auto space-y-4">
              {(() => {
                const filtered = completedOrdersHistory.filter((o) => {
                  if (!historySearchQuery.trim()) return true;
                  const q = historySearchQuery.toLowerCase();
                  return (
                    String(o.id).includes(q) ||
                    (o.customer_name || "").toLowerCase().includes(q) ||
                    (o.customer_phone || "").includes(q) ||
                    (o.order_source || "").toLowerCase().includes(q)
                  );
                });

                if (filtered.length === 0) {
                  return <div className="py-12 text-center text-slate-500 text-xs">No completed orders found.</div>;
                }

                // Group orders by date
                const grouped: Record<string, any[]> = {};
                const sorted = [...filtered].sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

                sorted.forEach((order) => {
                  const d = order.created_at ? new Date(order.created_at) : new Date();
                  const today = new Date();
                  const yesterday = new Date();
                  yesterday.setDate(today.getDate() - 1);

                  const isToday = d.toDateString() === today.toDateString();
                  const isYesterday = d.toDateString() === yesterday.toDateString();

                  const formattedDateStr = d.toLocaleDateString("en-US", {
                    weekday: "long",
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  });

                  let dateHeader = `📅 ${formattedDateStr}`;
                  if (isToday) dateHeader = `📅 Today • ${formattedDateStr}`;
                  else if (isYesterday) dateHeader = `📅 Yesterday • ${formattedDateStr}`;

                  if (!grouped[dateHeader]) grouped[dateHeader] = [];
                  grouped[dateHeader].push(order);
                });

                return (Object.entries(grouped) as [string, any[]][]).map(([dateGroup, ordersGroup]) => (
                  <div key={dateGroup} className="space-y-3">
                    {/* DATE GROUP HEADER */}
                    <div className="sticky top-0 z-10 bg-slate-100 py-2 px-3 border border-slate-200 rounded-xl text-xs font-black text-slate-800 flex items-center justify-between shadow-xs">
                      <span className="truncate">{dateGroup}</span>
                      <span className="text-[10px] font-extrabold text-slate-700 bg-white px-2.5 py-0.5 rounded-lg border border-slate-300 shrink-0">
                        {ordersGroup.length} Order{ordersGroup.length > 1 ? "s" : ""}
                      </span>
                    </div>

                    {/* ORDERS IN THIS DATE GROUP */}
                    <div className="space-y-3 pl-1">
                      {ordersGroup.map((order) => {
                        const stLower = (order.status || "").toLowerCase();
                        const isCompleted =
                          stLower === "completed" ||
                          stLower === "delivered";
                        const isCancelled =
                          stLower === "cancelled" ||
                          stLower === "canceled" ||
                          stLower === "rejected";
                        const isPreordered =
                          Boolean(order.is_scheduled) &&
                          !isCompleted &&
                          !isCancelled &&
                          stLower !== "ready";
                        const displayStatus = isPreordered ? "Pre-ordered" : order.status;
                        const canEdit = !isCompleted && !isCancelled;

                        return (
                          <div
                            key={order.id}
                            onClick={() => {
                              if (canEdit) {
                                loadOrderToTicket(order, order.order_source || "POS");
                                setActiveTabModal(null);
                              }
                            }}
                            className={`p-4 bg-white border border-slate-200 rounded-xl space-y-3 text-xs shadow-xs transition-all ${
                              canEdit
                                ? "hover:border-pos-primary cursor-pointer"
                                : "hover:border-slate-300"
                            }`}
                          >
                            {/* Header Row */}
                            <div className="flex justify-between items-start border-b border-slate-200/60 pb-2.5">
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-black text-slate-900 text-base">Order #{order.id}</span>
                                  <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-extrabold ${
                                    order.order_source === "Toters" ? "bg-[#00C49F] text-black" :
                                    order.order_source === "WhatsApp" ? "bg-[#25D366] text-black" :
                                    order.order_source === "NokNok" ? "bg-[#FF5A5F] text-white" :
                                    order.order_source === "App" ? "bg-[#3B82F6] text-white" :
                                    "bg-pos-primary text-white"
                                  }`}>
                                    {order.order_source || "POS"}
                                  </span>
                                  <span className="text-[10px] bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded font-bold uppercase">
                                    {order.order_type || "pickup"}
                                  </span>
                                  {displayStatus && (
                                    <span className={`text-[10px] px-2 py-0.5 rounded font-extrabold uppercase border ${
                                      isCompleted
                                        ? "bg-slate-100 text-slate-700 border-slate-300"
                                        : isCancelled
                                        ? "bg-rose-50 text-rose-700 border-rose-300"
                                        : isPreordered
                                        ? "bg-amber-50 text-amber-800 border-amber-300"
                                        : "bg-emerald-50 text-emerald-800 border-emerald-300"
                                    }`}>
                                      {displayStatus}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 font-medium">
                                  🕒 {order.created_at ? new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "Time N/A"} • Payment: <strong className="text-slate-800">{order.payment_method || "Cash"}</strong>
                                </div>
                              </div>

                              <div className="text-right flex flex-col items-end gap-1.5">
                                <div className="text-xl font-black text-pos-primary">${parseFloat(order.total_amount || 0).toFixed(2)}</div>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  {canEdit ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        loadOrderToTicket(order, order.order_source || "POS");
                                        setActiveTabModal(null);
                                      }}
                                      className="px-3 py-1.5 bg-[#3B82F6] hover:bg-blue-600 text-white rounded-xl text-[11px] font-extrabold shadow-xs flex items-center gap-1 transition active:scale-95 cursor-pointer"
                                    >
                                      ✏️ Edit in POS
                                    </button>
                                  ) : (
                                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded-lg border border-slate-200">
                                      🔒 {isCompleted ? "Completed" : "Locked"}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleReprintOrder(order);
                                    }}
                                    className="px-3 py-1.5 bg-pos-primary hover:bg-pos-primary-hover text-white rounded-xl text-[11px] font-extrabold shadow-xs flex items-center gap-1 transition active:scale-95 cursor-pointer"
                                  >
                                    🖨️ Reprint
                                  </button>
                                  {!isCancelled && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const items: CanceledItemDetail[] = (order.items || []).map((i: any) => ({
                                          name: i.product_name || i.name || 'Item',
                                          qty: i.quantity || i.qty || 1,
                                          price: i.unit_price || 0
                                        }));
                                        setVoidModalState({
                                          isOpen: true,
                                          orderId: order.id,
                                          items,
                                          voidType: isCompleted ? 'refund' : 'order_cancellation',
                                          onSuccess: () => {
                                            fetchOrderHistory();
                                          }
                                        });
                                      }}
                                      className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-xl text-[11px] font-extrabold shadow-xs flex items-center gap-1 transition active:scale-95 cursor-pointer"
                                      title="Void or Cancel order with FLOW audit"
                                    >
                                      🛡️ Void
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                          {/* Customer Info Box */}
                          {(order.customer_name || order.customer_phone || order.delivery_address) && (
                            <div className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                              {order.customer_name && <div>👤 <strong>Customer:</strong> {order.customer_name}</div>}
                              {order.customer_phone && <div>📞 <strong>Phone:</strong> {order.customer_phone}</div>}
                              {order.delivery_address && <div>🏠 <strong>Delivery Address:</strong> {order.delivery_address}</div>}
                            </div>
                          )}

                          {/* Items Summary */}
                          <div className="space-y-1.5">
                            <div className="font-extrabold text-slate-700 text-[11px] uppercase tracking-wider">Ordered Items:</div>
                            <div className="space-y-1">
                              {(order.items || []).map((item, idx) => (
                                <div key={idx} className="bg-slate-50 border border-slate-200 p-2 rounded-lg flex items-start justify-between text-xs">
                                  <div>
                                    <div className="font-bold text-slate-900">
                                      <span className="text-pos-primary font-black">{item.quantity || item.qty}x</span> {item.product_name || item.name}
                                    </div>
                                    {item.customizations && (() => {
                                      const { addons, removals } = partitionCustomizations(item.customizations);
                                      return (
                                        <div className="text-[10px] space-y-0.5 mt-0.5">
                                          {addons.length > 0 && (
                                            <div className="text-slate-600">
                                              <strong className="text-slate-700">+ Addons:</strong> {addons.join(", ")}
                                            </div>
                                          )}
                                          {removals.length > 0 && (
                                            <div className="text-rose-600 font-extrabold">
                                              <strong>REMOVE:</strong> {removals.join(", ")}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })()}
                                    {item.comment && (
                                      <div className="text-[10px] text-amber-800 italic">Note: {item.comment}</div>
                                    )}
                                  </div>
                                  <span className="font-bold text-slate-800">${((item.unit_price || 0) * (item.quantity || item.qty || 1)).toFixed(2)}</span>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Financial Summary Bar */}
                          <div className="bg-slate-50 border border-slate-200 p-2.5 rounded-xl flex items-center justify-between text-xs text-slate-700 font-semibold">
                            <div>Subtotal: <strong className="text-slate-900">${parseFloat(order.subtotal_amount || 0).toFixed(2)}</strong></div>
                            {parseFloat(order.discount_amount || 0) > 0 && (
                              <div className="text-amber-700">Discount: <strong>-${parseFloat(order.discount_amount).toFixed(2)}</strong></div>
                            )}
                            <div>Delivery Fee: <strong className={parseFloat(order.delivery_fee || 0) > 0 ? "text-blue-700" : "text-slate-500"}>${parseFloat(order.delivery_fee || 0).toFixed(2)}</strong></div>
                            <div>Total: <strong className="text-pos-primary font-black text-sm">${parseFloat(order.total_amount || 0).toFixed(2)}</strong></div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  </div>
                ));
              })()}
            </div>
          </div>
        </div>
      )}


    
      {/* UNMAPPED BRANCH BLOCKING ALERT */}
      {!isResolvingBranch && branchMappingError && (
        <BranchMappingAlert
          branchName={selectedTerminalBranch || activeCashier?.branch || user?.branch || "All"}
          errorMessage={branchMappingError}
          restaurantName={user?.restaurants?.name || (user?.restaurant_id === '4c0ed960-e459-42c4-962f-41229a2d3783' ? 'The Bistro' : 'Neo Beirut')}
          availableBranches={availableCommerceBranches}
          onSelectBranch={handleSelectTerminalBranch}
          onRetry={() => resolveActiveBranch()}
          onExit={onExit}
        />
      )}



      {/* STAFF MEAL EMPLOYEE SELECTION MODAL (MANDATORY CUSTOMER FOR STAFF MEAL) */}
      <StaffMealEmployeeModal
        isOpen={isStaffMealModalOpen}
        onClose={() => {
          setIsStaffMealModalOpen(false);
          setPendingStaffMealProduct(null);
        }}
        onSelectEmployee={(emp) => {
          setSelectedStaffMealEmployee(emp);
          setCustomerName(emp.name);
          if (emp.phone) setCustomerPhone(emp.phone);
          setValidationError("");
          if (pendingStaffMealProduct) {
            const prodToAdd = pendingStaffMealProduct;
            setPendingStaffMealProduct(null);
            handleQuickAddProduct(prodToAdd, true);
          }
        }}
        selectedEmployee={selectedStaffMealEmployee}
        restaurantId={currentRestaurantId}
        branchName={currentBranchName}
      />

      {/* TERMINAL PAYMENT & DUAL CURRENCY CHANGE MODAL */}
      <TerminalPaymentModal
        isOpen={isTerminalPaymentModalOpen}
        onClose={() => setIsTerminalPaymentModalOpen(false)}
        isShiftOpen={isShiftOpen}
        onOpenShift={() => setIsOpenShiftModalOpen(true)}
        isStaffMealOrder={hasStaffMealItem}
        staffMealEmployeeName={selectedStaffMealEmployee?.name || ""}
        onOpenStaffMealPicker={() => setIsStaffMealModalOpen(true)}
        totalUsd={total}
        subtotal={subtotal}
        discountAmount={discountAmount}
        discountType={discountType}
        discountValInput={discountValInput}
        discountIsPercent={discountIsPercent}
        selectedDiscountRule={selectedDiscountRule}
        applicableDiscounts={applicableDiscounts}
        currentRestaurantName={currentRestaurantName}
        currentBranchName={currentBranchName}
        onApplyDiscount={(type, val, isPct, rule) => {
          const doApply = () => {
            setDiscountType(type);
            setDiscountValInput(Number(val) || 0);
            setDiscountIsPercent(isPct);
            setSelectedDiscountRule(rule);
          };

          if (type === 'none') {
            doApply();
            return;
          }

          const staffUser = activeCashier || user;
          if (hasPosPermission(staffUser, 'apply_discount')) {
            doApply();
          } else {
            setSupervisorAuthRequest({
              actionKey: 'apply_discount',
              actionTitle: `Apply ${isPct ? `${val}%` : `$${val}`} Discount`,
              tableNumber: activeTableContext?.tableCode || null,
              orderId: editingOrderId || activeTableContext?.orderId || null,
              previousValue: discountType,
              newValue: { type, val, isPct, ruleName: rule?.name },
              requireReason: true,
              defaultReason: rule?.name || 'Discount authorization',
              onAuthorized: async () => {
                doApply();
              }
            });
          }
        }}
        exchangeRate={exchangeRate}
        isTable={Boolean(activeTableContext)}
        tableCode={activeTableContext?.tableCode}
        guestCount={activeTableContext?.guestCount}
        waiterName={activeTableContext?.waiterName || user?.name}
        orderType={orderType}
        isSubmitting={isSubmitting}
        customerName={customerName?.trim() === "." ? "" : customerName}
        customerPhone={customerPhone}
        billingType={billingType}
        companyName={customerCompanyName}
        companyMof={customerCompanyMof}
        companyAddress={customerCompanyAddress}
        onBillingTypeChange={(next) => setBillingType(next)}
        onSelectCustomerFromModal={handleSelectCustomer}
        onOpenCustomerModal={() => {
          setCustomerSearchTab("name");
          setIsCustomerSearchOpen(true);
        }}
        scheduledOrderDate={scheduledOrderDate}
        scheduledOrderTime={scheduledOrderTime}
        scheduledOrderNote={scheduledOrderNote}
        onHoldOrder={async (sched) => {
          if (sched) {
            if (sched.scheduledDate) setScheduledOrderDate(sched.scheduledDate);
            if (sched.scheduledTime !== undefined) setScheduledOrderTime(sched.scheduledTime);
            if (sched.scheduledNote !== undefined) setScheduledOrderNote(sched.scheduledNote);
          }
          await handleHoldOrder(sched);
        }}
        onConfirmPayment={async (paymentDetails) => {
          if (paymentDetails.scheduledOrderDate) setScheduledOrderDate(paymentDetails.scheduledOrderDate);
          if (paymentDetails.scheduledOrderTime !== undefined) setScheduledOrderTime(paymentDetails.scheduledOrderTime || "");
          if (paymentDetails.scheduledOrderNote !== undefined) setScheduledOrderNote(paymentDetails.scheduledOrderNote || "");
          if (paymentDetails.customerPhone && !customerPhone) setCustomerPhone(paymentDetails.customerPhone);
          if (paymentDetails.customerName && (!customerName || customerName === ".")) setCustomerName(paymentDetails.customerName);
          await handleFinalizePayment(paymentDetails);
        }}
        onPrintBill={handlePrintBillFromPaymentModal}
      />

      {isOrderSetupOpen && !activeTableContext && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3">
          <section role="dialog" aria-modal="true" aria-labelledby="order-setup-title" className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 space-y-2.5 text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h2 id="order-setup-title" className="text-base font-black text-slate-900">Order type & customer</h2>
              <button type="button" onClick={() => setIsOrderSetupOpen(false)} aria-label="Close order setup" className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-base font-bold transition cursor-pointer">✕</button>
            </div>
                <div className="space-y-1.5">
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Origin</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-2 bg-slate-100 rounded-xl border border-slate-200">
                    {['Store', 'WhatsApp', 'App', 'Toters', 'NokNok'].map(origin => {
                      const source = !selectedChannel || ['POS', 'Pick-up', 'Phone', 'Delivery'].includes(selectedChannel) ? 'Store' : selectedChannel;
                      return <button key={origin} type="button" onClick={() => handleSelectChannelSource(origin)} aria-pressed={source === origin}
                        className={'min-h-[44px] px-3 rounded-xl text-sm font-black transition cursor-pointer ' + (source === origin ? 'bg-pos-primary text-white shadow-xs' : 'text-slate-700 hover:bg-white')}>{origin}</button>;
                    })}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Type</h3>
                  <div className="grid grid-cols-2 gap-2">
                    {['pickup', 'delivery'].map(type => <button key={type} type="button" aria-pressed={orderType === type}
                      onClick={() => { setOrderType(type); if (type === 'pickup') setDeliveryFee(0); setValidationError(''); }}
                      className={'min-h-[44px] rounded-xl text-sm font-black border transition cursor-pointer ' + (orderType === type ? 'bg-pos-primary text-white border-pos-primary shadow-xs' : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200')}>{type === 'pickup' ? 'Pickup' : 'Delivery'}</button>)}
                  </div>
                </div>

                {/* CUSTOMER SELECTION BUTTON & POPUP TRIGGER */}
                <div className="pt-1 border-t border-slate-200/60 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCustomerSearchOpen(true)}
                    className={`flex-1 min-h-[44px] px-3 rounded-xl border flex items-center justify-between text-xs font-bold transition active:scale-98 cursor-pointer shadow-xs ${
                      customerName || customerPhone
                        ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                        : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                    title="Customer Search (Phone & Name)"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-amber-500 text-sm">👤</span>
                      <span className="truncate font-black text-xs">
                        {customerName
                          ? `${customerName}${customerPhone ? ` • ${customerPhone}` : ''}`
                          : customerPhone
                          ? customerPhone
                          : 'Customer'}
                      </span>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-200 text-slate-700 border border-slate-300 font-bold uppercase tracking-wider flex-shrink-0">
                      {customerName || customerPhone ? 'Change' : '+ Add'}
                    </span>
                  </button>

                  {customerPhone && customerPhone.trim().length >= 6 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomer360State({
                          isOpen: true,
                          callEvent: null,
                          phone: customerPhone.trim(),
                          customerId: selectedCustomerId || null,
                        });
                      }}
                      className="min-h-[44px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black tracking-wide transition cursor-pointer flex-shrink-0"
                      title="Open Customer 360° Profile"
                    >
                      360°
                    </button>
                  )}

                  {(customerName || customerPhone) && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerName('');
                        setCustomerPhone('');
                        setDeliveryAddress('');
                        resetCustomerCompanyBilling();
                        setSelectedCustomerId(null);
                        setSelectedCustomerAddressId(null);
                        setDetectedWaLocation(null);
                      }}
                      className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-300 hover:border-rose-300 text-xs font-bold transition cursor-pointer flex-shrink-0"
                      title="Clear customer"
                    >
                      ✕
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsRequestsModalOpen(true)}
                    className={`min-h-[44px] px-3 rounded-xl border flex items-center gap-1.5 text-xs font-black transition active:scale-98 cursor-pointer flex-shrink-0 shadow-xs ${
                      totalDueRemindersCount > 0
                        ? 'bg-indigo-600 hover:bg-indigo-700 border-indigo-600 text-white'
                        : 'bg-white hover:bg-indigo-50 border-slate-200 hover:border-indigo-300 text-indigo-700'
                    }`}
                    title="Client Requests & Daily Reminders"
                  >
                    <span>📋 Requests</span>
                    {totalDueRemindersCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black leading-none">
                        {totalDueRemindersCount}
                      </span>
                    )}
                  </button>
                </div>

                {(orderType === "delivery" || customerPhone || customerName) && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] font-bold text-slate-600">
                      Customer Name {orderType === "delivery" ? '*' : ''}
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => { setCustomerName(e.target.value); setValidationError(null); }}
                        onClick={() => { setCustomerSearchTab('name'); setIsCustomerSearchOpen(true); }}
                        readOnly
                        inputMode="none"
                        placeholder="Tap to enter / search name"
                        className="mt-1 w-full bg-white border border-slate-300 rounded-lg min-h-[44px] px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-pos-primary shadow-xs"
                      />
                    </label>
                    <label className="text-[11px] font-bold text-slate-600">
                      Phone Number
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        onClick={() => { setCustomerSearchTab('phone'); setIsCustomerSearchOpen(true); }}
                        readOnly
                        inputMode="none"
                        placeholder="Tap to enter / search phone"
                        className="mt-1 w-full bg-white border border-slate-300 rounded-lg min-h-[44px] px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-pos-primary shadow-xs"
                      />
                    </label>
                  </div>
                )}

                {customerCompanyName && (
                  <div className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                    billingType === 'company'
                      ? 'bg-indigo-50 border-indigo-300'
                      : 'bg-slate-50 border-slate-200'
                  }`}>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-black uppercase tracking-wider text-indigo-700">
                        {billingType === 'company' ? '🏢 Receipt Under Company' : '👤 Receipt Under Personal Name'}
                      </div>
                      <div className="text-xs font-black text-slate-900 truncate">
                        {customerCompanyName}
                        {customerCompanyMof ? ` · MOF: ${customerCompanyMof}` : ''}
                      </div>
                      {customerCompanyAddress && (
                        <div className="text-[10px] text-slate-600 truncate">{customerCompanyAddress}</div>
                      )}
                    </div>
                    <div className="flex items-center bg-white p-0.5 rounded-lg border border-slate-200 shrink-0">
                      <button
                        type="button"
                        onClick={() => setBillingType('personal')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-black transition cursor-pointer ${
                          billingType !== 'company'
                            ? 'bg-[#1e5c4f] text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Personal
                      </button>
                      <button
                        type="button"
                        onClick={() => setBillingType('company')}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-black transition cursor-pointer ${
                          billingType === 'company'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Company
                      </button>
                    </div>
                  </div>
                )}
                  {/* WHATSAPP LOCATION DETECTED BADGE / AUTO-FILL PROMPT */}
                  {detectedWaLocation && (
                    <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-2.5 flex items-center justify-between text-xs shadow-xs animate-fade-in">
                      <div className="flex-1 min-w-0 pr-2">
                        <div className="font-black text-emerald-800 flex items-center gap-1.5 text-[11px]">
                          <span>📍</span>
                          <span>WhatsApp Location Received</span>
                          <span className="text-[9px] bg-emerald-200 text-emerald-900 px-1.5 py-0.5 rounded-full font-bold">
                            {detectedWaLocation.receivedMinutesAgo <= 1 ? "Just now" : `${detectedWaLocation.receivedMinutesAgo}m ago`}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-600 truncate mt-0.5">
                          {detectedWaLocation.address} {detectedWaLocation.distanceKm ? `• ${detectedWaLocation.distanceKm} km` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setOrderType("delivery");
                          const fullAddr = detectedWaLocation.address && detectedWaLocation.mapUrl
                            ? `${detectedWaLocation.address} [Maps Pin: ${detectedWaLocation.mapUrl}]`
                            : (detectedWaLocation.mapUrl || detectedWaLocation.address || "");
                          setDeliveryAddress(fullAddr);
                          if (detectedWaLocation.deliveryFee !== undefined && detectedWaLocation.deliveryFee !== null) {
                            setDeliveryFee(detectedWaLocation.deliveryFee);
                          }
                        }}
                        className="bg-pos-primary hover:bg-pos-primary-hover text-white text-[11px] font-black px-2.5 py-1.5 rounded-lg shadow-xs shrink-0 flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
                      >
                        <span>⚡ Auto-Fill</span>
                        {detectedWaLocation.deliveryFee !== undefined && (
                          <span>(${detectedWaLocation.deliveryFee?.toFixed(2)})</span>
                        )}
                      </button>
                    </div>
                  )}

                  {/* DELIVERY ADDRESS / LOCATION TEXTAREA (Only visible for delivery orders with a selected customer) */}
                  {orderType === "delivery" && (
                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-bold text-slate-600">
                          📍 Delivery Address / Map Link:
                        </label>
                        {deliveryAddress && (
                          <button
                            type="button"
                            onClick={() => setDeliveryAddress("")}
                            className="text-[10px] text-slate-500 hover:text-rose-600 font-bold"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={2}
                        placeholder="Street, Bldg, Floor, or paste WhatsApp / Google Maps link..."
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 placeholder-slate-400 font-medium focus:outline-none focus:border-pos-primary resize-none shadow-xs"
                      />
                    </div>
                  )}


            {validationError && <p role="alert" className="text-sm text-rose-600 font-bold">{validationError}</p>}
            <button type="button" onClick={() => { if (validateOrder()) setIsOrderSetupOpen(false); }} className="w-full min-h-[44px] rounded-xl bg-pos-primary hover:bg-pos-primary-hover text-white text-sm font-black cursor-pointer shadow-md">Done</button>
          </section>
        </div>
      )}

      {isSavingTableNavigation && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center pt-20 bg-black/10" role="status" aria-live="polite" aria-busy="true">
          <div className="rounded-xl bg-amber-50 border border-amber-300 px-5 py-3 text-sm font-bold text-amber-900 shadow-xl">
            Saving table order…
          </div>
        </div>
      )}
      {/* CUSTOMER SEARCH MODAL (PHONE & NAME KEYPADS) */}
      <CustomerSearchModal
        isOpen={isCustomerSearchOpen}
        onClose={() => setIsCustomerSearchOpen(false)}
        onSelectCustomer={handleSelectCustomer}
        onOpenCustomer360={(c) => {
          if (!c.customer_phone) return;
          setCustomer360State({
            isOpen: true,
            callEvent: null,
            phone: c.customer_phone,
            customerId: null,
          });
        }}
        initialPhone={customerPhone}
        initialName={customerName}
        initialTab={customerSearchTab}
        restaurantId={currentRestaurantId}
      />

      {/* FULL MENU PRODUCT SEARCH MODAL WITH TOUCH KEYBOARD */}
      <ProductSearchModal
        isOpen={isProductSearchModalOpen}
        onClose={() => setIsProductSearchModalOpen(false)}
        onSelectProduct={(prod) => handleQuickAddProduct(prod)}
        productsCatalog={products}
        restaurantId={currentRestaurantId}
        conceptId={workspaceState.activeConcept.id}
        isProduct86d={isProduct86d}
      />

      {/* LONG-PRESS PRODUCT DETAILS POPUP */}
      <PosProductDetailsModal
        product={previewProduct?.product || null}
        channel={selectedChannel}
        isUnavailable={previewProduct?.isUnavailable}
        onClose={() => setPreviewProduct(null)}
      />

      {/* NEW ORDER FROM APP NOTIFICATION POPUP */}
      <NewAppOrderNotificationModal
        order={incomingAppOrderAlert}
        pendingCount={incomingAppOrderCount}
        onDismiss={dismissIncomingAppOrderAlert}
        onViewOrders={() => {
          dismissAllIncomingAppOrderAlerts();
          setPosActiveView("orders");
        }}
      />

      {/* FLOW CONNECT PHASE 2: NON-BLOCKING INCOMING CALL POPUP */}
      <IncomingCallPopup
        call={incomingCallAlert}
        pendingCount={incomingCallCount}
        activeConceptId={workspaceState.activeConcept.id}
        hasActiveOrderInCart={ticketItems.length > 0}
        onDismiss={dismissIncomingCallAlert}
        onOpenCustomer360={(call) => {
          setCustomer360State({
            isOpen: true,
            callEvent: call,
            phone: call.phone_e164,
            customerId: call.matched_customer_id || call.customer_snapshot?.customer_id || null,
          });
        }}
        onCreateOrderForExisting={(selection) => {
          void applyIncomingCallToOrder(selection);
        }}
        onCreateNewCustomerAndOrder={async ({ callEvent, conceptId, name, phone, deliveryAddress: addr }) => {
          const created = await createCustomerFromIncomingCall({
            restaurantId: currentRestaurantId,
            conceptId,
            phone,
            name,
            deliveryAddress: addr,
          });
          await applyIncomingCallToOrder({
            callEvent,
            conceptId,
            customerId: created.customer_id,
            customerName: created.name,
            customerPhone: created.phone,
            deliveryAddress: created.delivery_address || addr,
            addressId: created.address_id || null,
            callSource: callEvent.call_source,
          });
        }}
      />

      {/* FLOW CONNECT + FLOW LOYALTY: CUSTOMER 360° PROFILE DRAWER */}
      <Customer360Drawer
        isOpen={customer360State.isOpen}
        onClose={() => setCustomer360State((prev) => ({ ...prev, isOpen: false }))}
        staffContext={
          (activeCashier?.id || user?.id) && currentRestaurantId
            ? {
                employeeId: String(activeCashier?.id || user?.id),
                restaurantId: String(currentRestaurantId),
                branchId: commerceBranchLink?.flow_branch_id || currentBranchId || null,
                terminalId: persistentTerminalId || null,
              }
            : null
        }
        activeConceptId={workspaceState.activeConcept.id}
        activeConceptName={workspaceState.activeConcept.display_name || workspaceState.activeConcept.name || 'NÉO'}
        selectedChannel={selectedChannel || 'POS'}
        callEvent={customer360State.callEvent}
        initialPhone={customer360State.phone}
        initialCustomerId={customer360State.customerId}
        hasActiveOrderInCart={ticketItems.length > 0}
        activeCartContext={{
          itemCount: ticketItems.length,
          customerId: selectedCustomerId,
          customerPhone,
          customerName,
          isDineIn: Boolean(activeTableContext),
        }}
        catalogProducts={products as any[]}
        isProduct86d={isProduct86d}
        onStartNewOrder={(payload) => {
          void applyCustomer360OrderContext(payload, true);
        }}
        onSelectDeliveryAddress={handleSelectAddressFrom360}
        onAddProductToCart={handleAddProductFrom360}
        onRepeatOrder={handleRepeatOrderFrom360}
        onCreateCustomerExplicit={createCustomerFromIncomingCall}
      />

      {/* CLIENT REQUESTS MODAL */}
      <CustomerRequestsModal
        isOpen={isRequestsModalOpen}
        onClose={() => setIsRequestsModalOpen(false)}
        requests={customerRequests}
        loading={customerRequestsLoading}
        tableMissing={customerRequestsTableMissing}
        duePreOrderCount={duePreOrders.length}
        onOpenDailyReminder={() => setIsDailyReminderOpen(true)}
        onRefresh={() => refreshCustomerRequestsAndReminders()}
        restaurantId={currentRestaurantId}
        conceptId={workspaceState.activeConcept.id}
        conceptName={workspaceState.activeConcept.name}
        branchId={currentBranchId || commerceBranchLink?.flow_branch_id}
        staffName={activeCashier?.name || user?.name || 'Cashier'}
        initialCustomer={
          customerName || customerPhone
            ? {
                id: selectedCustomerId,
                name: customerName,
                phone: customerPhone,
              }
            : null
        }
      />

      {/* DAILY DEADLINE REMINDER POPUP (CLIENT REQUESTS + PRE-ORDERS) */}
      <DailyDeadlineReminderModal
        isOpen={isDailyReminderOpen && Boolean(activeCashier)}
        onClose={() => setIsDailyReminderOpen(false)}
        dueRequests={dueCustomerRequests}
        duePreOrders={duePreOrders}
        staffName={activeCashier?.name || user?.name || 'Cashier'}
        onRefresh={() => refreshCustomerRequestsAndReminders()}
        onOpenPreOrder={(po) => {
          setIsDailyReminderOpen(false);
          if (isOrderAlreadySettled(po.rawOrder)) {
            setPosActiveView('orders');
            return;
          }
          setPosActiveView('sell');
          loadOrderToTicket(po.rawOrder, po.order_source || 'POS');
        }}
        onOpenAddRequest={() => setIsRequestsModalOpen(true)}
      />

      {/* OVERDUE SHIFT ALERT MODAL */}
      <OverdueShiftModal
        onResolveTables={() => { setIsOverdueModalOpen(false); setPosActiveView("tables"); }}
        onResolveOrders={() => { setIsOverdueModalOpen(false); setPosActiveView("orders"); }}
        isOpen={isOverdueModalOpen && Boolean(activeShift)}
        shift={activeShift}
        cashierName={activeCashier?.name || user?.name || "Cashier"}
        onDismiss={() => setIsOverdueModalOpen(false)}
        onCloseShiftNow={() => {
          setIsOverdueModalOpen(false);
          setIsCloseShiftModalOpen(true);
        }}
        onHoldShift={handleHoldShift}
      />

      {/* MANAGER HELD SHIFTS AUDIT MODAL */}
      <ManagerHeldShiftsModal
        isOpen={isManagerHeldShiftsModalOpen}
        onClose={() => setIsManagerHeldShiftsModalOpen(false)}
        heldShifts={heldShifts}
        branchName={commerceBranchLink?.flow_branch_name || user?.branch || currentBranchName}
        onRefresh={refreshHeldShifts}
        onAuditShift={(heldShift) => {
          setAuditShiftTarget(heldShift);
          setIsManagerHeldShiftsModalOpen(false);
          setIsCloseShiftModalOpen(true);
        }}
      />

      {/* OPEN SHIFT CASH MODAL */}
      <OpenShiftModal
        isOpen={isOpenShiftModalOpen}
        onClose={() => setIsOpenShiftModalOpen(false)}
        branchName={commerceBranchLink?.flow_branch_name || user?.branch || "Cloud Kitchen"}
        cashierName={activeCashier?.name || user?.name || "Cashier"}
        concept={workspaceState.activeConcept}
        isDeliveryConcept={!isRestaurantMode}
        onConfirm={handleOpenShift}
        allowedShift={shiftEligibility.allowedShift}
        isAmEnabled={shiftEligibility.isAmEnabled}
        isPmEnabled={shiftEligibility.isPmEnabled}
        eligibilityReason={shiftEligibility.reason}
        statusLoading={shiftEligibilityLoading}
        statusError={shiftEligibilityError}
        prefillUsd={shiftEligibility.prefillUsd}
        prefillLbp={shiftEligibility.prefillLbp}
        prefillSource={shiftEligibility.prefillSource}
        onSwitchUser={() => {
          setIsOpenShiftModalOpen(false);
          setIsSecurityModalOpen(true);
        }}
      />


      {/* PHASE 6 CLOSE SHIFT CASH MODAL — only mount when shift data is available */}
      {(isCloseShiftModalOpen && (auditShiftTarget || activeShift)) && (
        <CloseShiftModal
          isOpen={isCloseShiftModalOpen}
          onClose={() => {
            setIsCloseShiftModalOpen(false);
            setAuditShiftTarget(null);
          }}
          shift={auditShiftTarget || activeShift}
          branchName={commerceBranchLink?.flow_branch_name || user?.branch || "Cloud Kitchen"}
          branchId={commerceBranchLink?.flow_branch_id}
          externalBranchId={commerceBranchLink?.external_branch_id || undefined}
          locationKey={commerceBranchLink?.location_key || "cloud-kitchen"}
          terminalId={(auditShiftTarget || activeShift)?.terminal_id || persistentTerminalId}
          cashierName={activeCashier?.name || user?.name || "Cashier"}
          cashierId={activeCashier?.id || user?.id}
          onHoldShift={auditShiftTarget ? undefined : handleHoldShift}
          onShiftClosed={async (closedShift, recon) => {
            const wasAuditTarget = Boolean(auditShiftTarget);
            setLastClosedShift(closedShift);
            setShiftReportData(recon);
            setReportModalMode('CLOSE');
            setAuditShiftTarget(null);
            if (!wasAuditTarget) {
              setHasPromptedShiftClosed(true);
              setIsCloseShiftModalOpen(false);
              setIsOpenShiftModalOpen(false);
              await handleTerminalLogout();
              return;
            }
            setIsShiftReportModalOpen(true);
            await checkShift();
            await refreshHeldShifts();
            setHasPromptedShiftClosed(false);
          }}
        />
      )}

      {/* DAILY PAYMENTS MODAL (Cash In/Out, Supplier Payments, Delivery Expenses) */}
      <DailyPaymentsModal
        isOpen={isDailyPaymentsModalOpen}
        onClose={() => setIsDailyPaymentsModalOpen(false)}
        branchName={currentBranchName || commerceBranchLink?.flow_branch_name || user?.branch || "Cloud Kitchen"}
        branchId={currentBranchId}
        cashierName={activeCashier?.name || user?.name || "Cashier"}
        activeShiftName={activeShift?.shift || 'AM'}
        activeShiftDate={activeShift?.date}
        activeShiftId={activeShift?.id}
        activeShiftOpenedAt={activeShift?.opened_at || activeShift?.created_at}
        systemExchangeRate={exchangeRate}
        restaurantId={currentRestaurantId}
        conceptId={workspaceState.activeConcept.id}
        isShiftOpen={isShiftOpen}
      />

      {/* ON ACCOUNT DUES & SETTLEMENTS (collect client / staff meal balances) */}
      <AccountDuesModal
        isOpen={isAccountDuesModalOpen}
        onClose={() => setIsAccountDuesModalOpen(false)}
        restaurantId={currentRestaurantId}
        branchId={currentBranchId || commerceBranchLink?.flow_branch_id}
        branchName={currentBranchName || commerceBranchLink?.flow_branch_name || user?.branch || "Cloud Kitchen"}
        conceptId={workspaceState.activeConcept.id}
        shiftId={activeShift?.id || null}
        shiftLabel={activeShift?.shift || 'AM'}
        shiftDate={activeShift?.date ? String(activeShift.date).slice(0, 10) : undefined}
        exchangeRate={exchangeRate}
        cashierName={activeCashier?.name || user?.name || "Cashier"}
        cashierId={activeCashier?.id || user?.id || null}
        isShiftOpen={isShiftOpen}
      />

      {/* SUPPLIER INVOICES MODAL (Stage E: AI Scan, Product Match, Posting & Receiving) */}
      <SupplierInvoicesModal
        isOpen={isSupplierInvoicesModalOpen}
        onClose={() => setIsSupplierInvoicesModalOpen(false)}
        branchName={currentBranchName || commerceBranchLink?.flow_branch_name || user?.branch || "Cloud Kitchen"}
        branchId={currentBranchId}
        restaurantId={currentRestaurantId}
        cashierName={activeCashier?.name || user?.name || "Cashier"}
        userRole={activeCashier?.role || user?.role || "cashier"}
        userId={activeCashier?.id || user?.id}
      />

      {/* PHASE 6 DAILY BRANCH STORE CONTROL DASHBOARD */}
      {isDailyControlOpen && (
        <DailyBranchControlScreen
          branchIdentifier={commerceBranchLink?.flow_branch_id || commerceBranchLink?.flow_branch_name || user?.branch || "Cloud Kitchen"}
          branchName={commerceBranchLink?.flow_branch_name || user?.branch || "Cloud Kitchen"}
          conceptId={workspaceState.activeConcept.id}
          conceptName={workspaceState.activeConcept.name}
          onClose={() => setIsDailyControlOpen(false)}
          onSelectShiftReport={async (selectedShift) => {
            const aliases = await getDrawerTerminalAliases(selectedShift.branch_id || currentBranchId, selectedShift.terminal_id || persistentTerminalId);
            const period = await loadShiftReportingPeriod(selectedShift, aliases);
            const res = await calculateShiftReconciliation({
              locationKey: commerceBranchLink?.location_key || 'cloud-kitchen',
              shiftId: selectedShift.id,
              startTime: period.startTime,
              endTime: period.endTime,
              endExclusive: true,
              terminalIds: aliases,
              branchId: selectedShift.branch_id || currentBranchId,
              externalBranchId: commerceBranchLink?.external_branch_id,
              restaurantId: selectedShift.restaurant_id || currentRestaurantId,
              conceptId: selectedShift.concept_id,
              openingUsd: Number(selectedShift.opening_usd || 0),
              openingLbp: Number(selectedShift.opening_lbp || 0)
            });
            if (res.success && res.summary) {
              setLastClosedShift(selectedShift);
              setShiftReportData(res.summary);
              setReportModalMode('CLOSE');
              setIsShiftReportModalOpen(true);
            }
          }}
        />
      )}

      {/* PHASE 6 SHIFT REPORT MODAL (X Report & Shift Close Report) */}
      <ShiftReportModal
        isOpen={isShiftReportModalOpen}
        onClose={() => {
          setIsShiftReportModalOpen(false);
          if (reportModalMode === 'CLOSE' && !isShiftOpen && !isDailyControlOpen) {
            setIsOpenShiftModalOpen(true);
            setHasPromptedShiftClosed(true);
          }
        }}
        shift={reportModalMode === 'X' ? activeShift : (lastClosedShift || activeShift)}
        reconciliation={shiftReportData}
        isXReport={reportModalMode === 'X'}
      />

      {/* PHASE 6 PILOT OPERATIONAL INCIDENT LOG */}
      <PilotIncidentLog
        incidents={pilotIncidents}
        onClearIncidents={() => setPilotIncidents([])}
      />

      {/* FLOW VOID TRANSACTION MODAL */}
      <VoidItemModal
        isOpen={voidModalState.isOpen}
        onClose={() => setVoidModalState(prev => ({ ...prev, isOpen: false }))}
        orderId={voidModalState.orderId}
        tableLabel={voidModalState.tableNumber || (activeTableContext ? `Table ${activeTableContext.tableCode}` : null)}
        items={voidModalState.items}
        currentUser={activeCashier || user}
        voidType={voidModalState.voidType}
        onConfirmVoid={handleExecuteVoid}
      />

      {/* CASHIER PIN LOCK & SWITCH MODAL */}
      {isCashierModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-sm p-6 shadow-2xl flex flex-col items-center text-center text-slate-900 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-2xl mb-3 text-[#1e5c4f] shadow-xs">
              🔒
            </div>
            <h3 className="text-lg font-black text-slate-900">Switch Cashier</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4 font-medium">
              Enter your 4-digit FLOW PIN code to sign in to this terminal.
            </p>

            {/* PIN display dots */}
            <div className="flex items-center justify-center gap-3 mb-4">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`w-4 h-4 rounded-full border-2 transition-all ${
                    pinInput.length > idx
                      ? "bg-[#1e5c4f] border-[#1e5c4f] scale-110 shadow-xs"
                      : "border-slate-300 bg-slate-100"
                  }`}
                />
              ))}
            </div>

            {pinError && (
              <div className="mb-3 text-xs font-bold text-rose-800 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl">
                ⚠️ {pinError}
              </div>
            )}

            {/* Numeric Keypad */}
            <div className="grid grid-cols-3 gap-2 w-full max-w-[240px] mb-4">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => {
                    if (pinInput.length < 4) {
                      const next = pinInput + digit;
                      setPinInput(next);
                      if (next.length === 4) handleCashierPinSubmit(next);
                    }
                  }}
                  className="h-12 bg-white hover:bg-slate-50 active:scale-95 text-slate-900 border border-slate-200 font-black text-lg rounded-xl transition shadow-xs cursor-pointer"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPinInput('')}
                className="h-12 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 font-bold text-xs rounded-xl transition border border-slate-200 cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pinInput.length < 4) {
                    const next = pinInput + '0';
                    setPinInput(next);
                    if (next.length === 4) handleCashierPinSubmit(next);
                  }
                }}
                className="h-12 bg-white hover:bg-slate-50 active:scale-95 text-slate-900 border border-slate-200 font-black text-lg rounded-xl transition shadow-xs cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => setPinInput(prev => prev.slice(0, -1))}
                className="h-12 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-base rounded-xl transition border border-slate-200 cursor-pointer"
              >
                ⌫
              </button>
            </div>

            <div className="flex gap-2 w-full">
              <button
                type="button"
                onClick={() => { setIsCashierModalOpen(false); setPinInput(''); setPinError(''); }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl border border-slate-300 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleCashierPinSubmit()}
                disabled={pinInput.length === 0 || isVerifyingPin}
                className="flex-1 py-2.5 bg-[#1e5c4f] hover:bg-[#16473D] disabled:opacity-40 text-white font-black text-xs rounded-xl transition shadow-md cursor-pointer"
              >
                {isVerifyingPin ? "Verifying..." : "Confirm PIN"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RESTAURANT & BRANCH DISCOUNT MANAGER MODAL */}
      <DiscountManagerModal
        isOpen={isDiscountManagerOpen}
        onClose={() => setIsDiscountManagerOpen(false)}
        restaurantId={currentRestaurantId}
        restaurantName={currentRestaurantName}
        currentBranchId={currentBranchId}
        currentBranchName={currentBranchName}
        onDiscountsUpdated={(newDiscounts) => {
          setRestaurantDiscounts(newDiscounts);
        }}
      />

      {/* QUICK DISCOUNT PRESETS MODAL (OVRLOAD / WICKD / RESTAURANT) */}
      {isDiscountPresetsModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-[#181C24] border border-[#262D3D] rounded-2xl w-full max-w-sm p-4 space-y-3 text-white shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-[#262D3D] pb-2">
              <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
                <span>🏷️</span> Apply Discount Preset
              </h3>
              <button
                type="button"
                onClick={() => setIsDiscountPresetsModalOpen(false)}
                className="text-gray-400 hover:text-white font-bold p-1 text-sm rounded-lg hover:bg-slate-800 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => applyManualDiscount("none")}
                className={`p-3 bg-[#0F1115] border rounded-xl text-center text-gray-300 hover:text-white transition cursor-pointer ${
                  discountType === 'none' ? 'border-[#eb660c] text-white ring-1 ring-[#eb660c]' : 'border-[#262D3D] hover:border-[#eb660c]'
                }`}
              >
                None (0%)
              </button>
              <button
                type="button"
                onClick={() => applyManualDiscount("5%")}
                className={`p-3 bg-[#0F1115] border rounded-xl text-center text-white transition cursor-pointer ${
                  discountType === '5%' ? 'border-[#eb660c] ring-1 ring-[#eb660c]' : 'border-[#262D3D] hover:border-[#eb660c]'
                }`}
              >
                5% Off
              </button>
              <button
                type="button"
                onClick={() => applyManualDiscount("10%")}
                className={`p-3 bg-[#0F1115] border rounded-xl text-center text-white transition cursor-pointer ${
                  discountType === '10%' ? 'border-[#eb660c] ring-1 ring-[#eb660c]' : 'border-[#262D3D] hover:border-[#eb660c]'
                }`}
              >
                10% Off
              </button>
              <button
                type="button"
                onClick={() => applyManualDiscount("20%")}
                className={`p-3 bg-[#0F1115] border rounded-xl text-center text-white transition cursor-pointer ${
                  discountType === '20%' ? 'border-[#eb660c] ring-1 ring-[#eb660c]' : 'border-[#262D3D] hover:border-[#eb660c]'
                }`}
              >
                20% Off
              </button>
              <button
                type="button"
                onClick={() => applyManualDiscount("management")}
                className={`col-span-2 p-3 bg-amber-500/10 border rounded-xl text-center font-black transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  discountType === 'management' || discountType === '100%'
                    ? 'border-amber-400 text-amber-300 ring-2 ring-amber-400/50 bg-amber-500/20'
                    : 'border-amber-500/40 text-amber-400 hover:border-amber-400 hover:bg-amber-500/20'
                }`}
              >
                <span>👑</span>
                <span>Management (100% Off)</span>
              </button>
            </div>

            <div className="pt-2 border-t border-[#262D3D] space-y-2">
              <span className="text-xs font-bold text-gray-400 block">Custom Discount Value:</span>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={discountValInput}
                  onChange={(e) => setDiscountValInput(e.target.value)}
                  className="flex-1 bg-[#0F1115] border border-[#262D3D] rounded-xl px-3 py-2 text-xs text-white font-bold outline-none focus:border-[#eb660c]"
                />
                <button
                  type="button"
                  onClick={() => setDiscountIsPercent(!discountIsPercent)}
                  className="px-3 py-2 bg-[#262D3D] rounded-xl text-xs font-extrabold text-amber-400 hover:bg-[#323b4e] transition cursor-pointer"
                >
                  {discountIsPercent ? "%" : "$ USD"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyManualDiscount("custom", discountValInput, discountIsPercent);
                  }}
                  className="px-4 py-2 bg-[#eb660c] hover:bg-[#ff771f] text-white rounded-xl text-xs font-black shadow transition cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FEATURES MODAL (Permission: access_features) */}
      {isFeaturesModalOpen && hasPosPermission(activeCashier || user, 'access_features') && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-xl p-6 space-y-4 text-slate-900 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-xl">⚙️</span>
                <h3 className="font-black text-lg text-slate-900">POS Features</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFeaturesModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-900 font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Terminal Info: Locked Branch, Cashier, Shift Status */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-[#1e5c4f] font-bold">📍</span>
                <span className="text-slate-500 font-medium">Branch:</span>
                <span className="text-slate-900 font-black">{currentBranchName}</span>
                <span className="text-[10px] text-slate-600 bg-slate-200/80 px-2 py-0.5 rounded-md font-bold border border-slate-300">🔒 Fixed</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-slate-500 font-medium">Cashier: <strong className="text-slate-900 font-black">{activeCashier?.name || user?.name || "Staff"}</strong></span>
                <span className={`px-2.5 py-0.5 rounded-full font-black text-[10px] border ${
                  isShiftOpen ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}>
                  {isShiftOpen ? '🟢 SHIFT OPEN' : '🔴 SHIFT CLOSED'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {activeTableContext && (editingOrderId || activeTableContext.orderId) && (
                <button type="button" onClick={handleVoidTable} disabled={isSubmitting}
                  className="p-3 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer shadow-xs disabled:opacity-50">
                  <span className="text-2xl group-hover:scale-110 transition-transform">🗑️</span>
                  <span className="font-black text-xs text-rose-900">Void Table</span>
                  <span className="text-[10px] text-rose-700 font-medium">Cancel the entire saved table order</span>
                </button>
              )}
              {/* Order History */}
              <button
                type="button"
                onClick={() => {
                  setIsFeaturesModalOpen(false);
                  setHistoryMode('shift');
                  setHistorySearchQuery('');
                  fetchOrderHistory();
                  setActiveTabModal("history");
                }}
                className="p-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer shadow-xs"
              >
                <span className="text-2xl group-hover:scale-110 transition-transform">📜</span>
                <span className="font-extrabold text-xs text-slate-800 group-hover:text-slate-950">Order History</span>
                <span className="text-[10px] text-slate-500">Past bills & receipts</span>
              </button>

              {/* Daily Branch Dashboard */}
              <button
                type="button"
                onClick={() => {
                  setIsFeaturesModalOpen(false);
                  setIsDailyControlOpen(true);
                }}
                className="p-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer shadow-xs"
              >
                <span className="text-2xl group-hover:scale-110 transition-transform">📊</span>
                <span className="font-extrabold text-xs text-slate-800 group-hover:text-slate-950">Daily Dashboard</span>
                <span className="text-[10px] text-slate-500">Shifts, sales & cash summary</span>
              </button>


              {/* Shift / Drawer */}
              <button
                type="button"
                onClick={() => {
                  setIsFeaturesModalOpen(false);
                  if (!activeShift) {
                    setIsOpenShiftModalOpen(true);
                  } else {
                    setIsCloseShiftModalOpen(true);
                  }
                }}
                className="p-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer shadow-xs"
              >
                <span className="text-2xl group-hover:scale-110 transition-transform">💼</span>
                <span className="font-extrabold text-xs text-slate-800 group-hover:text-slate-950">Shift / Drawer</span>
                <span className="text-[10px] text-slate-500">{activeShift ? 'Close / X-Report' : 'Open Shift Float'}</span>
              </button>

              {/* Reload / Update App */}
              <button
                type="button"
                onClick={async () => {
                  setIsFeaturesModalOpen(false);
                  try {
                    if ('caches' in window) {
                      const keys = await caches.keys();
                      await Promise.all(keys.map(k => caches.delete(k)));
                    }
                    if ('serviceWorker' in navigator) {
                      const regs = await navigator.serviceWorker.getRegistrations();
                      await Promise.all(regs.map(r => r.unregister()));
                    }
                  } catch {}
                  window.location.reload();
                }}
                className="p-3 rounded-2xl bg-sky-50 hover:bg-sky-100 border border-sky-200 flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer shadow-xs"
                title="Clear app cache and reload latest POS version (keeps login & open shift)"
              >
                <span className="text-2xl group-hover:rotate-180 transition-transform duration-300">🔄</span>
                <span className="font-extrabold text-xs text-sky-900">Reload App</span>
                <span className="text-[10px] text-sky-700">Pull latest updates</span>
              </button>

              {/* Held Shifts Audit (Manager) */}
              {heldShiftsCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsFeaturesModalOpen(false);
                    setIsManagerHeldShiftsModalOpen(true);
                  }}
                  className="p-3 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-300 flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer shadow-xs"
                >
                  <span className="text-2xl group-hover:scale-110 transition-transform">⏸️</span>
                  <span className="font-extrabold text-xs text-amber-900 group-hover:text-amber-950">Held Shifts Audit</span>
                  <span className="text-[10px] text-amber-700">{heldShiftsCount} waiting review</span>
                </button>
              )}

              {/* Daily Payments (Cash Flow / Payouts / Expenses) */}
              <button
                type="button"
                onClick={() => {
                  setIsFeaturesModalOpen(false);
                  setIsDailyPaymentsModalOpen(true);
                }}
                className="p-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer shadow-xs"
              >
                <span className="text-2xl group-hover:scale-110 transition-transform">📝</span>
                <span className="font-extrabold text-xs text-slate-800 group-hover:text-slate-950">Daily Payments</span>
                <span className="text-[10px] text-slate-500">Payouts & Cash In/Out</span>
              </button>

              {/* On Account Dues — collect client / staff meal balances */}
              <button
                type="button"
                onClick={() => {
                  setIsFeaturesModalOpen(false);
                  setIsAccountDuesModalOpen(true);
                }}
                className="p-3 rounded-2xl bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer shadow-xs"
              >
                <span className="text-2xl group-hover:scale-110 transition-transform">💰</span>
                <span className="font-extrabold text-xs text-slate-800 group-hover:text-slate-950">Account Dues</span>
                <span className="text-[10px] text-slate-500">Collect On Account Payments</span>
              </button>

              {/* Full Screen Toggle */}
              <button
                type="button"
                onClick={async () => {
                  try {
                    const doc = document as any;
                    const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement;
                    if (fsEl) {
                      (window as any).__posManualExitFullscreen = true;
                      if (doc.exitFullscreen) await doc.exitFullscreen();
                      else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
                    } else {
                      (window as any).__posManualExitFullscreen = false;
                      const root = document.documentElement as any;
                      if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
                      else if (root.webkitRequestFullscreen) await root.webkitRequestFullscreen();
                    }
                  } catch (err) {
                    console.warn('Fullscreen toggle failed:', err);
                  }
                  setIsFeaturesModalOpen(false);
                }}
                className="p-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer shadow-xs"
              >
                <span className="text-2xl group-hover:scale-110 transition-transform">⛶</span>
                <span className="font-extrabold text-xs text-slate-800 group-hover:text-slate-950">Full Screen</span>
                <span className="text-[10px] text-slate-500">Enter / Exit Fullscreen</span>
              </button>

              {/* POS System & Receipt Settings (Admin Only) */}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setIsFeaturesModalOpen(false);
                    window.location.hash = '#/pos-settings';
                  }}
                  className="p-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer shadow-xs"
                >
                  <span className="text-2xl group-hover:scale-110 transition-transform">⚙️</span>
                  <span className="font-extrabold text-xs text-slate-800 group-hover:text-slate-950">POS Settings</span>
                  <span className="text-[10px] text-slate-500">Receipt MOF, Company & Hardware</span>
                </button>
              )}

              {/* Auto-Lock Screen after Every Sale (Admin Only) */}
              {isAdmin && (
                <button
                  type="button"
                  onClick={toggleAutoLock}
                  className={`p-3 rounded-2xl border flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer shadow-xs ${
                    autoLockOnOrder
                      ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
                      : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                  title="Automatically block / lock screen after each completed order"
                >
                  <span className="text-2xl group-hover:scale-110 transition-transform">
                    {autoLockOnOrder ? '🔒' : '🔓'}
                  </span>
                  <span className="font-extrabold text-xs">
                    Auto-Lock: {autoLockOnOrder ? 'ON' : 'OFF'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {autoLockOnOrder ? 'Blocks POS after sale' : 'Tap to block after sale'}
                  </span>
                </button>
              )}

              {/* Exit POS under Features */}
              <button
                type="button"
                onClick={() => {
                  setIsFeaturesModalOpen(false);
                  handleTerminalLogout();
                }}
                className="p-3.5 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 flex flex-col items-center justify-center gap-1 text-center transition active:scale-95 group cursor-pointer sm:col-span-3 shadow-xs"
                title="Sign out and exit POS"
              >
                <span className="text-2xl group-hover:scale-110 transition-transform">🚪</span>
                <span className="font-black text-xs text-rose-800 group-hover:text-rose-950">Exit / Log Out POS</span>
                <span className="text-[10px] text-rose-600 font-medium">End session and return to sign-in</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TABLE & ITEMS TRANSFER MODAL */}
      {isTransferModalOpen && activeTableContext && !isReadOnlyOtherWaiterTable && (
        <TableTransferModal
          isOpen={isTransferModalOpen}
          onClose={() => setIsTransferModalOpen(false)}
          sourceTableCode={activeTableContext.tableCode}
          sourceOrderId={activeTableContext.orderId || editingOrderId}
          sourceSessionId={activeTableContext.sessionId}
          conceptId={workspaceState?.activeConcept?.id || '00000000-0000-0000-0000-000000000001'}
          ticketItems={ticketItems}
          availableTables={branchFloorTables}
          restaurantId={currentRestaurantId}
          branchId={currentBranchId || commerceBranchLink?.flow_branch_id || branchCapabilities?.branchId || ''}
          currentUser={{
            id: (activeCashier || user)?.id || 'user',
            name: (activeCashier || user)?.name || 'Cashier',
            role: (activeCashier || user)?.role || 'cashier'
          }}
          onSuccess={async (result) => {
            try {
              window.dispatchEvent(new CustomEvent('flow:order_created', { detail: { orderId: result.destOrderId } }));
              window.dispatchEvent(new CustomEvent('flow:table_transferred', { detail: { destTableCode: result.destTableCode } }));
            } catch (e) {}

            if (result.mode === 'entire') {
              setActiveTableContext(prev => prev ? {
                ...prev,
                tableCode: result.destTableCode
              } : null);
              setCustomerName(`Table ${result.destTableCode}`);
              await refreshFloorTables();
              await fetchOrdersQueue().catch(() => {});
              alert(`✅ Table moved to Table ${result.destTableCode}!`);
            } else {
              if (result.remainingItems && result.remainingItems.length > 0) {
                setTicketItems(result.remainingItems);
              } else {
                setTicketItems([]);
                setActiveTableContext(null);
                setCustomerName("");
              }
              await refreshFloorTables();
              await fetchOrdersQueue().catch(() => {});
              alert(`✅ Items transferred to Table ${result.destTableCode}!`);
            }
          }}
          onRequestSupervisorAuth={(req) => setSupervisorAuthRequest(req)}
        />
      )}


      {/* PIN LOCK SCREEN OVERLAY */}
      {isPinLockOpen && (
        <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex items-center justify-center">
          <div className="w-full h-full max-w-6xl p-2 sm:p-4">
            <PosPinScreen
              isLockScreen={true}
              initialRestaurantId={currentRestaurantId}
              onLogout={handleTerminalLogout}
              onSuccess={async (cashierUser) => {
                localStorage.removeItem('flow_pos_locked');
                localStorage.setItem('pos_current_cashier', JSON.stringify(cashierUser));
                setActiveCashier(cashierUser);
                setIsPinLockOpen(false);
                const currentShift = await checkShift();
                if (!currentShift) {
                  setIsOpenShiftModalOpen(true);
                } else {
                  setIsOpenShiftModalOpen(false);
                }
              }}
            />
          </div>
        </div>
      )}

      {/* SECURITY / LOGOUT MODAL */}
      {isSecurityModalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-sm p-6 space-y-4 text-slate-900 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-black text-base text-slate-900 flex items-center gap-2">
                <span>👤</span> Staff Profile & Session
              </h3>
              <button
                type="button"
                onClick={() => setIsSecurityModalOpen(false)}
                className="text-slate-400 hover:text-slate-900 text-lg font-bold p-1 rounded-lg hover:bg-slate-100 cursor-pointer transition"
              >
                ✕
              </button>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="text-slate-600">
                Current active staff: <strong className="text-slate-900 font-black">{activeCashier?.name || user?.name || 'Cashier'}</strong>
              </div>
              {isShiftOpen && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold flex items-center gap-2">
                  <span>🟢</span>
                  <span>Register shift is active. Switching staff or logging out will <strong>keep the shift open</strong> for the team.</span>
                </div>
              )}
            </div>

            <div className="space-y-2.5 pt-1">
              {/* Switch Cashier / Lock */}
              <button
                type="button"
                onClick={() => {
                  setIsSecurityModalOpen(false);
                  handleQuickLock();
                }}
                className="w-full p-3.5 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-left flex items-center gap-3 transition cursor-pointer active:scale-98 shadow-xs"
              >
                <span className="text-2xl p-2 rounded-xl bg-amber-100 text-amber-900 border border-amber-200">🔄</span>
                <div>
                  <div className="font-black text-sm text-slate-900">Switch Staff / Change User</div>
                  <div className="text-[11px] text-slate-600">
                    {isShiftOpen ? 'Lock terminal to enter another staff PIN (Shift stays open)' : 'Lock terminal to enter another staff PIN'}
                  </div>
                </div>
              </button>

              {/* Full Log Out */}
              <button
                type="button"
                onClick={() => {
                  handleTerminalLogout();
                }}
                className="w-full p-3.5 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-left flex items-center gap-3 transition cursor-pointer active:scale-98 shadow-xs"
              >
                <span className="text-2xl p-2 rounded-xl bg-rose-100 text-rose-900 border border-rose-200">🚪</span>
                <div>
                  <div className="font-black text-sm text-rose-950">Log Out Completely</div>
                  <div className="text-[11px] text-rose-700">
                    {isShiftOpen ? 'Exit POS and return to login screen (Shift stays open)' : 'Exit POS and return to login screen'}
                  </div>
                </div>
              </button>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setIsSecurityModalOpen(false)}
                className="w-full py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs transition cursor-pointer shadow-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FLOW SUPERVISOR PIN AUTHORIZATION MODAL */}
      <PosSupervisorAuthModal
        isOpen={Boolean(supervisorAuthRequest)}
        request={supervisorAuthRequest}
        restaurantId={currentRestaurantId}
        branchName={currentBranchName}
        requestingUser={{
          id: activeCashier?.id || user?.id || 'pos-waiter',
          name: activeCashier?.name || user?.name || 'Staff',
          role: activeCashier?.role || user?.role || 'waiter'
        }}
        onClose={() => setSupervisorAuthRequest(null)}
      />

      <ThermalReceiptPreviewModal
        isOpen={isReceiptPreviewOpen}
        onClose={() => setIsReceiptPreviewOpen(false)}
        data={receiptPreviewData}
        tickets={receiptPreviewTickets}
      />

      {/* CONCEPT CASH SHIFT MANAGEMENT (OVRLOAD / WICKD / DELIVERY CONCEPTS) */}
      {isConceptCashModalOpen && (
        <ConceptCashModal
          isOpen={isConceptCashModalOpen}
          onClose={() => setIsConceptCashModalOpen(false)}
          activeConcept={workspaceState.activeConcept}
          activeShift={activeShift}
          branchId={currentBranchId || commerceBranchLink?.flow_branch_id}
          branchName={currentBranchName}
          terminalId={posTerminalId}
          cashierName={activeCashier?.name || user?.name || "Cashier"}
          cashierId={activeCashier?.id || user?.id}
          onOpenShift={async ({ openingUsd, openingLbp, shift }) => {
            const res = await handleOpenShift(openingUsd, openingLbp, shift, 89500);
            return { success: !!res };
          }}
          onCloseShift={async (params) => {
            const res = await handleCloseShift(params);
            setHasPromptedShiftClosed(true);
            setIsConceptCashModalOpen(false);
            setIsOpenShiftModalOpen(false);
            await handleTerminalLogout();
            return { success: !!res };
          }}
          onTriggerHandoverOrder={(order) => {
            setTerminalHandoverOrder(order);
          }}
        />
      )}

      {/* DRIVER HANDOVER CASH COLLECTION MODAL */}
      {terminalHandoverOrder && (
        <DriverHandoverModal
          isOpen={Boolean(terminalHandoverOrder)}
          onClose={() => setTerminalHandoverOrder(null)}
          order={terminalHandoverOrder}
          activeCashierId={activeCashier?.id || user?.id}
          activeCashierName={activeCashier?.name || user?.name || "Cashier"}
          activeShiftId={activeShift?.id}
          exchangeRate={exchangeRate || 90000}
          onHandoverSuccess={async () => {
            setTerminalHandoverOrder(null);
            await checkShift();
            await fetchOrdersQueue();
          }}
        />
      )}

      {/* POS 86 MISSING ITEMS MODAL (VIEW DIVIDED BY MENU & INGREDIENTS) */}
      <Pos86Modal
        isOpen={is86ModalOpen}
        onClose={() => setIs86ModalOpen(false)}
        items={combined86Items}
        conceptName={workspaceState.activeConcept?.name || 'NÉO'}
        branchName={currentBranchName}
        onRefresh={refetch86}
      />

      {/* OPEN ITEM / DIVERS MODAL */}
      <OpenItemModal
        isOpen={isOpenItemModalOpen}
        onClose={() => {
          setIsOpenItemModalOpen(false);
          setOpenItemInitialData(null);
        }}
        onConfirm={handleSaveOpenItem}
        initialData={openItemInitialData}
        primaryColor={primaryColor}
      />
    </div>
  );
}
