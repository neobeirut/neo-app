import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type { BranchCapacity, FloorArea, PosReservation, PosTable, OrderCheck } from './types';
import { 
  loadFloorState, 
  getCachedFloorState,
  openTableSession, 
  transferTable, 
  mergeTables, 
  changeGuestCount, 
  requestBill, 
  closeTableSession, 
  cancelTableOrder,
  loadPendingTableSyncs, 
  retrySessionSync, 
  getOrCreateTableAndSession, 
  type PendingTableSync 
} from './tableService';
import {
  RESERVATION_LEAD_WINDOW_MINUTES,
  countUpcomingReservations,
  formatReservationTime,
  getActiveReservedTablesMap,
  getBranchCapacity,
  getLocalDateString,
  loadBranchReservations,
  seatReservation
} from './reservationService';
import { FloorPlan } from './FloorPlan';
import { FloorPlanEditor } from './FloorPlanEditor';
import { TableKeypadPanel } from './TableKeypadPanel';
import { SplitBillModal } from './SplitBillModal';
import { ReservationsPanel } from './ReservationsPanel';
import { ReservationModal } from './ReservationModal';
import { PaymentModal } from '../payments';
import { WaiterHandoverModal } from '../components/WaiterHandoverModal';
import { useOrders } from '../orders/useOrders';
import { isTableOrderOpen } from '../orders/orderStore';
import { OrderCard } from '../orders/OrderCard';
import type { FlowPosOrder } from '../orders/orderAdapter';
import { supabase } from '../../api/supabase';
import { 
  RefreshCw, 
  MapPin, 
  LayoutGrid, 
  Map as MapIcon, 
  Sliders, 
  Users, 
  Receipt, 
  DollarSign, 
  CheckCircle2, 
  AlertCircle,
  ArrowRightLeft,
  Calendar
} from 'lucide-react';

interface TablesScreenProps {
  branchId: string;
  branchName: string;
  restaurantId: string;
  externalBranchId?: string;
  cashierName: string;
  canOpenNewTables?: boolean;
  initialTableCode?: string | null;
  initialTables?: PosTable[];
  activeShift?: any;
  shiftCutoffTime?: string | null;
  onOpenOrderInCart?: (
    orderId: number | null,
    tableCode: string,
    sessionId?: string,
    guestCount?: number,
    waiterName?: string,
    tableId?: string,
    isNewlyCreated?: boolean
  ) => void;
  onPrintPreCheckDoc?: (table: PosTable) => void;
  onSettleTable?: (table: PosTable, order?: FlowPosOrder) => void;
  isTableAdmin?: boolean;
  getFireState?: (order: FlowPosOrder) => { holds: number; fired: number; busy: boolean; canFire: boolean };
  onFireOrder?: (order: FlowPosOrder) => Promise<void>;
  isShiftOpen?: boolean;
  onOpenShift?: () => void;
  onOpenTablesCountChange?: (count: number) => void;
  onFloorTablesLoaded?: (tables: PosTable[]) => void;
  onOpenWaiterHandover?: () => void;
  canViewReservations?: boolean;
  canCreateReservation?: boolean;
  canManageReservations?: boolean;
  canSeatReservation?: boolean;
  canCancelReservation?: boolean;
  canOverrideReservationCapacity?: boolean;
}

