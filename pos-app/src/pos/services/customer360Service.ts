// FLOW Connect + FLOW Loyalty — Customer 360° POS Client Service
// Handles server-signed POS employee session tokens and typed Customer 360° API requests.

export type Customer360Period = '30d' | '90d' | 'all';
export type Customer360Tab =
  | 'favorites'
  | 'recently_ordered'
  | 'order_history'
  | 'addresses'
  | 'personal_info'
  | 'loyalty';

export interface Customer360ProfileData {
  found: boolean;
  ambiguous_identity?: boolean;
  identity_source: 'mobile_customers' | 'whatsapp_contacts' | 'pos_orders' | 'unknown' | 'ambiguous';
  customer_id: string | null;
  full_name: string | null;
  phone_e164: string;
  email: string | null;
  email_masked: boolean;
  date_of_birth: string | null;
  dob_masked: boolean;
  registration_date: string | null;
  neo_app_registered: boolean;
  loyalty_member: boolean;
  loyalty_status: string;
  preferred_channel: string;
  customer_notes: string;
  allergies_preferences: string;
  duplicate_identities_detected?: boolean;
  duplicate_identity_count?: number;
  identity_warning?: string | null;
  caller_authenticated: boolean;
}

export interface Customer360Statistics {
  total_completed_orders: number;
  total_net_spending_usd: number;
  average_order_value_usd: number;
  last_order_date: string | null;
  orders_last_30_days: number;
  orders_last_90_days: number;
  most_frequent_channel: string | null;
}

export interface Customer360Address {
  id: string;
  label: string;
  area: string;
  street: string;
  building: string;
  floor: string;
  apartment: string;
  delivery_instructions: string;
  is_default: boolean;
  display_address: string;
}

export interface Customer360ProductInsight {
  product_id: string;
  product_name: string;
  image_url: string | null;
  times_ordered: number;
  total_quantity: number;
  last_purchase_date: string | null;
  current_price_usd: number;
  is_available: boolean;
  concept_id: string;
}

export interface Customer360LoyaltyReward {
  id: string;
  product_id: number;
  display_name: string;
  description: string | null;
  image_url: string | null;
  points_required: number;
  copay_usd: number;
  app_exclusive: boolean;
  can_afford: boolean;
}

export interface Customer360LoyaltyTx {
  id: string;
  pos_order_id: number | null;
  transaction_type: string;
  points_delta: number;
  monetary_equivalent_usd: number;
  concept_name: string;
  sales_channel: string;
  reason: string | null;
  created_at: string;
}

export interface Customer360Loyalty {
  available: boolean;
  unavailable_reason: string | null;
  concept_id: string;
  concept_name: string;
  concept_loyalty_enabled: boolean;
  is_neo_only_restriction: boolean;
  member: boolean;
  wallet_status: string;
  available_points: number | null;
  reserved_points: number | null;
  ledger_balance_points: number | null;
  deficit_points: number | null;
  monetary_equivalent_usd: number | null;
  redemption_points_per_usd?: number;
  min_monetary_redemption_usd?: number;
  redemption_increment_points?: number;
  monetary_redemption_enabled: boolean;
  product_redemption_enabled: boolean;
  expiration_enabled?: boolean;
  expires_at?: string | null;
  last_qualifying_activity_at?: string | null;
  inactivity_expiration_months?: number;
  caller_id_authorizes_redemption: boolean;
  redemption_authorization_required: boolean;
  rewards?: Customer360LoyaltyReward[];
  recent_transactions?: Customer360LoyaltyTx[];
}

export interface Customer360OrderItem {
  id: string | number;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price_usd: number;
  total_price_usd: number;
  customizations: Array<{ name?: string; price?: number; [key: string]: any }>;
  comment: string | null;
}

export interface Customer360Order {
  id: number | string;
  invoice_reference: string;
  created_at: string;
  concept_id: string;
  concept_name: string;
  order_channel: string;
  order_type: string;
  total_amount_usd: number;
  amount_refunded_usd: number;
  net_amount_usd: number;
  status: string;
  items: Customer360OrderItem[];
  repeatable_in_active_concept: boolean;
}

export interface Customer360SummaryResponse {
  ok: boolean;
  profile: Customer360ProfileData;
  disambiguation_candidates?: Array<{
    customer_id: string;
    display_name: string;
    phone_raw: string;
    created_at: string | null;
  }>;
  call_context: {
    call_event_id: string;
    call_source: 'PHONE' | 'WHATSAPP' | 'WHATSAPP_BUSINESS';
    detected_at: string;
    allowed_concept_ids: string[];
  } | null;
  statistics: Customer360Statistics;
  addresses: Customer360Address[];
  favorites: Customer360ProductInsight[];
  recently_ordered: Customer360ProductInsight[];
  loyalty: Customer360Loyalty;
  concept_context: {
    active_concept_id: string;
    active_concept_name: string;
    concept_scope: 'active' | 'all';
    can_view_cross_concept: boolean;
  };
  permissions: {
    can_create_customer: boolean;
    can_edit_basic_profile: boolean;
    can_edit_sensitive_profile: boolean;
    can_manage_addresses: boolean;
    can_view_cross_concept: boolean;
    can_initiate_redemption_auth: boolean;
  };
  default_tab: Customer360Tab;
}

