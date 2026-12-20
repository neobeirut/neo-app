// FLOW POS — On Account Dues & Settlement Service
import { supabase, getGlobalRestaurantId } from '../../api/supabase';
import { isStaffMealCategoryName } from './staffMealService';
import { addDailyPayment, logDailyPaymentAudit } from './shiftCashBridge';

export type AccountType = 'client' | 'staff_meal';
export type SettlementPaymentMethod = 'Cash USD' | 'Cash LBP' | 'Credit Card' | 'Whish' | 'Bank Transfer';
export type AllocationMode = 'fifo' | 'specific';

export interface OnAccountOrderRow {
  id: string;
  orderNumber: string;
  createdAt: string;
  dateYmd: string;
  branchId: string | null;
  branchName: string;
  conceptId: string | null;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  accountType: AccountType;
  accountKey: string;
  totalUsd: number;
  paidUsd: number;
  remainingUsd: number;
  settlementStatus: 'unpaid' | 'partial' | 'settled';
  cashierName: string;
  itemsSummary: string;
}

export interface AccountSettlementRecord {
  id: string;
  restaurant_id: string;
  concept_id?: string | null;
  branch_id?: string | null;
  branch_name?: string | null;
  shift_id?: string | null;
  shift_label?: string | null;
  settlement_date: string;
  account_type: AccountType;
  account_key: string;
  customer_id?: string | null;
  customer_name: string;
  customer_phone?: string | null;
  amount_usd: number;
  payment_method: string;
  currency: 'USD' | 'LBP';
  tendered_amount?: number | null;
  exchange_rate?: number | null;
  reference_no?: string | null;
  notes?: string | null;
  allocation_mode: AllocationMode;
  daily_payment_id?: string | null;
  collected_by: string;
  collected_by_id?: string | null;
  is_voided: boolean;
  created_at: string;
  allocations?: Array<{
    id: string;
    order_id: string;
    order_number?: string | null;
    allocated_usd: number;
  }>;
}

export interface AccountLedgerSummary {
  accountKey: string;
  accountType: AccountType;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  totalBilledUsd: number;
  totalPaidUsd: number;
  outstandingUsd: number;
  openOrderCount: number;
  totalOrderCount: number;
  oldestUnpaidDate: string | null;
  lastOrderDate: string | null;
  orders: OnAccountOrderRow[];
  settlements: AccountSettlementRecord[];
}

export interface LoadAccountLedgerResult {
  accounts: AccountLedgerSummary[];
  tableMissing: boolean;
  error?: string;
}

export interface RecordSettlementInput {
  restaurantId?: string | null;
  conceptId?: string | null;
  branchId?: string | null;
  branchName: string;
  shiftId?: string | null;
  shiftLabel?: string | null;
  settlementDate?: string;
  accountType: AccountType;
  accountKey: string;
  customerId?: string | null;
  customerName: string;
  customerPhone?: string | null;
  paymentMethod: SettlementPaymentMethod;
  amountUsd: number;
  tenderedAmount?: number;
  exchangeRate?: number;
  referenceNo?: string;
  notes?: string;
  allocationMode: AllocationMode;
  selectedOrderIds?: string[];
  openOrders: OnAccountOrderRow[];
  collectedBy: string;
  collectedById?: string | null;
}

export interface RecordSettlementResult {
  success: boolean;
  settlement?: AccountSettlementRecord;
  allocatedCount?: number;
  cashInRecorded?: boolean;
  error?: string;
}

const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

function isMissingTableError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('account_settlements') && (msg.includes('does not exist') || msg.includes('not find the table'));
}

export function isOnAccountPaymentMethod(raw?: string | null): boolean {
  const lower = String(raw || '').trim().toLowerCase();
  if (!lower) return false;
  if (lower.includes('card') || lower.includes('visa') || lower.includes('master')) return false;
  return (
    lower.includes('account') ||
    lower === 'credit' ||
    lower === 'on credit' ||
    lower === 'on_credit' ||
    lower === 'client credit'
  );
}

