// Admin — Sales on Account report (read-only).
// Mirrors the grouping logic of pos-app/src/pos/services/accountSettlementService.ts.
// Due payments are collected at the POS terminal (Account Dues); this service only reads.
import { supabasePublic as supabase } from '../api/supabase';

export type AccountType = 'client' | 'staff_meal';
export type SettlementStatus = 'unpaid' | 'partial' | 'settled';

export interface OnAccountOrder {
  id: string;
  orderNumber: string;
  createdAt: string;
  dateYmd: string;
  branchId: string | null;
  branchName: string;
  conceptId: string | null;
  customerName: string;
  customerPhone: string;
  accountType: AccountType;
  accountKey: string;
  totalUsd: number;
  paidUsd: number;
  remainingUsd: number;
  status: SettlementStatus;
  cashierName: string;
  itemsSummary: string;
}

export interface AccountSettlement {
  id: string;
  settlementDate: string;
  createdAt: string;
  accountType: AccountType;
  accountKey: string;
  customerName: string;
  customerPhone: string;
  amountUsd: number;
  paymentMethod: string;
  currency: 'USD' | 'LBP';
  tenderedAmount: number | null;
  branchName: string;
  shiftLabel: string;
  referenceNo: string;
  notes: string;
  collectedBy: string;
  drawerCashIn: boolean;
  allocations: Array<{ orderId: string; orderNumber: string; allocatedUsd: number }>;
}

export interface AccountSummary {
  accountKey: string;
  accountType: AccountType;
  customerName: string;
  customerPhone: string;
  totalBilledUsd: number;
  totalPaidUsd: number;
  outstandingUsd: number;
  openOrderCount: number;
  totalOrderCount: number;
  oldestUnpaidDate: string | null;
  lastOrderDate: string | null;
  orders: OnAccountOrder[];
  settlements: AccountSettlement[];
}

export interface SalesOnAccountData {
  accounts: AccountSummary[];
  orders: OnAccountOrder[];
  settlements: AccountSettlement[];
  branches: Array<{ id: string; name: string }>;
  settlementsTableMissing: boolean;
}

const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

function isOnAccountPaymentMethod(raw?: string | null): boolean {
  const lower = String(raw || '').trim().toLowerCase();
  if (!lower) return false;
  if (lower.includes('card') || lower.includes('visa') || lower.includes('master')) return false;
  return lower.includes('account') || ['credit', 'on credit', 'on_credit', 'client credit'].includes(lower);
}

function isCanceled(o: any): boolean {
  if (o?.is_canceled === true) return true;
  return ['cancelled', 'canceled', 'void', 'voided', 'refunded'].includes(String(o?.status || '').toLowerCase());
}

function isStaffMealName(name?: string | null): boolean {
  if (!name) return false;
  const n = String(name).trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
  return n === 'staff' || n.startsWith('staff ') || n.includes('staff meal');
}

function buildAccountKey(type: AccountType, name: string, phone?: string | null): string {
  const cleanName = String(name || 'Unknown').trim().toLowerCase().replace(/\s+/g, ' ');
  if (type === 'staff_meal') return `staff:${cleanName}`;
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 6) return `phone:${digits.slice(-8)}`;
  return `name:${cleanName}`;
}

function isMissingTable(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || (msg.includes('account_settlements') && (msg.includes('does not exist') || msg.includes('not find')));
}

