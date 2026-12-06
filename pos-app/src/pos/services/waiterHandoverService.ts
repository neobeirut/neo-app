// FLOW POS — Waiter Shift Handover (Transfer All Tables Between Waiters with PIN Approval)
import { supabase } from '../../api/supabase';
import { checkHasPosTerminalAccess, logSensitivePosAction } from './posPermissionService';

export interface WaiterStaffOption {
  id: string;
  name: string;
  role: string;
  branch?: string | null;
}

export interface HandoverTableSummary {
  key: string;
  tableId?: string | null;
  tableCode: string;
  sessionId?: string | null;
  orderId?: number | string | null;
  guestCount: number;
  totalBill: number;
  assignedWaiter: string;
}

const ACTIVE_SESSION_STATUSES = ['open', 'opening', 'occupied', 'bill_requested', 'closing'];
const ACTIVE_ORDER_STATUSES = ['held', 'preparing', 'new', 'confirmed', 'ready', 'open', 'occupied', 'bill_requested'];
const GENERIC_WAITER_NAMES = new Set(['', 'cashier', 'staff', 'unassigned', 'waiter']);

function normalizeName(name?: string | null): string {
  return (name || '').trim().toLowerCase();
}

function normalizeTableCode(code?: string | null): string {
  return (code || '').trim().toUpperCase().replace(/^TABLE\s*/i, '').replace(/^T/i, '');
}

/**
 * Fetches active staff members with POS access for the restaurant.
 */
export async function fetchBranchWaiters(
  restaurantId: string
): Promise<WaiterStaffOption[]> {
  try {
    let { data, error } = await supabase
      .from('users')
      .select('id, name, display_name, role, branch, permissions, admin_permissions, departments, is_active, restaurant_id')
      .eq('restaurant_id', restaurantId)
      .eq('is_active', true)
      .order('name');

    if (error || !data || data.length === 0) {
      const fallback = await supabase
        .from('users')
        .select('id, name, display_name, role, branch, permissions, admin_permissions, departments, is_active, restaurant_id')
        .eq('is_active', true)
        .order('name');
      data = fallback.data || [];
    }

    let appPerms: any[] = [];
    try {
      const { data: permsData } = await supabase.from('app_permissions').select('*');
      appPerms = permsData || [];
    } catch {}

    const filtered = (data || []).filter((u: any) => {
      if (u.is_active === false) return false;
      // Include anyone with POS terminal access or waiter/floor roles
      const r = (u.role || '').toLowerCase();
      if (['waiter', 'server', 'runner', 'floor_supervisor', 'cashier', 'manager', 'admin', 'superadmin'].includes(r)) {
        return true;
      }
      return checkHasPosTerminalAccess(u, appPerms);
    });

    const seen = new Set<string>();
    const options: WaiterStaffOption[] = [];
    for (const u of filtered) {
      const displayName = (u.display_name || u.name || '').trim();
      if (!displayName) continue;
      const dedupeKey = String(u.id);
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      options.push({
        id: String(u.id),
        name: displayName,
        role: u.role || 'waiter',
        branch: u.branch || null
      });
    }

    return options.sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.warn('[waiterHandoverService] fetchBranchWaiters failed:', err);
    return [];
  }
}

/**
 * Fetches all currently open/occupied tables in a branch and groups them by assigned waiter.
 */