function isCanceledOrder(o: any): boolean {
  if (o?.is_canceled === true) return true;
  const st = String(o?.status || '').toLowerCase();
  return ['cancelled', 'canceled', 'void', 'voided', 'refunded'].includes(st);
}

export function normalizePhoneDigits(phone?: string | null): string {
  return String(phone || '').replace(/\D/g, '');
}

export function buildAccountKey(accountType: AccountType, customerName: string, customerPhone?: string | null): string {
  const cleanName = String(customerName || 'Unknown').trim().toLowerCase().replace(/\s+/g, ' ');
  if (accountType === 'staff_meal') {
    return `staff:${cleanName}`;
  }
  const digits = normalizePhoneDigits(customerPhone);
  if (digits.length >= 6) {
    return `phone:${digits.slice(-8)}`;
  }
  return `name:${cleanName}`;
}

function getBeirutTodayYmd(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Beirut',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * Loads all On Account orders and their settlements, grouped by account (client or staff_meal).
 */
export async function loadAccountLedgers(params?: {
  restaurantId?: string | null;
  branchId?: string | null;
  conceptId?: string | null;
}): Promise<LoadAccountLedgerResult> {
  try {
    const rid = params?.restaurantId || getGlobalRestaurantId();
    if (!rid) return { accounts: [], tableMissing: false, error: 'Missing restaurant ID' };

    // 1. Fetch branches map for readable branch names
    const { data: branchRows } = await supabase
      .from('branches')
      .select('id, name')
      .eq('restaurant_id', rid);
    const branchMap = new Map<string, string>();
    (branchRows || []).forEach((b: any) => {
      if (b?.id) branchMap.set(String(b.id), b.name || String(b.id));
    });
    // Map external (commerce) branch IDs to the FLOW branch name as well
    try {
      const { data: links } = await supabase
        .from('commerce_branch_links')
        .select('flow_branch_id, external_branch_id')
        .eq('restaurant_id', rid);
      (links || []).forEach((l: any) => {
        if (l?.flow_branch_id && l.external_branch_id != null) {
          const n = branchMap.get(String(l.flow_branch_id));
          if (n) branchMap.set(String(l.external_branch_id), n);
        }
      });
    } catch {
      // optional table
    }

    // 2. Fetch employee names to help classify legacy Staff Meal orders accurately
    const employeeNames = new Set<string>();
    try {
      const { data: empRows } = await supabase
        .from('employees')
        .select('*')
        .eq('restaurant_id', rid);
      (empRows || []).forEach((e: any) => {
        const composed = [e?.first_name, e?.last_name].filter(Boolean).join(' ');
        [e?.full_name, e?.name, composed].forEach((raw) => {
          const n = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
          if (n) employeeNames.add(n);
        });
      });
    } catch {
      // non-fatal
    }

    // 3. Fetch On Account orders (paged)
    const rawOrders: any[] = [];
    for (let offset = 0; offset < 10000; offset += 1000) {
      let ordersQuery = supabase
        .from('pos_orders')
        .select('id, invoice_number, invoice_series, created_at, branch_id, concept_id, customer_id, customer_name, customer_phone, payment_method, status, is_canceled, total_amount, cashier_name')
        .eq('restaurant_id', rid)
        .or('payment_method.ilike.%account%,payment_method.ilike.%credit%')
        .order('created_at', { ascending: true })
        .range(offset, offset + 999);

      if (params?.branchId && params.branchId !== 'ALL') {
        ordersQuery = ordersQuery.eq('branch_id', params.branchId);
      }
      if (params?.conceptId && params.conceptId !== 'ALL') {
        ordersQuery = ordersQuery.eq('concept_id', params.conceptId);
      }

      const { data, error: ordersErr } = await ordersQuery;
      if (ordersErr) {
        return { accounts: [], tableMissing: false, error: ordersErr.message };
      }
      rawOrders.push(...(data || []));
      if (!data || data.length < 1000) break;
    }

    const onAccountOrders = rawOrders.filter(
      (o: any) => !isCanceledOrder(o) && isOnAccountPaymentMethod(o.payment_method) && (Number(o.total_amount) || 0) > 0
    );

    // 4. Fetch order_items in chunks to detect Staff Meal items & build item summaries
    const orderIds = onAccountOrders.map((o: any) => o.id);
    const itemsByOrder = new Map<string, Array<{ name: string; quantity: number; isStaff: boolean }>>();

    // Also fetch staff-category product IDs if available
    const staffProductIds = new Set<string>();
    try {
      const { data: cats } = await supabase
        .from('categories')
        .select('id, name')
        .eq('restaurant_id', rid);
      const staffCatIds = new Set<string>();
      (cats || []).forEach((c: any) => {
        if (isStaffMealCategoryName(c?.name)) staffCatIds.add(String(c.id));
      });
      if (staffCatIds.size > 0) {
        const { data: prods } = await supabase
          .from('products')
          .select('id, category_id, name')
          .eq('restaurant_id', rid);
        (prods || []).forEach((p: any) => {
          if (staffCatIds.has(String(p.category_id)) || isStaffMealCategoryName(p.name)) {
            staffProductIds.add(String(p.id));
          }
        });
      }
    } catch {
      // Non-fatal fallback
    }

    const CHUNK = 200;
    for (let i = 0; i < orderIds.length; i += CHUNK) {
      const slice = orderIds.slice(i, i + CHUNK);
      const { data: itemsRows } = await supabase
        .from('pos_order_items')
        .select('*')
        .in('order_id', slice);

      (itemsRows || []).forEach((it: any) => {
        const oid = String(it.order_id);
        const itemName = String(it.product_name || it.name || 'Item').trim();
        const isStaff =
          (it.product_id && staffProductIds.has(String(it.product_id))) ||
          itemName.toLowerCase().includes('staff meal') ||
          isStaffMealCategoryName(itemName);
        if (!itemsByOrder.has(oid)) itemsByOrder.set(oid, []);
        itemsByOrder.get(oid)!.push({
          name: itemName,
          quantity: Number(it.quantity) || 1,
          isStaff,
        });
      });
    }

    // 5. Fetch settlements & allocations
    let tableMissing = false;
    let settlements: AccountSettlementRecord[] = [];
    const paidByOrderId = new Map<string, number>();

    const { data: settRows, error: settErr } = await supabase
      .from('account_settlements')
      .select('*, account_settlement_allocations(id, order_id, order_number, allocated_usd)')
      .eq('restaurant_id', rid)
      .eq('is_voided', false)
      .order('created_at', { ascending: false })
      .limit(3000);

    if (settErr) {
      if (isMissingTableError(settErr)) {
        tableMissing = true;
      } else {
        console.warn('[accountSettlementService] Failed loading settlements:', settErr.message);
      }
    } else if (settRows) {
      settlements = settRows.map((s: any) => {
        const allocs = Array.isArray(s.account_settlement_allocations) ? s.account_settlement_allocations : [];
        allocs.forEach((a: any) => {
          const oid = String(a.order_id);
          paidByOrderId.set(oid, round2((paidByOrderId.get(oid) || 0) + (Number(a.allocated_usd) || 0)));
        });
        return {
          ...s,
          amount_usd: Number(s.amount_usd) || 0,
          tendered_amount: s.tendered_amount != null ? Number(s.tendered_amount) : null,
          exchange_rate: s.exchange_rate != null ? Number(s.exchange_rate) : 90000,
          allocations: allocs.map((a: any) => ({
            id: a.id,
            order_id: String(a.order_id),
            order_number: a.order_number || null,
            allocated_usd: Number(a.allocated_usd) || 0,
          })),
        } as AccountSettlementRecord;
      });
    }

    // 6. Group into AccountLedgerSummary
    const accountMap = new Map<string, AccountLedgerSummary>();

    onAccountOrders.forEach((o: any) => {
      const oid = String(o.id);
      const items = itemsByOrder.get(oid) || [];
      const custName = String(o.customer_name || 'Unknown Account').trim();
      const custPhone = String(o.customer_phone || '').trim();
      const hasStaffItem = items.some((it) => it.isStaff);
      const matchesEmployee = !custPhone && employeeNames.has(custName.toLowerCase());
      const accountType: AccountType = hasStaffItem || matchesEmployee ? 'staff_meal' : 'client';
      const accountKey = buildAccountKey(accountType, custName, custPhone);

      const totalUsd = round2(Number(o.total_amount) || 0);
      const paidUsd = round2(Math.min(totalUsd, paidByOrderId.get(oid) || 0));
      const remainingUsd = round2(Math.max(0, totalUsd - paidUsd));
      const settlementStatus: 'unpaid' | 'partial' | 'settled' =
        remainingUsd <= 0.009 ? 'settled' : paidUsd > 0.009 ? 'partial' : 'unpaid';

      const createdAt = String(o.created_at || '');
      const dateYmd = createdAt ? createdAt.slice(0, 10) : '';
      const orderNumber = o.invoice_number
        ? `${o.invoice_series && o.invoice_series !== 'MAIN' ? `${o.invoice_series}-` : '#'}${o.invoice_number}`
        : `#${oid.slice(0, 8)}`;
      const itemsSummary = items
        .slice(0, 4)
        .map((it) => `${it.quantity}× ${it.name}`)
        .join(', ') + (items.length > 4 ? ` +${items.length - 4} more` : '');

      const orderRow: OnAccountOrderRow = {
        id: oid,
        orderNumber,
        createdAt,
        dateYmd,
        branchId: o.branch_id ? String(o.branch_id) : null,
        branchName: o.branch_id ? (branchMap.get(String(o.branch_id)) || String(o.branch_id)) : 'Main',
        conceptId: o.concept_id ? String(o.concept_id) : null,
        customerId: o.customer_id ? String(o.customer_id) : null,
        customerName: custName,
        customerPhone: custPhone,
        accountType,
        accountKey,
        totalUsd,
        paidUsd,
        remainingUsd,
        settlementStatus,
        cashierName: String(o.cashier_name || 'POS'),
        itemsSummary: itemsSummary || 'On Account Order',
      };

      let acc = accountMap.get(accountKey);
      if (!acc) {
        acc = {
          accountKey,
          accountType,
          customerId: orderRow.customerId,
          customerName: custName,
          customerPhone: custPhone,
          totalBilledUsd: 0,
          totalPaidUsd: 0,
          outstandingUsd: 0,
          openOrderCount: 0,
          totalOrderCount: 0,
          oldestUnpaidDate: null,
          lastOrderDate: null,
          orders: [],
          settlements: [],
        };
        accountMap.set(accountKey, acc);
      }

      // Prefer non-empty phone / customerId
      if (!acc.customerPhone && custPhone) acc.customerPhone = custPhone;
      if (!acc.customerId && orderRow.customerId) acc.customerId = orderRow.customerId;

      acc.orders.push(orderRow);
      acc.totalBilledUsd = round2(acc.totalBilledUsd + totalUsd);
      acc.totalPaidUsd = round2(acc.totalPaidUsd + paidUsd);
      acc.outstandingUsd = round2(acc.outstandingUsd + remainingUsd);
      acc.totalOrderCount += 1;
      if (remainingUsd > 0.009) {
        acc.openOrderCount += 1;
        if (!acc.oldestUnpaidDate || (dateYmd && dateYmd < acc.oldestUnpaidDate)) {
          acc.oldestUnpaidDate = dateYmd;
        }
      }
      if (!acc.lastOrderDate || (dateYmd && dateYmd > acc.lastOrderDate)) {
        acc.lastOrderDate = dateYmd;
      }
    });

    // Attach settlements to accounts
    settlements.forEach((s) => {
      const acc = accountMap.get(s.account_key);
      if (acc) {
        acc.settlements.push(s);
      }
    });

    const accounts = Array.from(accountMap.values()).sort((a, b) => {
      if (b.outstandingUsd !== a.outstandingUsd) return b.outstandingUsd - a.outstandingUsd;
      return (a.customerName || '').localeCompare(b.customerName || '');
    });

    return { accounts, tableMissing };
  } catch (err: any) {
    console.error('[accountSettlementService] Exception:', err);
    return { accounts: [], tableMissing: false, error: err?.message || 'Failed to load account ledgers' };
  }
}

/**
 * Records a full or partial due payment collected at the POS terminal.
 * - Allocates payment to open orders (FIFO or specific selected orders).
 * - If paid in Cash USD or Cash LBP, automatically creates a CashIn entry in daily_payments
 *   so the active POS shift drawer balances with zero variance and without double-counting sales.
 */
export async function recordAccountSettlement(input: RecordSettlementInput): Promise<RecordSettlementResult> {
  try {
    const rid = input.restaurantId || getGlobalRestaurantId();
    if (!rid) return { success: false, error: 'Missing restaurant ID' };

    const amountUsd = round2(input.amountUsd);
    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      return { success: false, error: 'Payment amount must be greater than $0.00' };
    }

    const isCashPayment = input.paymentMethod === 'Cash USD' || input.paymentMethod === 'Cash LBP';
    if (isCashPayment && !input.shiftId) {
      return { success: false, error: 'An open POS shift is required to collect cash dues.' };
    }

    // Build target orders list (oldest first)
    let targetOrders = input.openOrders
      .filter((o) => o.remainingUsd > 0.009)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    if (input.allocationMode === 'specific' && input.selectedOrderIds && input.selectedOrderIds.length > 0) {
      const selectedSet = new Set(input.selectedOrderIds.map(String));
      targetOrders = targetOrders.filter((o) => selectedSet.has(String(o.id)));
    }

    const maxAllocatable = round2(targetOrders.reduce((sum, o) => sum + o.remainingUsd, 0));
    if (maxAllocatable <= 0) {
      return { success: false, error: 'No unpaid orders available for allocation.' };
    }
    if (amountUsd > round2(maxAllocatable + 0.01)) {
      return {
        success: false,
        error: `Amount ($${amountUsd.toFixed(2)}) exceeds the selected open balance ($${maxAllocatable.toFixed(2)}).`,
      };
    }

    // Compute per-order allocations (oldest first)
    let remainingToAllocate = amountUsd;
    const allocations: Array<{ order_id: string; order_number: string; allocated_usd: number }> = [];
    for (const ord of targetOrders) {
      if (remainingToAllocate <= 0.009) break;
      const alloc = round2(Math.min(remainingToAllocate, ord.remainingUsd));
      if (alloc > 0) {
        allocations.push({
          order_id: String(ord.id),
          order_number: ord.orderNumber,
          allocated_usd: alloc,
        });
        remainingToAllocate = round2(remainingToAllocate - alloc);
      }
    }

    const settlementDate = input.settlementDate || getBeirutTodayYmd();
    const currency: 'USD' | 'LBP' = input.paymentMethod === 'Cash LBP' ? 'LBP' : 'USD';
    const exchangeRate = Number(input.exchangeRate) || 90000;
    const tenderedAmount =
      input.tenderedAmount !== undefined
        ? input.tenderedAmount
        : currency === 'LBP'
        ? Math.round(amountUsd * exchangeRate)
        : amountUsd;

    // 1. Insert settlement row
    const { data: insertedSettlement, error: settErr } = await supabase
      .from('account_settlements')
      .insert([
        {
          restaurant_id: rid,
          concept_id: input.conceptId || null,
          branch_id: input.branchId || null,
          branch_name: input.branchName || 'Main',
          shift_id: input.shiftId || null,
          shift_label: input.shiftLabel || null,
          settlement_date: settlementDate,
          account_type: input.accountType,
          account_key: input.accountKey,
          customer_id: input.customerId || null,
          customer_name: input.customerName,
          customer_phone: input.customerPhone || null,
          amount_usd: amountUsd,
          payment_method: input.paymentMethod,
          currency,
          tendered_amount: tenderedAmount,
          exchange_rate: exchangeRate,
          reference_no: input.referenceNo?.trim() || null,
          notes: input.notes?.trim() || null,
          allocation_mode: input.allocationMode,
          collected_by: input.collectedBy || 'Cashier',
          collected_by_id: input.collectedById || null,
          is_voided: false,
        },
      ])
      .select()
      .single();

    if (settErr || !insertedSettlement) {
      if (isMissingTableError(settErr)) {
        return {
          success: false,
          error: 'Database migration required: please run database/migrations/20261219_account_settlements.sql in Supabase first.',
        };
      }
      return { success: false, error: settErr?.message || 'Failed to save settlement' };
    }

    // 2. Insert order allocations
    if (allocations.length > 0) {
      const { error: allocErr } = await supabase
        .from('account_settlement_allocations')
        .insert(
          allocations.map((a) => ({
            settlement_id: insertedSettlement.id,
            order_id: a.order_id,
            order_number: a.order_number,
            allocated_usd: a.allocated_usd,
          }))
        );
      if (allocErr) {
        console.error('[accountSettlementService] Failed inserting allocations:', allocErr.message);
      }
    }

    // 3. If collected in Cash USD or Cash LBP, log CashIn to daily_payments so CloseShiftModal balances the drawer!
    let cashInRecorded = false;
    if (isCashPayment) {
      const cashUsd = currency === 'USD' ? amountUsd : 0;
      const cashLbp = currency === 'LBP' ? Math.round(tenderedAmount) : 0;
      const labelPrefix = input.accountType === 'staff_meal' ? 'Staff Meal Due' : 'Account Due';
      const supplierLabel = `${labelPrefix} — ${input.customerName}`;

      const dpPayload: any = {
        date: settlementDate,
        branch: input.branchName || 'Main',
        shift: input.shiftLabel || 'AM',
        supplier: supplierLabel,
        amount_usd: cashUsd,
        amount_lbp: cashLbp,
        type: 'CashIn',
        has_invoice: false,
        user_name: input.collectedBy || 'Cashier',
        status: 'Paid',
        restaurant_id: rid,
      };
      if (input.conceptId) {
        dpPayload.concept_id = input.conceptId;
      }

      const dpRes = await addDailyPayment(dpPayload);
      if (dpRes.success && dpRes.data?.id) {
        cashInRecorded = true;
        await supabase
          .from('account_settlements')
          .update({ daily_payment_id: String(dpRes.data.id) })
          .eq('id', insertedSettlement.id);

        await logDailyPaymentAudit({
          action: 'POS_CASH_IN',
          dailyPaymentId: String(dpRes.data.id),
          cashierName: input.collectedBy || 'Cashier',
          recordType: 'CashIn',
          reason: `${labelPrefix} settlement (${allocations.length} order${allocations.length === 1 ? '' : 's'})`,
          supplier: supplierLabel,
          amountUsd: cashUsd,
          amountLbp: cashLbp,
          branch: input.branchName || 'Main',
          shift: input.shiftLabel || 'AM',
          date: settlementDate,
          notes: input.notes?.trim() || null,
          restaurantId: rid,
        });
      }
    }

    return {
      success: true,
      settlement: {
        ...insertedSettlement,
        amount_usd: amountUsd,
        allocations: allocations.map((a, idx) => ({ id: `${insertedSettlement.id}-${idx}`, ...a })),
      } as AccountSettlementRecord,
      allocatedCount: allocations.length,
      cashInRecorded,
    };
  } catch (err: any) {
    console.error('[accountSettlementService] Record settlement exception:', err);
    return { success: false, error: err?.message || 'Unexpected error recording settlement' };
  }
}