export async function fetchSalesOnAccount(restaurantId: string): Promise<SalesOnAccountData> {
  // Branches (+ commerce links so external IDs resolve to names)
  const [{ data: branchRows }, linksRes] = await Promise.all([
    supabase.from('branches').select('id, name').eq('restaurant_id', restaurantId).order('name'),
    supabase.from('commerce_branch_links').select('flow_branch_id, external_branch_id').eq('restaurant_id', restaurantId),
  ]);
  const branchMap = new Map<string, string>();
  const flowIdByAnyId = new Map<string, string>();
  (branchRows || []).forEach((b: any) => {
    branchMap.set(String(b.id), b.name);
    flowIdByAnyId.set(String(b.id), String(b.id));
  });
  (linksRes.data || []).forEach((l: any) => {
    if (l?.flow_branch_id && l.external_branch_id != null) {
      const n = branchMap.get(String(l.flow_branch_id));
      if (n) branchMap.set(String(l.external_branch_id), n);
      flowIdByAnyId.set(String(l.external_branch_id), String(l.flow_branch_id));
    }
  });

  // Employees (to classify legacy staff meals without item flags)
  const employeeNames = new Set<string>();
  {
    const { data } = await supabase.from('employees').select('*').eq('restaurant_id', restaurantId);
    (data || []).forEach((e: any) => {
      const composed = [e?.first_name, e?.last_name].filter(Boolean).join(' ');
      [e?.full_name, e?.name, composed].forEach((raw) => {
        const n = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (n) employeeNames.add(n);
      });
    });
  }

  // On Account orders (paged)
  const rawOrders: any[] = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const { data, error } = await supabase
      .from('pos_orders')
      .select('id, invoice_number, invoice_series, created_at, branch_id, concept_id, customer_name, customer_phone, payment_method, status, is_canceled, total_amount, cashier_name')
      .eq('restaurant_id', restaurantId)
      .or('payment_method.ilike.%account%,payment_method.ilike.%credit%')
      .order('created_at', { ascending: true })
      .range(offset, offset + 999);
    if (error) throw new Error(error.message);
    rawOrders.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const accOrders = rawOrders.filter(
    (o) => !isCanceled(o) && isOnAccountPaymentMethod(o.payment_method) && (Number(o.total_amount) || 0) > 0
  );

  // Staff-meal product IDs
  const staffProductIds = new Set<string>();
  try {
    const [{ data: cats }, { data: prods }] = await Promise.all([
      supabase.from('categories').select('id, name').eq('restaurant_id', restaurantId),
      supabase.from('products').select('id, name, category_id').eq('restaurant_id', restaurantId),
    ]);
    const staffCats = new Set((cats || []).filter((c: any) => isStaffMealName(c.name)).map((c: any) => String(c.id)));
    (prods || []).forEach((p: any) => {
      if (staffCats.has(String(p.category_id)) || isStaffMealName(p.name)) staffProductIds.add(String(p.id));
    });
  } catch {
    /* optional */
  }

  // Order items
  const itemsByOrder = new Map<string, Array<{ name: string; qty: number; isStaff: boolean }>>();
  const ids = accOrders.map((o) => o.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase.from('pos_order_items').select('*').in('order_id', ids.slice(i, i + 200));
    (data || []).forEach((it: any) => {
      const oid = String(it.order_id);
      const name = String(it.product_name || it.name || 'Item').trim();
      const isStaff = it.is_staff_meal === true || (it.product_id && staffProductIds.has(String(it.product_id))) || isStaffMealName(name);
      if (!itemsByOrder.has(oid)) itemsByOrder.set(oid, []);
      itemsByOrder.get(oid)!.push({ name, qty: Number(it.quantity) || 1, isStaff });
    });
  }

  // Settlements
  let settlementsTableMissing = false;
  const settlements: AccountSettlement[] = [];
  const paidByOrder = new Map<string, number>();
  {
    const { data, error } = await supabase
      .from('account_settlements')
      .select('*, account_settlement_allocations(order_id, order_number, allocated_usd)')
      .eq('restaurant_id', restaurantId)
      .eq('is_voided', false)
      .order('created_at', { ascending: false })
      .limit(5000);
    if (error) {
      if (isMissingTable(error)) settlementsTableMissing = true;
      else console.warn('[salesOnAccount] settlements query warning:', error.message);
    }
    (data || []).forEach((s: any) => {
      const allocs = (s.account_settlement_allocations || []).map((a: any) => ({
        orderId: String(a.order_id),
        orderNumber: a.order_number || '',
        allocatedUsd: Number(a.allocated_usd) || 0,
      }));
      allocs.forEach((a: any) => paidByOrder.set(a.orderId, round2((paidByOrder.get(a.orderId) || 0) + a.allocatedUsd)));
      settlements.push({
        id: s.id,
        settlementDate: s.settlement_date,
        createdAt: s.created_at,
        accountType: s.account_type,
        accountKey: s.account_key,
        customerName: s.customer_name,
        customerPhone: s.customer_phone || '',
        amountUsd: Number(s.amount_usd) || 0,
        paymentMethod: s.payment_method,
        currency: s.currency,
        tenderedAmount: s.tendered_amount != null ? Number(s.tendered_amount) : null,
        branchName: s.branch_name || '',
        shiftLabel: s.shift_label || '',
        referenceNo: s.reference_no || '',
        notes: s.notes || '',
        collectedBy: s.collected_by || '',
        drawerCashIn: Boolean(s.daily_payment_id),
        allocations: allocs,
      });
    });
  }

  // Build orders + accounts
  const accountMap = new Map<string, AccountSummary>();
  const orders: OnAccountOrder[] = accOrders.map((o) => {
    const oid = String(o.id);
    const items = itemsByOrder.get(oid) || [];
    const name = String(o.customer_name || 'Unknown Account').trim();
    const phone = String(o.customer_phone || '').trim();
    const isEmp = !phone && employeeNames.has(name.toLowerCase().replace(/\s+/g, ' '));
    const accountType: AccountType = items.some((i) => i.isStaff) || isEmp ? 'staff_meal' : 'client';
    const accountKey = buildAccountKey(accountType, name, phone);
    const totalUsd = round2(Number(o.total_amount) || 0);
    const paidUsd = round2(Math.min(totalUsd, paidByOrder.get(oid) || 0));
    const remainingUsd = round2(Math.max(0, totalUsd - paidUsd));
    const createdAt = String(o.created_at || '');
    const bId = o.branch_id != null ? String(o.branch_id) : null;
    return {
      id: oid,
      orderNumber: o.invoice_number
        ? `${o.invoice_series && o.invoice_series !== 'MAIN' ? `${o.invoice_series}-` : '#'}${o.invoice_number}`
        : `#${oid.slice(0, 8)}`,
      createdAt,
      dateYmd: createdAt.slice(0, 10),
      branchId: bId ? flowIdByAnyId.get(bId) || bId : null,
      branchName: bId ? branchMap.get(bId) || bId : 'Main',
      conceptId: o.concept_id ? String(o.concept_id) : null,
      customerName: name,
      customerPhone: phone,
      accountType,
      accountKey,
      totalUsd,
      paidUsd,
      remainingUsd,
      status: remainingUsd <= 0.009 ? 'settled' : paidUsd > 0.009 ? 'partial' : 'unpaid',
      cashierName: String(o.cashier_name || ''),
      itemsSummary:
        items.slice(0, 4).map((i) => `${i.qty}× ${i.name}`).join(', ') + (items.length > 4 ? ` +${items.length - 4} more` : ''),
    } as OnAccountOrder;
  });

  orders.forEach((ord) => {
    let acc = accountMap.get(ord.accountKey);
    if (!acc) {
      acc = {
        accountKey: ord.accountKey,
        accountType: ord.accountType,
        customerName: ord.customerName,
        customerPhone: ord.customerPhone,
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
      accountMap.set(ord.accountKey, acc);
    }
    if (!acc.customerPhone && ord.customerPhone) acc.customerPhone = ord.customerPhone;
    acc.orders.push(ord);
    acc.totalBilledUsd = round2(acc.totalBilledUsd + ord.totalUsd);
    acc.totalPaidUsd = round2(acc.totalPaidUsd + ord.paidUsd);
    acc.outstandingUsd = round2(acc.outstandingUsd + ord.remainingUsd);
    acc.totalOrderCount += 1;
    if (ord.remainingUsd > 0.009) {
      acc.openOrderCount += 1;
      if (!acc.oldestUnpaidDate || ord.dateYmd < acc.oldestUnpaidDate) acc.oldestUnpaidDate = ord.dateYmd;
    }
    if (!acc.lastOrderDate || ord.dateYmd > acc.lastOrderDate) acc.lastOrderDate = ord.dateYmd;
  });
  settlements.forEach((s) => accountMap.get(s.accountKey)?.settlements.push(s));

  return {
    accounts: Array.from(accountMap.values()).sort((a, b) => b.outstandingUsd - a.outstandingUsd || a.customerName.localeCompare(b.customerName)),
    orders,
    settlements,
    branches: (branchRows || []).map((b: any) => ({ id: String(b.id), name: b.name })),
    settlementsTableMissing,
  };
}

/** Days since a YYYY-MM-DD date (for aging buckets). */
export function daysSince(ymd: string | null): number {
  if (!ymd) return 0;
  const d = new Date(`${ymd}T00:00:00`);
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
}