export async function fetchOpenTablesByWaiter(branchId: string): Promise<{
  tables: HandoverTableSummary[];
  byWaiter: Record<string, HandoverTableSummary[]>;
}> {
  const tableMap = new Map<string, HandoverTableSummary>();

  try {
    const [sessionsRes, ordersRes] = await Promise.all([
      supabase
        .from('pos_table_sessions')
        .select(`
          id, branch_id, commerce_order_id,
          assigned_waiter_user_id, assigned_waiter_name_snapshot,
          guest_count, status,
          tables:pos_table_session_tables(table_id, is_primary, table:pos_tables(id, table_code))
        `)
        .eq('branch_id', branchId)
        .in('status', ACTIVE_SESSION_STATUSES),
      supabase
        .from('pos_orders')
        .select('id, branch_id, table_label, total_amount, status, items_count, guest_count, waiter_name')
        .in('status', ACTIVE_ORDER_STATUSES)
        .not('table_label', 'is', null)
    ]);

    const ordersById = new Map<string, any>();
    const branchOrders: any[] = [];
    for (const o of ordersRes.data || []) {
      // Keep orders belonging to this branch (or without branch_id)
      if (o.branch_id && String(o.branch_id) !== String(branchId)) continue;
      ordersById.set(String(o.id), o);
      branchOrders.push(o);
    }

    // 1. Hydrate from active sessions that have an active order (or open session)
    for (const sess of sessionsRes.data || []) {
      const links = (sess as any).tables || [];
      const primary = links.find((l: any) => l.is_primary) || links[0];
      const tableCodeRaw = primary?.table?.table_code;
      const tableId = primary?.table?.id || primary?.table_id || null;
      const liveOrder = sess.commerce_order_id ? ordersById.get(String(sess.commerce_order_id)) : null;

      // Skip orphaned sessions with no order & no table code
      if (!tableCodeRaw && !liveOrder) continue;
      if (sess.commerce_order_id && !liveOrder) continue;

      const tableCode = tableCodeRaw || liveOrder?.table_label || 'Table';
      const normCode = normalizeTableCode(tableCode);
      const assignedWaiter = (
        sess.assigned_waiter_name_snapshot ||
        liveOrder?.waiter_name ||
        ''
      ).trim();

      if (!assignedWaiter || GENERIC_WAITER_NAMES.has(normalizeName(assignedWaiter))) continue;

      const key = liveOrder ? `order-${liveOrder.id}` : `session-${sess.id}`;
      tableMap.set(normCode || key, {
        key,
        tableId,
        tableCode,
        sessionId: sess.id,
        orderId: liveOrder?.id ?? sess.commerce_order_id ?? null,
        guestCount: Number(sess.guest_count || liveOrder?.guest_count || 1),
        totalBill: parseFloat(liveOrder?.total_amount || 0) || 0,
        assignedWaiter
      });
    }

    // 2. Hydrate any open dine-in pos_orders that weren't attached to a session row
    for (const ord of branchOrders) {
      const tableCode = String(ord.table_label || '').trim();
      if (!tableCode) continue;
      const normCode = normalizeTableCode(tableCode);
      const assignedWaiter = (ord.waiter_name || '').trim();
      if (!assignedWaiter || GENERIC_WAITER_NAMES.has(normalizeName(assignedWaiter))) continue;

      const existing = tableMap.get(normCode);
      if (existing) {
        if (!existing.orderId) existing.orderId = ord.id;
        if (existing.totalBill === 0) existing.totalBill = parseFloat(ord.total_amount || 0) || 0;
        continue;
      }

      tableMap.set(normCode || `order-${ord.id}`, {
        key: `order-${ord.id}`,
        tableId: null,
        tableCode,
        sessionId: null,
        orderId: ord.id,
        guestCount: Number(ord.guest_count || 1),
        totalBill: parseFloat(ord.total_amount || 0) || 0,
        assignedWaiter
      });
    }
  } catch (err) {
    console.warn('[waiterHandoverService] fetchOpenTablesByWaiter failed:', err);
  }

  const tables = Array.from(tableMap.values()).sort((a, b) =>
    normalizeTableCode(a.tableCode).localeCompare(normalizeTableCode(b.tableCode), undefined, {
      numeric: true,
      sensitivity: 'base'
    })
  );

  const byWaiter: Record<string, HandoverTableSummary[]> = {};
  for (const t of tables) {
    const wName = t.assignedWaiter;
    if (!byWaiter[wName]) byWaiter[wName] = [];
    byWaiter[wName].push(t);
  }

  return { tables, byWaiter };
}

/**
 * Verifies that the entered PIN belongs specifically to the required approving waiter.
 */
export async function verifyWaiterPin(
  restaurantId: string,
  expectedWaiter: { id?: string | null; name: string },
  pinCode: string
): Promise<{
  success: boolean;
  verifiedUser?: { id: string; name: string; role: string };
  error?: string;
}> {
  try {
    const cleanPin = pinCode.trim();
    if (!cleanPin || cleanPin.length < 3) {
      return { success: false, error: 'Please enter a valid PIN (at least 3 digits).' };
    }

    let { data: users, error: dbErr } = await supabase
      .from('users')
      .select('id, name, display_name, role, pin, pin_code, is_active, restaurant_id')
      .eq('restaurant_id', restaurantId)
      .eq('is_active', true)
      .or(`pin.eq.${cleanPin},pin_code.eq.${cleanPin}`);

    if (dbErr) throw new Error(dbErr.message);

    // Fallback without restaurant_id filter in case staff record belongs to shared org
    if (!users || users.length === 0) {
      const fb = await supabase
        .from('users')
        .select('id, name, display_name, role, pin, pin_code, is_active, restaurant_id')
        .eq('is_active', true)
        .or(`pin.eq.${cleanPin},pin_code.eq.${cleanPin}`);
      users = fb.data || [];
    }

    if (!users || users.length === 0) {
      return { success: false, error: `Incorrect PIN for ${expectedWaiter.name}.` };
    }

    const expectedNameNorm = normalizeName(expectedWaiter.name);
    const matched = users.find((u: any) => {
      if (expectedWaiter.id && String(u.id) === String(expectedWaiter.id)) return true;
      const n1 = normalizeName(u.display_name);
      const n2 = normalizeName(u.name);
      return (n1 && n1 === expectedNameNorm) || (n2 && n2 === expectedNameNorm);
    });

    if (!matched) {
      const otherName = users[0]?.display_name || users[0]?.name || 'another staff member';
      return {
        success: false,
        error: `This PIN belongs to ${otherName}. ${expectedWaiter.name} must enter their own PIN to approve.`
      };
    }

    return {
      success: true,
      verifiedUser: {
        id: String(matched.id),
        name: (matched.display_name || matched.name || expectedWaiter.name).trim(),
        role: matched.role || 'waiter'
      }
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'PIN verification failed.' };
  }
}