export interface PosStaffSessionContext {
  employeeId: string;
  restaurantId: string;
  branchId?: string | null;
  terminalId?: string | null;
}

interface CachedStaffToken {
  key: string;
  token: string;
  expiresAtMs: number;
}

const SESSION_STORAGE_KEY = 'flow_pos_c360_staff_jwt';
let cachedStaffToken: CachedStaffToken | null = null;

function buildStaffSessionKey(ctx: Pick<PosStaffSessionContext, 'employeeId' | 'restaurantId'>): string {
  return `${ctx.restaurantId}:${ctx.employeeId}`;
}

export class PosStaffAuthRequiredError extends Error {
  code = 'POS_STAFF_PIN_REQUIRED';
  constructor(message = 'Please verify your employee PIN to access Customer 360°.') {
    super(message);
    this.name = 'PosStaffAuthRequiredError';
  }
}

export function clearPosStaffSessionCache() {
  cachedStaffToken = null;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {}
}

function loadStoredStaffToken(ctx: Pick<PosStaffSessionContext, 'employeeId' | 'restaurantId'>): string | null {
  const key = buildStaffSessionKey(ctx);
  if (cachedStaffToken && cachedStaffToken.key === key && cachedStaffToken.expiresAtMs - Date.now() > 60_000) {
    return cachedStaffToken.token;
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CachedStaffToken;
        if (parsed?.key === key && parsed?.token && parsed.expiresAtMs - Date.now() > 60_000) {
          cachedStaffToken = parsed;
          return parsed.token;
        }
      }
    }
  } catch {}
  return null;
}

export function hasActivePosStaffSession(ctx: PosStaffSessionContext | null): boolean {
  if (!ctx?.employeeId || !ctx?.restaurantId) return false;
  return Boolean(loadStoredStaffToken(ctx));
}

/**
 * Establishes a genuine server-verified POS employee JWT using the employee's PIN
 * (or an existing Supabase Auth Bearer token). Never stores the raw PIN.
 */
export async function establishPosStaffSession(
  ctx: PosStaffSessionContext & { pin?: string; supabaseAccessToken?: string }
): Promise<string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (ctx.supabaseAccessToken) {
    headers.Authorization = `Bearer ${ctx.supabaseAccessToken}`;
  }

  const resp = await fetch('/api/flow-connect/pos/auth/session', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      employee_id: ctx.employeeId,
      restaurant_id: ctx.restaurantId,
      branch_id: ctx.branchId || undefined,
      terminal_id: ctx.terminalId || undefined,
      pin: ctx.pin || undefined,
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok || !data?.token) {
    throw new Error(data?.error || 'Employee PIN verification failed');
  }

  const record: CachedStaffToken = {
    key: buildStaffSessionKey(ctx),
    token: data.token,
    expiresAtMs: data.expires_at ? new Date(data.expires_at).getTime() : Date.now() + 60 * 60 * 1000,
  };
  cachedStaffToken = record;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(record));
    }
  } catch {}
  return record.token;
}

async function ensurePosStaffToken(ctx: PosStaffSessionContext): Promise<string> {
  const existing = loadStoredStaffToken(ctx);
  if (existing) return existing;
  throw new PosStaffAuthRequiredError();
}

async function authedFetchJson<T>(
  ctx: PosStaffSessionContext,
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const token = await ensurePosStaffToken(ctx);
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
    Authorization: `Bearer ${token}`,
  };
  if (init.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const resp = await fetch(url, { ...init, headers });
  const data = await resp.json().catch(() => ({}));
  if (resp.status === 401) {
    clearPosStaffSessionCache();
  }
  if (!resp.ok || data?.ok === false) {
    throw new Error(data?.error || `Request failed (${resp.status})`);
  }
  return data as T;
}

