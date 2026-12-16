import { supabase, getGlobalRestaurantId } from '../../api/supabase';
import { businessDay } from './preparingOrders';

export interface CustomerRequest {
  id: string;
  restaurant_id: string;
  concept_id?: string | null;
  branch_id?: string | null;
  customer_id?: string | null;
  customer_name: string;
  customer_phone?: string | null;
  request_text: string;
  due_date: string; // YYYY-MM-DD
  due_time?: string | null; // HH:mm
  status: 'pending' | 'done';
  created_by?: string | null;
  completed_by?: string | null;
  completed_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CreateCustomerRequestInput {
  restaurantId?: string | null;
  conceptId?: string | null;
  branchId?: string | number | null;
  customerId?: string | number | null;
  customerName: string;
  customerPhone?: string | null;
  requestText: string;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string | null; // HH:mm
  createdBy?: string | null;
}

export interface DuePreOrder {
  id: string | number;
  customer_name: string;
  customer_phone?: string | null;
  scheduled_for?: string | null;
  scheduled_date?: string | null;
  scheduled_time?: string | null;
  scheduled_time_display?: string | null;
  scheduled_notes?: string | null;
  total_amount?: number | null;
  status?: string | null;
  order_source?: string | null;
  rawOrder: any;
}

const OPEN_PREORDER_STATUSES = [
  'held',
  'pending',
  'new',
  'confirmed',
  'ready',
  'open',
  'preparing',
];

export function extractScheduledIsoDate(order: any): string {
  const raw = String(order?.scheduled_for || order?.scheduled_date || '').trim();
  if (!raw) return '';
  const direct = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (direct) return direct[1];
  return businessDay(raw);
}

export function extractScheduledTime(order: any): string {
  if (order?.scheduled_time) {
    return String(order.scheduled_time).trim().slice(0, 5);
  }
  const raw = String(order?.scheduled_for || '').trim();
  const match = raw.match(/[T\s](\d{2}:\d{2})/);
  if (match) return match[1];
  if (order?.scheduled_time_display) return String(order.scheduled_time_display).trim();
  return '';
}

export function isRequestDueOrOverdue(req: CustomerRequest, today = businessDay()): boolean {
  if (req.status !== 'pending') return false;
  return Boolean(req.due_date && req.due_date <= today);
}

const NEO_DEFAULT_CONCEPT_ID = '00000000-0000-0000-0000-000000000001';

export async function listCustomerRequests(params: {
  restaurantId?: string | null;
  conceptId?: string | null;
  branchId?: string | number | null;
}): Promise<{ data: CustomerRequest[]; tableMissing?: boolean; error?: string }> {
  const restaurantId = params.restaurantId || getGlobalRestaurantId();
  if (!restaurantId) return { data: [] };

  let query = supabase
    .from('customer_requests')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .order('due_date', { ascending: true })
    .order('due_time', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(300);

  if (params.conceptId && String(params.conceptId).trim()) {
    const cid = String(params.conceptId).trim();
    if (cid === NEO_DEFAULT_CONCEPT_ID) {
      query = query.or(`concept_id.eq.${cid},concept_id.is.null`);
    } else {
      query = query.eq('concept_id', cid);
    }
  }

  const { data, error } = await query;
  if (error) {
    const msg = String(error.message || '');
    const code = String((error as any).code || '');
    if (code === '42P01' || code === 'PGRST205' || msg.includes('customer_requests')) {
      return { data: [], tableMissing: true, error: msg };
    }
    return { data: [], error: msg };
  }

  let rows = (data || []) as CustomerRequest[];
  if (params.branchId != null && String(params.branchId).trim()) {
    const bStr = String(params.branchId).trim();
    rows = rows.filter((r) => !r.branch_id || String(r.branch_id).trim() === bStr);
  }

  return { data: rows };
}

export async function createCustomerRequest(
  input: CreateCustomerRequestInput
): Promise<{ data?: CustomerRequest; error?: string }> {
  const restaurantId = input.restaurantId || getGlobalRestaurantId();
  if (!restaurantId) return { error: 'Restaurant context is missing.' };
  if (!input.customerName.trim()) return { error: 'Please select or enter a client name.' };
  if (!input.requestText.trim()) return { error: 'Please enter the client request.' };
  if (!input.dueDate.trim()) return { error: 'Please choose a deadline date.' };

  const payload = {
    restaurant_id: restaurantId,
    concept_id: input.conceptId && String(input.conceptId).trim() ? String(input.conceptId).trim() : null,
    branch_id: input.branchId != null && String(input.branchId).trim() ? String(input.branchId).trim() : null,
    customer_id: input.customerId != null && String(input.customerId).trim() ? String(input.customerId).trim() : null,
    customer_name: input.customerName.trim(),
    customer_phone: input.customerPhone?.trim() || null,
    request_text: input.requestText.trim(),
    due_date: input.dueDate.trim(),
    due_time: input.dueTime?.trim() || null,
    status: 'pending' as const,
    created_by: input.createdBy?.trim() || 'Cashier',
  };

  const { data, error } = await supabase
    .from('customer_requests')
    .insert([payload])
    .select('*')
    .single();

  if (error) return { error: error.message };
  return { data: data as CustomerRequest };
}

export async function setCustomerRequestStatus(
  id: string,
  status: 'pending' | 'done',
  staffName?: string | null
): Promise<{ data?: CustomerRequest; error?: string }> {
  const now = new Date().toISOString();
  const updatePayload =
    status === 'done'
      ? {
          status: 'done',
          completed_by: staffName?.trim() || 'Cashier',
          completed_at: now,
          updated_at: now,
        }
      : {
          status: 'pending',
          completed_by: null,
          completed_at: null,
          updated_at: now,
        };

  const { data, error } = await supabase
    .from('customer_requests')
    .update(updatePayload)
    .eq('id', id)
    .select('*')
    .single();

  if (error) return { error: error.message };
  return { data: data as CustomerRequest };
}

export async function deleteCustomerRequest(id: string): Promise<{ error?: string }> {
  const { error } = await supabase.from('customer_requests').delete().eq('id', id);
  if (error) return { error: error.message };
  return {};
}

export async function loadDuePreOrders(params: {
  restaurantId?: string | null;
  branchId?: string | number | null;
  externalBranchId?: string | number | null;
  conceptId?: string | null;
  today?: string;
}): Promise<DuePreOrder[]> {
  const restaurantId = params.restaurantId || getGlobalRestaurantId();
  const today = params.today || businessDay();
  const branches = Array.from(
    new Set(
      [params.branchId, params.externalBranchId]
        .filter((v) => v != null && String(v).trim())
        .map(String)
    )
  );
  if (!restaurantId || branches.length === 0) return [];

  let query = supabase
    .from('pos_orders')
    .select('*, pos_order_items(*)')
    .eq('restaurant_id', restaurantId)
    .in('branch_id', branches)
    .eq('is_scheduled', true)
    .in('status', OPEN_PREORDER_STATUSES)
    .order('scheduled_for', { ascending: true })
    .limit(100);

  if (params.conceptId) {
    if (params.conceptId === '00000000-0000-0000-0000-000000000001') {
      query = query.or(`concept_id.eq.${params.conceptId},concept_id.is.null`);
    } else {
      query = query.eq('concept_id', params.conceptId);
    }
  }

  let { data, error } = await query;
  if (
    error &&
    (String(error.message || '').includes('concept_id') ||
      (error as any).code === '42703' ||
      (error as any).code === 'PGRST204')
  ) {
    const fallback = await supabase
      .from('pos_orders')
      .select('*, pos_order_items(*)')
      .eq('restaurant_id', restaurantId)
      .in('branch_id', branches)
      .eq('is_scheduled', true)
      .in('status', OPEN_PREORDER_STATUSES)
      .order('scheduled_for', { ascending: true })
      .limit(100);
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) return [];

  return (data as any[])
    .filter((o) => {
      if (o.is_canceled === true) return false;
      const st = String(o.status || '').toLowerCase();
      if (['cancelled', 'canceled', 'void', 'voided', 'completed', 'settled', 'paid'].includes(st)) {
        return false;
      }
      const schedDay = extractScheduledIsoDate(o);
      return Boolean(schedDay && schedDay <= today);
    })
    .map((o) => ({
      id: o.id,
      customer_name: o.customer_name || 'Pre-Order Client',
      customer_phone: o.customer_phone || null,
      scheduled_for: o.scheduled_for || null,
      scheduled_date: extractScheduledIsoDate(o),
      scheduled_time: extractScheduledTime(o),
      scheduled_time_display: o.scheduled_time_display || null,
      scheduled_notes: o.scheduled_notes || o.scheduled_note || null,
      total_amount: Number(o.total_amount ?? o.total ?? 0),
      status: o.status || null,
      order_source: o.order_source || 'POS',
      rawOrder: o,
    }));
}