export interface ExecuteWaiterHandoverParams {
  restaurantId: string;
  branchId: string;
  branchName: string;
  direction: 'handover_out' | 'takeover_in';
  fromWaiter: { id?: string | null; name: string };
  toWaiter: { id?: string | null; name: string };
  initiator: { id?: string | null; name: string; role?: string };
  approver: { id: string; name: string; role?: string };
  tables: HandoverTableSummary[];
}

/**
 * Transfers ownership of selected/all open tables from `fromWaiter` to `toWaiter`.
 * Updates both `pos_table_sessions` and `pos_orders`, and records an audit log entry.
 */
export async function executeWaiterTableHandover(
  params: ExecuteWaiterHandoverParams
): Promise<{ success: boolean; transferredCount: number; error?: string }> {
  try {
    const {
      restaurantId,
      branchId,
      branchName,
      direction,
      fromWaiter,
      toWaiter,
      initiator,
      approver,
      tables
    } = params;

    if (!tables || tables.length === 0) {
      return { success: false, transferredCount: 0, error: 'No tables selected to transfer.' };
    }

    const sessionIds = tables
      .map(t => t.sessionId)
      .filter((id): id is string => Boolean(id));

    const orderIds = tables
      .map(t => t.orderId)
      .filter((id): id is string | number => id !== null && id !== undefined && String(id).trim() !== '');

    // 1. Update pos_table_sessions by explicit sessionIds
    if (sessionIds.length > 0) {
      const { error: sessErr } = await supabase
        .from('pos_table_sessions')
        .update({
          assigned_waiter_user_id: toWaiter.id || null,
          assigned_waiter_name_snapshot: toWaiter.name
        })
        .in('id', sessionIds);

      if (sessErr) throw new Error(`Failed to update table sessions: ${sessErr.message}`);
    }

    // 2. Also update any active sessions linked to those commerce_order_ids (in case sessionId was omitted)
    if (orderIds.length > 0) {
      await supabase
        .from('pos_table_sessions')
        .update({
          assigned_waiter_user_id: toWaiter.id || null,
          assigned_waiter_name_snapshot: toWaiter.name
        })
        .eq('branch_id', branchId)
        .in('status', ACTIVE_SESSION_STATUSES)
        .in('commerce_order_id', orderIds);
    }

    // 3. Update pos_orders waiter_name for all transferred order IDs
    if (orderIds.length > 0) {
      const { error: ordErr } = await supabase
        .from('pos_orders')
        .update({
          waiter_name: toWaiter.name
        })
        .in('id', orderIds);

      if (ordErr) throw new Error(`Failed to update table orders: ${ordErr.message}`);
    }

    // 4. Write audit trail
    const tableCodes = tables.map(t => t.tableCode);
    await logSensitivePosAction({
      restaurantId,
      employeeId: String(initiator.id || 'unknown'),
      employeeName: initiator.name,
      authorizerId: approver.id,
      authorizerName: approver.name,
      branch: branchName,
      tableNumber: tableCodes.join(', '),
      actionType: 'waiter_table_handover',
      actionLabel:
        direction === 'handover_out'
          ? `Shift Handover: ${fromWaiter.name} -> ${toWaiter.name} (${tables.length} tables)`
          : `Table Takeover: ${toWaiter.name} took ${tables.length} tables from ${fromWaiter.name}`,
      previousValue: { waiter: fromWaiter.name, tables: tableCodes },
      newValue: { waiter: toWaiter.name, tables: tableCodes },
      reason: `Approved via PIN by ${approver.name}`,
      status: 'approved'
    });

    // 5. Notify live UI components to refresh floor state & orders immediately
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('flow:table_transferred', {
          detail: {
            fromWaiter: fromWaiter.name,
            toWaiter: toWaiter.name,
            tableCodes
          }
        })
      );
    }

    return { success: true, transferredCount: tables.length };
  } catch (err: any) {
    console.error('[waiterHandoverService] executeWaiterTableHandover error:', err);
    return {
      success: false,
      transferredCount: 0,
      error: err?.message || 'Failed to transfer tables.'
    };
  }
}