export async function fetchCustomer360Summary(
  ctx: PosStaffSessionContext,
  params: {
    phone?: string | null;
    customerId?: string | null;
    callEventId?: string | null;
    conceptId: string;
    period?: Customer360Period;
    conceptScope?: 'active' | 'all';
  }
): Promise<Customer360SummaryResponse> {
  const qs = new URLSearchParams();
  if (params.phone) qs.set('phone', params.phone);
  if (params.customerId) qs.set('customer_id', params.customerId);
  if (params.callEventId) qs.set('call_event_id', params.callEventId);
  if (params.conceptId) qs.set('concept_id', params.conceptId);
  if (params.period) qs.set('period', params.period);
  if (params.conceptScope) qs.set('concept_scope', params.conceptScope);
  return authedFetchJson<Customer360SummaryResponse>(
    ctx,
    `/api/flow-connect/pos/customer-360?${qs.toString()}`
  );
}

export async function fetchCustomer360Orders(
  ctx: PosStaffSessionContext,
  params: {
    customerId?: string | null;
    phone?: string | null;
    conceptId: string;
    conceptScope?: 'active' | 'all';
    page?: number;
    pageSize?: number;
  }
): Promise<{
  ok: boolean;
  orders: Customer360Order[];
  pagination: {
    page: number;
    page_size: number;
    total_count: number;
    total_pages: number;
    has_more: boolean;
  };
}> {
  const qs = new URLSearchParams();
  if (params.customerId) qs.set('customer_id', params.customerId);
  if (params.phone) qs.set('phone', params.phone);
  qs.set('concept_id', params.conceptId);
  if (params.conceptScope) qs.set('concept_scope', params.conceptScope);
  qs.set('page', String(params.page || 1));
  qs.set('page_size', String(params.pageSize || 10));
  return authedFetchJson(ctx, `/api/flow-connect/pos/customer-360/orders?${qs.toString()}`);
}

export async function fetchCustomer360LoyaltyDetails(
  ctx: PosStaffSessionContext,
  params: { customerId: string | null; conceptId: string }
): Promise<{ ok: boolean; loyalty: Customer360Loyalty }> {
  const qs = new URLSearchParams();
  if (params.customerId) qs.set('customer_id', params.customerId);
  qs.set('concept_id', params.conceptId);
  return authedFetchJson(ctx, `/api/flow-connect/pos/customer-360/loyalty?${qs.toString()}`);
}

export async function updateCustomer360Profile(
  ctx: PosStaffSessionContext,
  customerId: string,
  patch: {
    full_name?: string;
    email?: string;
    date_of_birth?: string;
    preferred_channel?: string;
    customer_notes?: string;
    allergies_preferences?: string;
  }
) {
  return authedFetchJson<{ ok: boolean; profile: Partial<Customer360ProfileData> }>(
    ctx,
    `/api/flow-connect/pos/customer-360/${encodeURIComponent(customerId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
}

export async function saveCustomer360Address(
  ctx: PosStaffSessionContext,
  customerId: string,
  address: {
    id?: string | null;
    label: string;
    area: string;
    street: string;
    building: string;
    floor: string;
    apartment: string;
    delivery_instructions: string;
    is_default: boolean;
  }
) {
  const isEdit = Boolean(address.id);
  const url = isEdit
    ? `/api/flow-connect/pos/customer-360/${encodeURIComponent(customerId)}/addresses/${encodeURIComponent(address.id!)}`
    : `/api/flow-connect/pos/customer-360/${encodeURIComponent(customerId)}/addresses`;

  return authedFetchJson<{
    ok: boolean;
    duplicate_prevented?: boolean;
    address: Customer360Address;
  }>(ctx, url, {
    method: isEdit ? 'PATCH' : 'POST',
    body: JSON.stringify(address),
  });
}

export async function createCustomer360Profile(
  ctx: PosStaffSessionContext,
  payload: {
    conceptId: string;
    phone: string;
    name: string;
    deliveryAddress?: string;
  }
) {
  return authedFetchJson<{
    ok: boolean;
    created: boolean;
    duplicate_prevented: boolean;
    customer: {
      customer_id: string;
      name: string;
      phone: string;
      delivery_address?: string | null;
      address_id?: string | null;
    };
  }>(ctx, '/api/flow-connect/pos/customer-360', {
    method: 'POST',
    body: JSON.stringify({
      concept_id: payload.conceptId,
      phone: payload.phone,
      name: payload.name,
      delivery_address: payload.deliveryAddress || undefined,
    }),
  });
}

export async function requestCustomerLoyaltyRedemptionAuth(
  ctx: PosStaffSessionContext,
  customerId: string,
  payload: {
    concept_id: string;
    redemption_type: 'MONETARY' | 'PRODUCT';
    reward_id?: string;
    points?: number;
  }
) {
  return authedFetchJson<{
    ok: boolean;
    status: string;
    caller_id_authorized: boolean;
    message: string;
  }>(
    ctx,
    `/api/flow-connect/pos/customer-360/${encodeURIComponent(customerId)}/loyalty/request-auth`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}