export const TablesScreen: React.FC<TablesScreenProps> = ({
  branchId,
  branchName,
  restaurantId,
  externalBranchId = '1',
  cashierName,
  canOpenNewTables = true,
  initialTableCode = null,
  initialTables = [],
  activeShift,
  shiftCutoffTime,
  onOpenOrderInCart,
  onPrintPreCheckDoc,
  onSettleTable,
  isTableAdmin, getFireState, onFireOrder,
  isShiftOpen,
  onOpenShift,
  onOpenTablesCountChange,
  onFloorTablesLoaded,
  onOpenWaiterHandover,
  canViewReservations = true,
  canCreateReservation = true,
  canManageReservations = true,
  canSeatReservation = true,
  canCancelReservation = true,
  canOverrideReservationCapacity = true
}) => {
  const [isInternalHandoverOpen, setIsInternalHandoverOpen] = useState(false);
  const shiftOpen = typeof isShiftOpen === 'boolean' ? isShiftOpen : Boolean(activeShift);
  const cached = getCachedFloorState(branchId);
  const [areas, setAreas] = useState<FloorArea[]>(cached?.areas || []);
  const [tables, setTables] = useState<PosTable[]>(initialTables.length > 0 ? initialTables : (cached?.tables || []));
  const [activeAreaId, setActiveAreaId] = useState<string | null>(cached?.areas?.[0]?.id || null);
  const [viewMode, setViewMode] = useState<'grid' | 'canvas'>('canvas');
  const [mainTab, setMainTab] = useState<'open_tables' | 'floor_plan' | 'reservations'>('open_tables');
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [loading, setLoading] = useState(initialTables.length === 0 && (!cached?.tables || cached.tables.length === 0));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);

  // Reservations state (shared with App & Admin via Supabase)
  const [reservationDate, setReservationDate] = useState<string>(() => getLocalDateString());
  const [reservations, setReservations] = useState<PosReservation[]>([]);
  const [todayReservations, setTodayReservations] = useState<PosReservation[]>([]);
  const [reservationsLoading, setReservationsLoading] = useState<boolean>(false);
  const [branchCapacity, setBranchCapacity] = useState<BranchCapacity>({
    name: branchName,
    total_tables: 0,
    total_chairs: 0
  });
  const [showReservationModal, setShowReservationModal] = useState<boolean>(false);
  const [editingReservation, setEditingReservation] = useState<PosReservation | null>(null);
  const [reservedTablePrompt, setReservedTablePrompt] = useState<PosTable | null>(null);
  const [seatingReservedTable, setSeatingReservedTable] = useState<boolean>(false);

  // Table Reconciliation State (Rule 11)
  const [pendingSyncs, setPendingSyncs] = useState<PendingTableSync[]>([]);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [retryingSessionId, setRetryingSessionId] = useState<string | null>(null);

  // Set of recently settled table codes & order IDs for 0ms instant optimistic dismissal
  const settledKeysRef = useRef<Set<string>>(new Set());
  const [settledKeys, setSettledKeys] = useState<Set<string>>(new Set());
  const isFetchingRef = useRef<boolean>(false);

  // Live query for orders to power the Open Tables view (identical to Orders Page Tables tab)
  const { orders, refreshOrders } = useOrders({
    restaurantId,
    branchId: externalBranchId,
    flowBranchId: branchId,
    branchName,
    activeShift,
    shiftCutoffTime,
    pollingIntervalMs: 15000
  });

  const fetchState = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    setErrorMsg(null);
    try {
      const [res, syncs] = await Promise.all([
        loadFloorState(branchId),
        loadPendingTableSyncs(branchId).catch(() => [])
      ]);

      if (res.success) {
        setAreas(res.areas);
        const sanitized = res.tables.map(t => {
          const codeUpper = (t.table_code || '').toUpperCase();
          if (
            settledKeysRef.current.has(codeUpper) ||
            (t.commerce_order_id && settledKeysRef.current.has(`order-${t.commerce_order_id}`)) ||
            settledKeysRef.current.has(`table-${t.id}`)
          ) {
            return {
              ...t,
              status: 'available' as const,
              current_session_id: null,
              commerce_order_id: null,
              current_bill: 0,
              amount_paid: 0,
              amount_remaining: 0
            };
          }
          return t;
        });
        setTables(sanitized);
        onFloorTablesLoaded?.(sanitized);
        if (!activeAreaId && res.areas.length > 0) {
          setActiveAreaId(res.areas[0].id);
        }
      } else {
        setErrorMsg(res.error || 'Failed to load floor layout');
      }

      setPendingSyncs((syncs as PendingTableSync[]) || []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load floor layout');
    } finally {
      setLoading(false);
      isFetchingRef.current = false;
    }
  }, [branchId, activeAreaId, onFloorTablesLoaded]);

  const fetchReservations = useCallback(async () => {
    if (!branchName && !branchId) return;
    setReservationsLoading(true);
    try {
      const todayStr = getLocalDateString();
      const [cap, selectedRes, todayRes] = await Promise.all([
        getBranchCapacity(restaurantId, branchName, branchId),
        loadBranchReservations({ restaurantId, branchName, branchId, date: reservationDate }),
        reservationDate === todayStr
          ? Promise.resolve(null)
          : loadBranchReservations({ restaurantId, branchName, branchId, date: todayStr })
      ]);
      setBranchCapacity(cap);
      if (selectedRes.success) {
        setReservations(selectedRes.data);
        if (reservationDate === todayStr) {
          setTodayReservations(selectedRes.data);
        }
      }
      if (todayRes && todayRes.success) {
        setTodayReservations(todayRes.data);
      }
    } catch (err) {
      console.warn('Could not load POS reservations:', err);
    } finally {
      setReservationsLoading(false);
    }
  }, [restaurantId, branchName, branchId, reservationDate]);

  useEffect(() => {
    fetchReservations();
    const resInterval = setInterval(fetchReservations, 30000);
    return () => clearInterval(resInterval);
  }, [fetchReservations]);

  useEffect(() => {
    fetchState();
    const interval = setInterval(fetchState, 8000); // 8s live polling with concurrency lock

    // Cross-device realtime sync for table sessions, orders & reservations
    let rtTimer: ReturnType<typeof setTimeout> | null = null;
    let resRtTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleFloorRefresh = () => {
      if (rtTimer) clearTimeout(rtTimer);
      rtTimer = setTimeout(() => {
        fetchState();
      }, 350);
    };
    const scheduleResRefresh = () => {
      if (resRtTimer) clearTimeout(resRtTimer);
      resRtTimer = setTimeout(() => {
        fetchReservations();
      }, 350);
    };

    const channelName = `pos_floor_rt_${branchId || 'all'}_${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pos_table_sessions' },
        scheduleFloorRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pos_orders' },
        scheduleFloorRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reservations' },
        scheduleResRefresh
      )
      .subscribe();

    return () => {
      clearInterval(interval);
      if (rtTimer) clearTimeout(rtTimer);
      if (resRtTimer) clearTimeout(resRtTimer);
      supabase.removeChannel(channel);
    };
  }, [fetchState, fetchReservations, branchId]);

  // Listen to instant table settlement events across all POS components
  useEffect(() => {
    const handleTableSettled = (e: any) => {
      const { tableCode, tableId, orderId } = e.detail || {};
      const newKeys: string[] = [];
      if (tableCode) newKeys.push(String(tableCode).toUpperCase());
      if (orderId) newKeys.push(`order-${orderId}`);
      if (tableId) newKeys.push(`table-${tableId}`);

      if (newKeys.length > 0) {
        newKeys.forEach(k => settledKeysRef.current.add(k));
        setSettledKeys(new Set(settledKeysRef.current));

        // 0ms instant optimistic update: mark matching table as available
        setTables(prev => prev.map(t => {
          const codeUpper = (t.table_code || '').toUpperCase();
          if (
            (tableCode && codeUpper === String(tableCode).toUpperCase()) ||
            (tableId && t.id === tableId) ||
            (orderId && Number(t.commerce_order_id) === Number(orderId))
          ) {
            return {
              ...t,
              status: 'available',
              current_session_id: null,
              commerce_order_id: null,
              current_bill: 0,
              amount_paid: 0,
              amount_remaining: 0
            };
          }
          return t;
        }));
      }

      // Re-fetch backend state immediately without delay
      fetchState();
      refreshOrders();
    };

    const handleOrderCreatedOrUpdated = (e: any) => {
      const { tableCode, tableId, orderId } = e.detail || {};
      let removedAny = false;
      if (tableCode) {
        const upper = String(tableCode).toUpperCase();
        if (settledKeysRef.current.delete(upper)) removedAny = true;
        if (settledKeysRef.current.delete(upper.replace(/^T/, ''))) removedAny = true;
      }
      if (orderId && settledKeysRef.current.delete(`order-${orderId}`)) removedAny = true;
      if (tableId && settledKeysRef.current.delete(`table-${tableId}`)) removedAny = true;
      if (removedAny) {
        setSettledKeys(new Set(settledKeysRef.current));
      }
      fetchState();
      refreshOrders();
    };

    const handleBillPrinted = (e: any) => {
      const { orderId, sessionId, tableCode } = e.detail || {};
      const normTarget = tableCode ? String(tableCode).trim().toUpperCase().replace(/^(TABLE\s*|T)/i, '') : '';
      setTables(prev => prev.map(t => {
        const normCode = (t.table_code || '').trim().toUpperCase().replace(/^(TABLE\s*|T)/i, '');
        const matches =
          (orderId && Number(t.commerce_order_id) === Number(orderId)) ||
          (sessionId && t.current_session_id === sessionId) ||
          (normTarget && normCode === normTarget);
        if (matches && t.status !== 'available') {
          return { ...t, status: 'bill_requested' as const };
        }
        return t;
      }));
      fetchState();
      refreshOrders();
    };

    window.addEventListener('flow:table_settled', handleTableSettled);
    window.addEventListener('flow:bill_printed', handleBillPrinted);
    window.addEventListener('flow:order_created', handleOrderCreatedOrUpdated);
    window.addEventListener('flow:table_transferred', handleOrderCreatedOrUpdated);
    return () => {
      window.removeEventListener('flow:table_settled', handleTableSettled);
      window.removeEventListener('flow:bill_printed', handleBillPrinted);
      window.removeEventListener('flow:order_created', handleOrderCreatedOrUpdated);
      window.removeEventListener('flow:table_transferred', handleOrderCreatedOrUpdated);
    };
  }, [branchId, fetchState, refreshOrders]);

  const openTableOrders = useMemo(() => {
    return (orders || []).filter(isTableOrderOpen);
  }, [orders]);

  // Unified active open tables: combines table orders and any tables with active seated sessions
  // STRICT RULE: Empty tables (status === 'available') or settled tables must NEVER be included in Open Tables!
  const displayOpenTables = useMemo(() => {
    // Exclude any order that was recently settled or completed
    const list: FlowPosOrder[] = openTableOrders.filter(o => {
      if (!isTableOrderOpen(o)) return false;
      const codeUpper = (o.tableLabel || (o.customerName ? o.customerName.replace(/^Table\s*/i, '') : '')).toUpperCase();
      if (settledKeys.has(codeUpper) || settledKeys.has(`order-${o.id}`)) {
        return false;
      }
      return true;
    });

    const openTableCodes = new Set(
      list.map(o => (o.tableLabel || (o.customerName ? o.customerName.replace(/^Table\s*/i, '') : '')).toUpperCase())
    );

    tables.forEach(t => {
      // Empty or settled tables should not be displayed in Open Tables!
      if (t.status === 'available') return;
      if (!t.commerce_order_id && (!t.current_bill || t.current_bill <= 0)) return;

      const codeUpper = (t.table_code || '').toUpperCase();
      if (settledKeys.has(codeUpper) || (t.commerce_order_id && settledKeys.has(`order-${t.commerce_order_id}`)) || settledKeys.has(`table-${t.id}`)) {
        return;
      }

      if (!openTableCodes.has(codeUpper) && !list.some(o => Number(o.id) === Number(t.commerce_order_id))) {
        list.push({
          id: t.commerce_order_id ? String(t.commerce_order_id) : `table-${t.id}`,
          orderNumber: `Table ${t.table_code}`,
          displayId: t.commerce_order_id ? String(t.commerce_order_id) : String(t.id),
          channel: 'Tables' as const,
          rawChannel: 'Tables',
          orderType: 'dine_in' as const,
          statusGroup: (t.status === 'bill_requested' ? 'HELD' : 'CONFIRMED') as any,
          rawStatus: t.status,
          isTableOrder: true,
          tableLabel: t.table_code,
          customerName: `Table ${t.table_code}`,
          customerPhone: '',
          deliveryAddress: '',
          guestCount: t.guest_count || t.capacity || 2,
          waiterName: t.assigned_waiter || cashierName,
          isBillRequested: t.status === 'bill_requested',
          subtotalAmount: t.current_bill || 0,
          deliveryFee: 0,
          discountAmount: 0,
          totalAmount: t.current_bill || 0,
          paymentMethod: 'cash',
          paymentStatus: 'unpaid',
          amountPaid: t.amount_paid || 0,
          amountRefunded: 0,
          netPaid: t.amount_paid || 0,
          amountRemaining: t.amount_remaining || (t.current_bill || 0),
          specialInstructions: '',
          voidReason: null,
          createdAt: new Date(Date.now() - (t.elapsed_minutes || 0) * 60000),
          createdTimeFormatted: `${Math.max(0, t.elapsed_minutes || 0)}m ago`,
          elapsedMinutes: t.elapsed_minutes || 0,
          slaStatus: 'normal',
          cashier: t.assigned_waiter || cashierName,
          claimedBy: null,
          claimedTerminal: null,
          claimedAt: null,
          version: 1,
          clientOrderToken: null,
          items: [],
          rawOrder: {
            table_id: t.id,
            session_id: t.current_session_id,
            table_label: t.table_code,
            guest_count: t.guest_count
          }
        });
      }
    });

    // Deduplicate by order ID (and collapse synthetic floor-table fallbacks onto real orders for the same table),
    // while NEVER silently hiding a distinct open order with its own ID.
    const seenOrderIds = new Set<string>();
    const realOrderTableCodes = new Set<string>();
    const deduped: FlowPosOrder[] = [];

    for (const o of list) {
      const idKey = String(o.id);
      if (seenOrderIds.has(idKey)) continue;
      const rawCode = (o.tableLabel || (o.customerName ? o.customerName.replace(/^Table\s*/i, '') : '')).trim().toUpperCase().replace(/^T/i, '');
      if (!rawCode) continue;

      const isSynthetic = idKey.startsWith('table-');
      if (!isSynthetic) {
        seenOrderIds.add(idKey);
        realOrderTableCodes.add(rawCode);
        deduped.push(o);
      }
    }

    for (const o of list) {
      const idKey = String(o.id);
      if (seenOrderIds.has(idKey)) continue;
      const rawCode = (o.tableLabel || (o.customerName ? o.customerName.replace(/^Table\s*/i, '') : '')).trim().toUpperCase().replace(/^T/i, '');
      if (!rawCode || realOrderTableCodes.has(rawCode)) continue;

      seenOrderIds.add(idKey);
      realOrderTableCodes.add(rawCode);
      deduped.push(o);
    }

    return deduped.sort((a, b) => {
      const codeA = (a.tableLabel || (a.customerName ? a.customerName.replace(/^Table\s*/i, '') : '')).trim().toUpperCase().replace(/^T/i, '');
      const codeB = (b.tableLabel || (b.customerName ? b.customerName.replace(/^Table\s*/i, '') : '')).trim().toUpperCase().replace(/^T/i, '');
      return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [openTableOrders, tables, cashierName, settledKeys]);

  // Synchronize active open tables count to POS header and top buttons
  useEffect(() => {
    onOpenTablesCountChange?.(displayOpenTables.length);
  }, [displayOpenTables.length, onOpenTablesCountChange]);

  const handleOpenOrderInCart = (order: FlowPosOrder) => {
    const isCancelled =
      order.statusGroup === 'CANCELLED' ||
      ['cancelled', 'canceled', 'voided'].includes(String(order.rawStatus || '').toLowerCase()) ||
      ['cancelled', 'canceled', 'voided'].includes(String(order.rawOrder?.status || '').toLowerCase());
    if (isCancelled) {
      alert("This table order is canceled and cannot be edited.");
      return;
    }
    const tableCode = order.tableLabel || (order.customerName ? order.customerName.replace(/^Table\s*/i, '') : '1');
    if (onOpenOrderInCart) {
      onOpenOrderInCart(
        Number(order.id),
        tableCode,
        order.rawOrder?.session_id || undefined,
        order.guestCount || 1,
        order.waiterName || undefined,
        order.rawOrder?.table_id || undefined,
        false
      );
    }
  };

  const handlePrintBillForOrder = async (order: FlowPosOrder) => {
    if (!shiftOpen) {
      onOpenShift?.();
      return;
    }
    const tableCode = order.tableLabel || (order.customerName ? order.customerName.replace(/^Table\s*/i, '') : '1');
    const numericOrderId = /^\d+$/.test(String(order.id)) ? Number(order.id) : null;
    const matched = tables.find(t => t.table_code === tableCode || (numericOrderId && t.commerce_order_id === numericOrderId));
    const tableObj: PosTable = matched
      ? {
          ...matched,
          commerce_order_id: matched.commerce_order_id || numericOrderId,
          current_session_id: matched.current_session_id || order.rawOrder?.session_id || null,
          assigned_waiter: matched.assigned_waiter || order.waiterName || cashierName,
          guest_count: matched.guest_count || order.guestCount || 1
        }
      : {
          id: String(order.rawOrder?.table_id || 'table-' + order.id),
          branch_id: branchId,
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
          commerce_order_id: numericOrderId,
          current_session_id: order.rawOrder?.session_id || null,
          assigned_waiter: order.waiterName || cashierName,
          guest_count: order.guestCount || 1,
          status: 'bill_requested'
        };
    if (onPrintPreCheckDoc) {
      await onPrintPreCheckDoc(tableObj);
    }
    refreshOrders();
    fetchState();
  };

  const handleSettleOrder = (order: FlowPosOrder) => {
    if (!shiftOpen) {
      onOpenShift?.();
      return;
    }
    const tableCode = order.tableLabel || (order.customerName ? order.customerName.replace(/^Table\s*/i, '') : '1');
    const matched = tables.find(t => t.table_code === tableCode || t.commerce_order_id === Number(order.id));
    const tableObj: PosTable = matched || {
      id: String(order.rawOrder?.table_id || 'table-' + order.id),
      branch_id: branchId,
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
      assigned_waiter: order.waiterName || cashierName,
      guest_count: order.guestCount || 1,
      status: 'bill_requested'
    };
    if (onSettleTable) {
      onSettleTable(tableObj, order);
    } else {
      handleOpenOrderInCart(order);
    }
  };

  const handleCancelTableOrder = async (order: FlowPosOrder) => {
    const tableCode = order.tableLabel || (order.customerName ? order.customerName.replace(/^Table\s*/i, '') : '1');
    if (!window.confirm(`Are you sure you want to cancel the order on Table ${tableCode} and release this table?`)) {
      return;
    }
    const orderIdNum = Number(order.id);
    const sessionId = order.rawOrder?.session_id;

    try {
      const res = await cancelTableOrder(orderIdNum, sessionId, `Cancelled by cashier (${cashierName})`);
      if (!res.success) {
        throw new Error(res.error || 'Failed to cancel table order');
      }
      const upper = tableCode.toUpperCase();
      setSettledKeys(prev => new Set([...prev, upper, `order-${order.id}`]));
      refreshOrders();
      fetchState();
    } catch (err: any) {
      alert(`Could not cancel table order: ${err?.message || 'Unknown error'}`);
    }
  };

  // Modals (Split & Payment)
  const [tableForSplit, setTableForSplit] = useState<PosTable | null>(null);
  const [activePaymentOrder, setActivePaymentOrder] = useState<any | null>(null);

  // Set initial selected table once per distinct initialTableCode (never re-select after user closes it)
  const appliedInitialTableCodeRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialTableCode) {
      appliedInitialTableCodeRef.current = null;
      return;
    }
    if (appliedInitialTableCodeRef.current === initialTableCode) return;
    if (tables.length > 0) {
      const clean = initialTableCode.trim().toUpperCase();
      const match = tables.find(t => {
        const c = (t.table_code || '').toUpperCase();
        return c === clean || c === `T${clean}` || c.replace(/^T/, '') === clean;
      });
      if (match) {
        appliedInitialTableCodeRef.current = initialTableCode;
        setSelectedTableId(match.id);
      }
    }
  }, [initialTableCode, tables]);

  // Overlay 90-minute reserved state onto available floor tables
  const tablesWithReservations = useMemo(() => {
    const { byTableId, byTableCode } = getActiveReservedTablesMap(
      todayReservations,
      new Date(),
      RESERVATION_LEAD_WINDOW_MINUTES
    );
    return tables.map(t => {
      if (t.status !== 'available') return t;
      const match =
        byTableId.get(t.id) ||
        byTableCode.get((t.table_code || '').trim().toUpperCase()) ||
        null;
      if (!match) return t;
      return {
        ...t,
        status: 'reserved' as const,
        upcoming_reservation: match
      };
    });
  }, [tables, todayReservations]);

  const upcomingReservationsCount = useMemo(
    () => countUpcomingReservations(todayReservations, new Date(), RESERVATION_LEAD_WINDOW_MINUTES),
    [todayReservations]
  );

  // When a table is clicked on the Floor Map
  const handleTableClick = (table: PosTable) => {
    setSelectedTableId(table.id);
    if (table.status === 'reserved' && table.upcoming_reservation) {
      setReservedTablePrompt(table);
      return;
    }
    if (!shiftOpen) return;
    if (table.status === 'occupied' || table.status === 'bill_requested' || table.status === 'open') {
      if (onOpenOrderInCart) {
        onOpenOrderInCart(
          table.commerce_order_id ? Number(table.commerce_order_id) : null,
          table.table_code,
          table.current_session_id || undefined,
          table.guest_count || 1,
          table.assigned_waiter || undefined,
          table.id,
          false
        );
      }
    } else {
      // Available table: selecting it displays "Select the Seats" in TableKeypadPanel.
      // The user must explicitly Select the Seats before opening the table.
    }
  };

  const filteredTables = activeAreaId 
    ? tablesWithReservations.filter(t => t.floor_area_id === activeAreaId)
    : tablesWithReservations;

  // Operational metrics summary based on current view/area
  const activeMetricsTables = mainTab === 'floor_plan' && activeAreaId ? filteredTables : tablesWithReservations;
  const availableCount = activeMetricsTables.filter(t => t.status === 'available').length;
  const openCount = activeMetricsTables.filter(t => t.status === 'open').length;

  const occupiedCount = displayOpenTables.length;

  const billCount = displayOpenTables.filter(
    o => o.isBillRequested || o.statusGroup === 'HELD' || o.rawStatus === 'bill_requested'
  ).length;

  const totalGuests = displayOpenTables.reduce((sum, o) => sum + Number(o.guestCount || 1), 0);

  const totalDue = displayOpenTables.reduce((sum, o) => sum + Number(o.totalAmount || o.subtotalAmount || 0), 0);

  return (
    <div className="h-full flex flex-col bg-[#F5F6F4] text-slate-900 select-none overflow-hidden relative">
      {/* SHIFT CLOSED WARNING BANNER */}
      {!shiftOpen && (
        <div className="bg-rose-100 border-b border-rose-300 px-4 py-2 flex items-center justify-between z-30 flex-shrink-0 animate-pulse">
          <div className="flex items-center gap-2">
            <span className="text-base">🔒</span>
            <span className="text-xs font-black text-rose-800 tracking-wide uppercase">
              Shift is Closed — Table ordering, billing, and settlement are disabled until shift is opened.
            </span>
          </div>
          {onOpenShift && (
            <button
              type="button"
              onClick={onOpenShift}
              className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-black shadow transition active:scale-95 cursor-pointer flex items-center gap-1.5"
            >
              <span>🔑</span>
              <span>Open Shift</span>
            </button>
          )}
        </div>
      )}

      {/* TABLES SUB-NAVIGATION BAR: ACTIVE TABLES | FLOOR PLAN | RESERVATIONS */}
      <div className="px-3 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 flex-shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMainTab('open_tables')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
              mainTab === 'open_tables'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <span>🪑 Active Tables</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
              mainTab === 'open_tables' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900'
            }`}>
              {displayOpenTables.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMainTab('floor_plan')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
              mainTab === 'floor_plan'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>Floor Plan</span>
          </button>

          {canViewReservations && (
            <button
              type="button"
              onClick={() => setMainTab('reservations')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                mainTab === 'reservations'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Reservations</span>
              {upcomingReservationsCount > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                  mainTab === 'reservations'
                    ? 'bg-white/25 text-white'
                    : 'bg-amber-500 text-white'
                }`}>
                  {upcomingReservationsCount}
                </span>
              )}
            </button>
          )}
        </div>

        {mainTab === 'floor_plan' && isTableAdmin && (
          <button
            type="button"
            onClick={() => setIsEditorOpen(true)}
            className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Edit Layout</span>
          </button>
        )}
      </div>

      {/* DEDICATED PROMINENT FLOOR AREAS BAR (Displayed when in Floor Plan mode) */}
      {mainTab === 'floor_plan' && areas.length > 0 && (
        <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3 flex-shrink-0">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[11px] font-black uppercase text-amber-700 mr-1 flex items-center gap-1.5 flex-shrink-0">
              <span className="text-sm">📍</span>
              <span>Floor Areas:</span>
            </span>
            {areas.map(area => {
              const areaTables = tables.filter(t => t.floor_area_id === area.id);
              const areaOccupied = areaTables.filter(t => t.status !== 'available').length;
              const isSelected = activeAreaId === area.id;
              return (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => setActiveAreaId(area.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer flex-shrink-0 ${
                    isSelected
                      ? 'bg-pos-primary text-white shadow-xs ring-1 ring-pos-primary/30'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                  }`}
                >
                  <span>{area.name}</span>
                  {areaTables.length > 0 && (
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-white text-slate-600 border border-slate-200'
                    }`}>
                      {areaOccupied > 0 ? `${areaOccupied}/${areaTables.length}` : `${areaTables.length} tables`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Canvas vs Grid toggle on the right side of the Areas bar */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 flex-shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'grid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Grid View"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="text-[11px]">Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('canvas')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'canvas' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="2D Floor Layout Canvas"
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span className="text-[11px]">Layout</span>
            </button>
          </div>
        </div>
      )}

      {/* MAIN TWO-COLUMN SPLIT: LEFT OPEN TABLES, RIGHT TABLE KEYPAD PANEL */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* LEFT COLUMN: OPEN TABLES (OR FLOOR PLAN IF EVER RE-ENABLED) */}
        <div className="flex-1 flex flex-col h-full bg-[#E2E6E1] overflow-hidden border-r border-slate-200">
          {errorMsg && (
            <div className="m-2 sm:m-3 mb-0 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex-shrink-0">
              {errorMsg}
            </div>
          )}

          {mainTab === 'reservations' ? (
            <ReservationsPanel
              reservations={reservations}
              loading={reservationsLoading}
              selectedDate={reservationDate}
              onDateChange={setReservationDate}
              onRefresh={fetchReservations}
              branchCapacity={branchCapacity}
              branchId={branchId}
              branchName={branchName}
              restaurantId={restaurantId}
              externalBranchId={externalBranchId}
              cashierName={cashierName}
              shiftOpen={shiftOpen}
              onOpenShift={onOpenShift}
              areas={areas}
              tables={tablesWithReservations}
              onAddNew={() => {
                setEditingReservation(null);
                setShowReservationModal(true);
              }}
              onEdit={res => {
                setEditingReservation(res);
                setShowReservationModal(true);
              }}
              onReservationMutated={() => {
                fetchReservations();
                fetchState();
              }}
              onSeated={seated => {
                fetchReservations();
                fetchState();
                refreshOrders();
                if (onOpenOrderInCart) {
                  onOpenOrderInCart(
                    seated.orderId,
                    seated.tableCode,
                    seated.sessionId,
                    seated.guestCount,
                    seated.waiterName,
                    seated.tableId,
                    true
                  );
                }
              }}
              canCreate={canCreateReservation}
              canManage={canManageReservations}
              canSeat={canSeatReservation}
              canCancel={canCancelReservation}
            />
          ) : mainTab === 'floor_plan' ? (
            <div className="flex-1 overflow-y-auto p-2 sm:p-3">
              <FloorPlan
                tables={filteredTables}
                viewMode={viewMode}
                selectedTableId={selectedTableId}
                onTableClick={handleTableClick}
              />
            </div>
          ) : (
            <div className="w-full flex-1 flex flex-col min-h-0">
              <div className="px-3 py-2 bg-[#F5F6F4] flex items-center justify-between border-b border-slate-300 flex-shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-slate-900">🪑 Active Tables</span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-black bg-amber-100 text-amber-900 border border-amber-300">{displayOpenTables.length} Open</span>
                </div>
                <div className="flex items-center gap-2">
                  {shiftOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenWaiterHandover) onOpenWaiterHandover();
                        else setIsInternalHandoverOpen(true);
                      }}
                      className="px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#1e5c4f] border border-emerald-300 text-xs font-black transition flex items-center gap-1.5 active:scale-95 cursor-pointer shadow-xs"
                      title="Transfer all open tables to/from another waiter (Shift Handover)"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>Handover Tables</span>
                    </button>
                  )}
                  {pendingSyncs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowSyncModal(true)}
                      className="px-2.5 py-1 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-black transition flex items-center gap-1.5 animate-pulse cursor-pointer shadow-xs"
                      title="Review and reconcile out-of-sync table sessions"
                    >
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                      <span>{pendingSyncs.length} PENDING</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2.5 sm:p-3 bg-[#E2E6E1]">
              {displayOpenTables.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-8 max-w-md mx-auto">
                  <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-3xl mb-3 shadow-xs">
                    🪑
                  </div>
                  <h3 className="text-sm font-bold text-slate-800">No Active Dining Tables</h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-xs leading-relaxed">
                    All tables are currently free. Use the panel on the right to enter a table number and seat guests.
                  </p>
                </div>
              ) : (
                <div className="grid gap-2 max-w-7xl mx-auto" style={{gridTemplateColumns:'repeat(auto-fill,minmax(130px,1fr))'}}>
                  {displayOpenTables.map(order => {
                    const tableCode = order.tableLabel || (order.customerName ? order.customerName.replace(/^Table\s*/i, '') : '1');
                    const normOrderCode = tableCode.trim().toUpperCase().replace(/^(TABLE\s*|T)/i, '');
                    const matched = tables.find(t => {
                      if (t.commerce_order_id && Number(t.commerce_order_id) === Number(order.id)) return true;
                      const normTableCode = (t.table_code || '').trim().toUpperCase().replace(/^(TABLE\s*|T)/i, '');
                      return Boolean(normOrderCode && normTableCode === normOrderCode);
                    });
                    const fire = getFireState?.(order);
                    const isBillPrinted = order.isBillRequested || matched?.status === 'bill_requested';
                    const cardOrder = isBillPrinted && !order.isBillRequested
                      ? { ...order, isBillRequested: true }
                      : order;

                    return (
                      <div
                        key={order.id}
                        className={`rounded-xl border transition-all flex flex-col justify-between overflow-hidden shadow-xs hover:shadow-md ${
                          isBillPrinted
                            ? 'bg-sky-50/80 border-sky-400 ring-2 ring-sky-400/40'
                            : 'bg-white hover:border-slate-300 border-slate-200'
                        }`}
                      >
                        {/* Compact Table Card */}
                        <div
                          className="p-1.5 flex-1 cursor-pointer"
                          onClick={() => {
                            if (matched) setSelectedTableId(matched.id);
                            if (!shiftOpen) {
                              onOpenShift?.();
                              return;
                            }
                            handleOpenOrderInCart(order);
                          }}
                        >
                          <OrderCard
                            order={cardOrder}
                            isSelected={selectedTableId === matched?.id}
                            variant="table"
                          />
                        </div>

                        {fire && fire.holds > 0 && fire.fired < fire.holds && (
                          <div className="px-1.5 py-1 flex items-center justify-between gap-1 border-t border-slate-200 bg-slate-50">
                            <span className="text-[10px] text-slate-700 font-bold" role="status">
                              {fire.holds - fire.fired} held
                            </span>
                            <button
                              type="button"
                              disabled={!fire.canFire || !onFireOrder || !shiftOpen}
                              onClick={() => {
                                if (!shiftOpen) {
                                  onOpenShift?.();
                                  return;
                                }
                                onFireOrder?.(order);
                              }}
                              className="px-2 py-0.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[10px] font-black disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition shadow-xs"
                            >
                              {fire.busy ? '…' : '🔥'}
                            </button>
                          </div>
                        )}
                        {/* Compact Icon-Only Action Bar: Bill & Settle */}
                        <div className={`p-1 bg-slate-50 border-t border-slate-200 grid ${onSettleTable ? 'grid-cols-2' : 'grid-cols-1'} gap-1`}>
                          <button
                            type="button"
                            disabled={!shiftOpen}
                            onClick={() => {
                              if (!shiftOpen) {
                                onOpenShift?.();
                                return;
                              }
                              handlePrintBillForOrder(order);
                            }}
                            className={`py-1 rounded-lg text-sm flex items-center justify-center transition active:scale-95 ${
                              !shiftOpen
                                ? "bg-slate-100 text-slate-400 border border-slate-200 opacity-40 cursor-not-allowed"
                                : "bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 cursor-pointer shadow-xs"
                            }`}
                            title={!shiftOpen ? "Cannot bill while shift is closed" : "Print Bill"}
                            aria-label="Print Bill"
                          >
                            <span>🧾</span>
                          </button>

                          {onSettleTable && (
                            <button
                              type="button"
                              disabled={!shiftOpen}
                              onClick={() => {
                                if (!shiftOpen) {
                                  onOpenShift?.();
                                  return;
                                }
                                handleSettleOrder(order);
                              }}
                              className={`py-1 rounded-lg text-sm flex items-center justify-center transition active:scale-95 ${
                                !shiftOpen
                                  ? "bg-slate-100 text-slate-400 border border-slate-200 opacity-40 cursor-not-allowed"
                                  : "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 cursor-pointer shadow-xs"
                              }`}
                              title={!shiftOpen ? "Cannot settle while shift is closed" : "Settle Table"}
                              aria-label="Settle Table"
                            >
                              <span>💳</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: KEYPAD TO OPEN A TABLE (Enlarged 1.5x in width from 264px to 396px) */}
        <div className="w-[396px] flex flex-col h-full overflow-hidden bg-white border-l border-slate-200 flex-shrink-0">
          <TableKeypadPanel
            canOpenNewTables={canOpenNewTables && shiftOpen}
            isShiftOpen={shiftOpen}
            onOpenShift={onOpenShift}
            orders={displayOpenTables}
            tables={tables}
            areas={areas}
            activeAreaId={activeAreaId}
            branchId={branchId}
            restaurantId={restaurantId}
            externalBranchId={externalBranchId}
            cashierName={cashierName}
            selectedTable={tables.find(t => t.id === selectedTableId) || null}
            initialTableCode={initialTableCode}
            onSelectTable={(table) => {
              setSelectedTableId(table ? table.id : null);
            }}
            onTableStateChange={fetchState}
            onOpenOrderInCart={onOpenOrderInCart}
            onPrintPreCheckDoc={onPrintPreCheckDoc}
            isTableAdmin={isTableAdmin}
            onFireOrder={onFireOrder}
            getFireState={getFireState}
          />
        </div>
      </div>

      {/* Reservation Create / Edit Modal */}
      <ReservationModal
        isOpen={showReservationModal}
        onClose={() => {
          setShowReservationModal(false);
          setEditingReservation(null);
        }}
        onSaved={meta => {
          if (meta?.date && meta.date !== reservationDate) {
            setReservationDate(meta.date);
          }
          fetchReservations();
        }}
        editingReservation={editingReservation}
        defaultDate={reservationDate}
        restaurantId={restaurantId}
        branchId={branchId}
        branchName={branchName}
        cashierName={cashierName}
        areas={areas}
        tables={tablesWithReservations}
        existingReservations={reservations}
        branchCapacity={branchCapacity}
        canManage={canManageReservations}
        canCancel={canCancelReservation}
        canOverrideCapacity={canOverrideReservationCapacity}
      />

      {/* Reserved Floor Table Quick-Action Modal */}
      {reservedTablePrompt && reservedTablePrompt.upcoming_reservation && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-amber-300 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-amber-950">
                  Table {reservedTablePrompt.table_code} — Reserved
                </h4>
                <p className="text-xs font-bold text-amber-800 mt-0.5">
                  {reservedTablePrompt.upcoming_reservation.clients?.name || 'Guest'} •{' '}
                  {formatReservationTime(reservedTablePrompt.upcoming_reservation.reservation_time)} •{' '}
                  {reservedTablePrompt.upcoming_reservation.guest_count} guests
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReservedTablePrompt(null)}
                className="p-1.5 rounded-lg hover:bg-amber-100 text-amber-900 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-2.5">
              {reservedTablePrompt.upcoming_reservation.comments && (
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
                  Note: "{reservedTablePrompt.upcoming_reservation.comments}"
                </div>
              )}
              {canSeatReservation && (
                <button
                  type="button"
                  disabled={seatingReservedTable}
                  onClick={async () => {
                    if (!shiftOpen) {
                      setReservedTablePrompt(null);
                      onOpenShift?.();
                      return;
                    }
                    setSeatingReservedTable(true);
                    const res = await seatReservation({
                      reservation: reservedTablePrompt.upcoming_reservation!,
                      tableCode: reservedTablePrompt.table_code,
                      tableId: reservedTablePrompt.id,
                      branchId,
                      restaurantId,
                      externalBranchId,
                      waiterName: cashierName || 'Staff',
                      operatorName: cashierName || 'Staff'
                    });
                    setSeatingReservedTable(false);
                    if (!res.success) {
                      alert(res.error || 'Failed to seat reservation.');
                      return;
                    }
                    const guestCount = Number(reservedTablePrompt.upcoming_reservation?.guest_count) || 2;
                    setReservedTablePrompt(null);
                    fetchReservations();
                    fetchState();
                    refreshOrders();
                    if (onOpenOrderInCart && res.tableCode) {
                      onOpenOrderInCart(
                        res.orderId ?? null,
                        res.tableCode,
                        res.sessionId,
                        guestCount,
                        cashierName || 'Staff',
                        res.tableId,
                        true
                      );
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-black transition cursor-pointer"
                >
                  {seatingReservedTable ? 'Seating...' : 'Seat Reservation & Open Table'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setReservedTablePrompt(null);
                  setMainTab('reservations');
                }}
                className="w-full py-2 px-4 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-black transition cursor-pointer"
              >
                View in Reservations Tab
              </button>
              <button
                type="button"
                onClick={() => setReservedTablePrompt(null)}
                className="w-full py-2 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black transition cursor-pointer"
              >
                Keep Selected (Walk-in Override on Keypad)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Split Bill Modal (Only if cashier explicitly opens it) */}
      {tableForSplit && (
        <SplitBillModal
          isOpen={Boolean(tableForSplit)}
          table={tableForSplit}
          onClose={() => setTableForSplit(null)}
          onPayCheck={(chk) => {
            setActivePaymentOrder({
              id: chk.order_id,
              totalAmount: chk.total,
              checkId: chk.id,
              checkLabel: chk.label
            });
          }}
        />
      )}

      {/* Payment Modal */}
      {activePaymentOrder && (
        <PaymentModal
          isOpen={Boolean(activePaymentOrder)}
          orderId={activePaymentOrder.id}
          orderNumber={activePaymentOrder.checkLabel ? `${activePaymentOrder.id} (${activePaymentOrder.checkLabel})` : activePaymentOrder.id}
          orderTotal={activePaymentOrder.totalAmount}
          cashierName={cashierName}
          onClose={() => setActivePaymentOrder(null)}
          onPaymentComplete={async () => {
            setActivePaymentOrder(null);
            await fetchState();
          }}
        />
      )}

      {/* Manager Floor Plan Editor Overlay */}
      {isEditorOpen && (
        <FloorPlanEditor
          branchId={branchId}
          restaurantId={restaurantId}
          areas={areas}
          tables={tables}
          activeAreaId={activeAreaId}
          onSelectArea={(aId) => setActiveAreaId(aId)}
          onRefresh={fetchState}
          onClose={() => setIsEditorOpen(false)}
        />
      )}

      {/* Table Reconciliation Manager Modal (Rule 11) */}
      {showSyncModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-6 shadow-2xl flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div>
                <h3 className="text-lg font-black text-white flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 text-amber-400" />
                  Table Session Reconciliation Manager
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Active tables requiring synchronization between FLOW operations and OVRLOAD commerce.
                </p>
              </div>
              <button
                onClick={() => setShowSyncModal(false)}
                className="text-slate-400 hover:text-white p-2 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="py-4 space-y-3 max-h-[60vh] overflow-y-auto">
              {pendingSyncs.length === 0 ? (
                <div className="text-center py-8 text-emerald-400 font-bold text-sm">
                  ✓ All table sessions are fully synchronized.
                </div>
              ) : (
                pendingSyncs.map((sync) => {
                  const isRetrying = retryingSessionId === sync.sessionId;
                  return (
                    <div
                      key={sync.sessionId}
                      className="p-4 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between gap-4"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-black text-white text-base">
                            Table {sync.tableCode}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30 font-bold uppercase">
                            {sync.syncStatus}
                          </span>
                          <span className="text-xs text-slate-400">
                            ({sync.guestCount} guests)
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-1 truncate">
                          Session: <code className="text-slate-300 font-mono text-[11px]">{sync.sessionId}</code>
                        </div>
                        {sync.commerceOrderId && (
                          <div className="text-xs text-slate-400">
                            Commerce Order: <span className="text-amber-300 font-bold">#{sync.commerceOrderId}</span>
                          </div>
                        )}
                        {sync.lastSyncError && (
                          <div className="text-xs text-rose-400 mt-1 font-mono">
                            Error: {sync.lastSyncError}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isRetrying}
                        onClick={async () => {
                          setRetryingSessionId(sync.sessionId);
                          await retrySessionSync(sync.sessionId);
                          await fetchState();
                          setRetryingSessionId(null);
                        }}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider transition-all disabled:opacity-50 cursor-pointer"
                      >
                        {isRetrying ? 'Retrying...' : '[ RETRY ]'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Auto-reconciliation runs on reconnect and floor load.
              </span>
              <button
                type="button"
                onClick={() => setShowSyncModal(false)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Internal Waiter Shift Handover Modal (when parent does not manage it) */}
      {!onOpenWaiterHandover && isInternalHandoverOpen && (
        <WaiterHandoverModal
          isOpen={isInternalHandoverOpen}
          onClose={() => setIsInternalHandoverOpen(false)}
          restaurantId={restaurantId}
          branchId={branchId}
          branchName={branchName}
          currentUser={{
            name: cashierName || 'Waiter'
          }}
          onSuccess={() => {
            fetchState();
            refreshOrders();
          }}
        />
      )}
    </div>
  );
};
