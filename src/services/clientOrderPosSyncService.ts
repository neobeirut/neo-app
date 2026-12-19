import { supabase, getRestaurantId } from '../api/supabase';

const DEFAULT_CONCEPT_ID = '00000000-0000-0000-0000-000000000001';
const CATERING_CATEGORY_NAME = 'Catering';

function resolveActiveRestaurantId(explicitId?: string | null): string {
  if (explicitId && String(explicitId).trim()) return String(explicitId).trim();
  try {
    const rawUser = localStorage.getItem('user') || localStorage.getItem('neo_user');
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      const fromStorage = getRestaurantId(parsed);
      if (fromStorage) return fromStorage;
    }
  } catch {
    // ignore storage parse errors
  }
  return getRestaurantId();
}

export interface ClientOrderPosSyncInput {
  order: {
    id: string;
    order_date?: string | null;
    event_date?: string | null;
    event_time?: string | null;
    event_name?: string | null;
    event_location?: string | null;
    num_guests?: number | string | null;
    special_requirements?: string | null;
    branch?: string | null;
    salesperson?: string | null;
    category?: string | null;
    status?: string | null;
    notes?: string | null;
    subtotal?: number | null;
    discount?: number | null;
    vat?: number | null;
    grand_total?: number | null;
    pos_order_id?: string | number | null;
  };
  client: {
    id?: string | null;
    name?: string | null;
    company_name?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    location?: string | null;
  };
  items: Array<{
    item_name: string;
    qty: number;
    unit?: string | null;
    unit_price: number;
    total_price?: number;
    customizations_json?: any[];
  }>;
  currentUserName?: string;
  restaurantId?: string | null;
}

export interface ClientOrderPosSyncResult {
  success: boolean;
  action?: 'created' | 'updated';
  posOrderId?: string | number;
  createdProducts?: string[];
  alreadyPaid?: boolean;
  error?: string;
}

export interface LinkedPosOrderSummary {
  id: string | number;
  status: string;
  scheduled_for?: string | null;
  scheduled_time_display?: string | null;
  total_amount?: number | null;
  branch_id?: string | null;
  isPaid: boolean;
}

function normalizeScheduledForTimestamp(dateStr?: string | null, timeStr?: string | null): string | null {
  const cleanDate = String(dateStr || '').trim();
  if (!cleanDate) return null;
  const dateMatch = cleanDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!dateMatch) return null;

  const [, yStr, mStr, dStr] = dateMatch;
  let hh = 12;
  let mm = 0;
  let ss = 0;

  const cleanTime = String(timeStr || '').trim();
  const timeMatch = cleanTime.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (timeMatch) {
    hh = Math.min(23, Math.max(0, Number(timeMatch[1]) || 0));
    mm = Math.min(59, Math.max(0, Number(timeMatch[2]) || 0));
    ss = Math.min(59, Math.max(0, Number(timeMatch[3]) || 0));
  }

  const localDt = new Date(Number(yStr), Number(mStr) - 1, Number(dStr), hh, mm, ss, 0);
  if (isNaN(localDt.getTime())) return null;

  const tzOffsetMins = -localDt.getTimezoneOffset();
  const sign = tzOffsetMins >= 0 ? '+' : '-';
  const absMins = Math.abs(tzOffsetMins);
  const offH = String(Math.floor(absMins / 60)).padStart(2, '0');
  const offM = String(absMins % 60).padStart(2, '0');

  return `${yStr}-${mStr}-${dStr}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}${sign}${offH}:${offM}`;
}

function buildCrmRefTag(clientOrderId: string): string {
  return `[CRM:${clientOrderId}]`;
}

function buildScheduledNotes(order: ClientOrderPosSyncInput['order']): string {
  const parts: string[] = [buildCrmRefTag(order.id)];
  if (order.category) parts.push(`Category: ${order.category}`);
  if (order.event_name) parts.push(`Event: ${order.event_name}`);
  if (order.event_location) parts.push(`Location: ${order.event_location}`);
  if (order.num_guests) parts.push(`Guests: ${order.num_guests}`);
  if (order.special_requirements) parts.push(`Requirements: ${order.special_requirements}`);
  if (order.notes) parts.push(`Notes: ${order.notes}`);
  return parts.join(' | ');
}

function generateLineItemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `line-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function resolveBranchId(restaurantId: string, branchNameOrId?: string | null): Promise<string> {
  const { data: branches } = await supabase
    .from('branches')
    .select('id, name')
    .eq('restaurant_id', restaurantId);

  const list = branches || [];
  const target = String(branchNameOrId || '').trim().toLowerCase();

  if (target) {
    const exact = list.find(
      (b: any) =>
        String(b.id || '').toLowerCase() === target ||
        String(b.name || '').trim().toLowerCase() === target
    );
    if (exact?.id) return String(exact.id);

    const partial = list.find((b: any) => String(b.name || '').trim().toLowerCase().includes(target));
    if (partial?.id) return String(partial.id);
  }

  if (list.length > 0 && list[0]?.id) {
    return String(list[0].id);
  }

  return String(branchNameOrId || 'Downtown');
}

async function ensureCateringCategoryId(restaurantId: string): Promise<string | number | null> {
  const { data: cats } = await supabase
    .from('categories')
    .select('id, name, display_order')
    .eq('restaurant_id', restaurantId)
    .order('display_order', { ascending: false });

  const list = cats || [];
  const existing = list.find(
    (c: any) => String(c.name || '').trim().toLowerCase() === CATERING_CATEGORY_NAME.toLowerCase()
  );
  if (existing?.id != null) return existing.id;

  const maxOrder = list[0]?.display_order ?? 0;
  const { data: created, error } = await supabase
    .from('categories')
    .insert({
      name: CATERING_CATEGORY_NAME,
      section: 'Bistro',
      restaurant_id: restaurantId,
      display_order: Number(maxOrder) + 1,
      is_active: true,
      created_at: new Date().toISOString()
    })
    .select('id')
    .single();

  if (error) {
    console.warn('[ClientOrderPosSync] Could not create Catering category:', error.message);
    return null;
  }
  return created?.id ?? null;
}

async function ensurePosProductsForItems(
  restaurantId: string,
  items: ClientOrderPosSyncInput['items']
): Promise<{
  resolvedItems: Array<{
    product_id: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    customizations_json: any[];
    comment: string | null;
  }>;
  createdProducts: string[];
}> {
  const { data: existingProducts, error: prodErr } = await supabase
    .from('products')
    .select('id, name, price, is_active')
    .eq('restaurant_id', restaurantId);

  if (prodErr) {
    throw new Error(`Failed to load POS products: ${prodErr.message}`);
  }

  const productByName = new Map<string, any>();
  (existingProducts || []).forEach((p: any) => {
    const key = String(p.name || '').trim().toLowerCase();
    if (key && !productByName.has(key)) {
      productByName.set(key, p);
    }
  });

  let cateringCategoryId: string | number | null | undefined = undefined;
  const createdProducts: string[] = [];
  const resolvedItems: Array<{
    product_id: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    customizations_json: any[];
    comment: string | null;
  }> = [];

  for (const item of items) {
    const rawName = String(item.item_name || '').trim();
    if (!rawName) continue;

    const key = rawName.toLowerCase();
    const qty = Number(item.qty) > 0 ? Number(item.qty) : 1;
    const unitPrice = Number(item.unit_price) || 0;
    const totalPrice = item.total_price !== undefined ? Number(item.total_price) || 0 : qty * unitPrice;

    let matched = productByName.get(key);

    if (!matched) {
      if (cateringCategoryId === undefined) {
        cateringCategoryId = await ensureCateringCategoryId(restaurantId);
      }

      const insertPayload: any = {
        restaurant_id: restaurantId,
        name: rawName,
        price: unitPrice,
        unit_price_usd: unitPrice,
        is_active: true,
        show_in_mobile: false,
        inventory_applies: false,
        concept_id: DEFAULT_CONCEPT_ID,
        created_at: new Date().toISOString()
      };
      if (cateringCategoryId != null) {
        insertPayload.category_id = cateringCategoryId;
      }

      let { data: created, error: createErr } = await supabase
        .from('products')
        .insert(insertPayload)
        .select('id, name')
        .single();

      // Retry without optional columns if schema doesn't have them
      if (createErr) {
        const msg = String(createErr.message || '').toLowerCase();
        if (
          msg.includes('concept_id') ||
          msg.includes('unit_price_usd') ||
          msg.includes('show_in_mobile') ||
          msg.includes('inventory_applies') ||
          (createErr as any).code === 'PGRST204'
        ) {
          const minimalPayload: any = {
            restaurant_id: restaurantId,
            name: rawName,
            price: unitPrice,
            is_active: true
          };
          if (cateringCategoryId != null) {
            minimalPayload.category_id = cateringCategoryId;
          }
          const retry = await supabase
            .from('products')
            .insert(minimalPayload)
            .select('id, name')
            .single();
          created = retry.data;
          createErr = retry.error;
        }
      }

      if (createErr || !created?.id) {
        throw new Error(`Failed to create POS product "${rawName}": ${createErr?.message || 'Unknown error'}`);
      }

      // Best-effort concept configuration so POS catalog immediately recognizes the new product
      try {
        await supabase.from('product_concept_configurations').upsert(
          {
            restaurant_id: restaurantId,
            product_id: created.id,
            concept_id: DEFAULT_CONCEPT_ID,
            display_name: created.name,
            selling_price: unitPrice,
            is_active: true,
            is_available: true,
            is_visible: true,
            updated_at: new Date().toISOString()
          },
          { onConflict: 'restaurant_id,product_id,concept_id' }
        );
      } catch (e) {
        console.warn('[ClientOrderPosSync] Non-fatal concept config upsert error:', e);
      }

      matched = created;
      productByName.set(key, created);
      createdProducts.push(rawName);
    }

    resolvedItems.push({
      product_id: String(matched.id),
      product_name: matched.name || rawName,
      quantity: qty,
      unit_price: unitPrice,
      total_price: totalPrice,
      customizations_json: Array.isArray(item.customizations_json) ? item.customizations_json : [],
      comment: item.unit ? `Unit: ${item.unit}` : null
    });
  }

  return { resolvedItems, createdProducts };
}

export async function findLinkedPosOrder(
  clientOrderId: string,
  knownPosOrderId?: string | number | null,
  explicitRestaurantId?: string | null
): Promise<LinkedPosOrderSummary | null> {
  const restaurantId = resolveActiveRestaurantId(explicitRestaurantId);
  if (!restaurantId || !clientOrderId) return null;

  let row: any = null;

  if (knownPosOrderId) {
    const { data } = await supabase
      .from('pos_orders')
      .select('id, status, scheduled_for, scheduled_time_display, total_amount, branch_id')
      .eq('restaurant_id', restaurantId)
      .eq('id', knownPosOrderId)
      .maybeSingle();
    if (data) row = data;
  }

  if (!row) {
    const refTag = buildCrmRefTag(clientOrderId);
    const { data } = await supabase
      .from('pos_orders')
      .select('id, status, scheduled_for, scheduled_time_display, total_amount, branch_id')
      .eq('restaurant_id', restaurantId)
      .ilike('special_instructions', `%${refTag}%`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data) row = data;
  }

  if (!row) return null;

  const statusLower = String(row.status || '').toLowerCase();
  const isPaid = ['completed', 'paid', 'settled'].includes(statusLower);

  return {
    id: row.id,
    status: row.status,
    scheduled_for: row.scheduled_for,
    scheduled_time_display: row.scheduled_time_display,
    total_amount: row.total_amount,
    branch_id: row.branch_id,
    isPaid
  };
}

export async function syncClientOrderToPos(
  input: ClientOrderPosSyncInput
): Promise<ClientOrderPosSyncResult> {
  try {
    const restaurantId = resolveActiveRestaurantId(input.restaurantId);
    if (!restaurantId) {
      return { success: false, error: 'Active restaurant context is missing.' };
    }

    const { order, client, items, currentUserName } = input;
    if (!order?.id) {
      return { success: false, error: 'Client order must have an ID before syncing to POS.' };
    }

    const validItems = (items || []).filter((it) => String(it.item_name || '').trim().length > 0);
    if (validItems.length === 0) {
      return { success: false, error: 'Add at least one line item before sending to POS.' };
    }

    // 1. Check for existing linked POS order (deduplication + paid protection)
    const existing = await findLinkedPosOrder(order.id, order.pos_order_id, restaurantId);
    if (existing && existing.isPaid) {
      return {
        success: false,
        alreadyPaid: true,
        posOrderId: existing.id,
        error: `Linked POS Order #${existing.id} is already ${existing.status} and cannot be overwritten.`
      };
    }

    const isExistingCancelled =
      existing &&
      ['cancelled', 'canceled', 'void', 'voided'].includes(String(existing.status || '').toLowerCase());

    // 2. Ensure all line items exist as real POS products (creating missing ones under Catering)
    const { resolvedItems, createdProducts } = await ensurePosProductsForItems(restaurantId, validItems);

    // 3. Resolve branch UUID and schedule timestamp
    const branchIdStr = await resolveBranchId(restaurantId, order.branch);
    const scheduleDate = order.event_date || order.order_date || new Date().toISOString().split('T')[0];
    const scheduleTime = order.event_time || '12:00';
    const scheduledFor = normalizeScheduledForTimestamp(scheduleDate, scheduleTime);
    const scheduledTimeDisplay = `${scheduleDate}${order.event_time ? ` ${order.event_time}` : ''}`;
    const scheduledNotes = buildScheduledNotes(order);

    const subtotal =
      Number(order.subtotal) ||
      resolvedItems.reduce((sum, it) => sum + (Number(it.total_price) || 0), 0);
    const discountAmount = Number(order.discount) || 0;
    const totalAmount = Number(order.grand_total) || Math.max(0, subtotal - discountAmount + (Number(order.vat) || 0));
    const itemsCount = resolvedItems.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);

    const isCateringOrCorp = ['Catering', 'Corporate'].includes(String(order.category || ''));
    const deliveryAddr = order.event_location || client.address || client.location || null;

    const posOrderFields: any = {
      restaurant_id: restaurantId,
      branch_id: branchIdStr,
      concept_id: DEFAULT_CONCEPT_ID,
      order_type: deliveryAddr ? 'delivery' : 'pickup',
      order_source: isCateringOrCorp ? 'Catering' : 'CRM',
      payment_method: 'Cash USD',
      customer_name: client.name || client.company_name || 'Client Order',
      customer_phone: client.phone || null,
      delivery_address: deliveryAddr,
      special_instructions: scheduledNotes,
      scheduled_notes: scheduledNotes,
      is_scheduled: true,
      scheduled_for: scheduledFor,
      scheduled_time_display: scheduledTimeDisplay,
      subtotal_amount: subtotal,
      discount_amount: discountAmount,
      total_amount: totalAmount,
      guest_count: Number(order.num_guests) || 1,
      waiter_name: order.salesperson || currentUserName || 'CRM',
      cashier_name: order.salesperson || currentUserName || 'CRM',
      terminal_id: 'CRM-ADMIN',
      items_count: itemsCount
    };

    if (client.company_name) {
      posOrderFields.billing_type = 'company';
      posOrderFields.company_name = client.company_name;
      posOrderFields.company_address = client.address || order.event_location || null;
    }

    let posOrderId: string | number;
    let action: 'created' | 'updated';

    if (existing && !isExistingCancelled) {
      // Update existing unpaid POS scheduled order in place
      action = 'updated';
      posOrderId = existing.id;

      const updatePayload = { ...posOrderFields };
      delete updatePayload.restaurant_id;

      let { error: updErr } = await supabase
        .from('pos_orders')
        .update(updatePayload)
        .eq('id', posOrderId)
        .eq('restaurant_id', restaurantId);

      if (updErr) {
        const msg = String(updErr.message || '').toLowerCase();
        if (
          msg.includes('billing_type') ||
          msg.includes('company_name') ||
          msg.includes('company_address') ||
          msg.includes('concept_id') ||
          (updErr as any).code === 'PGRST204'
        ) {
          const safeUpdate = { ...updatePayload };
          delete safeUpdate.billing_type;
          delete safeUpdate.company_name;
          delete safeUpdate.company_address;
          delete safeUpdate.concept_id;
          const retry = await supabase
            .from('pos_orders')
            .update(safeUpdate)
            .eq('id', posOrderId)
            .eq('restaurant_id', restaurantId);
          updErr = retry.error;
        }
      }

      if (updErr) {
        return { success: false, error: `Failed to update POS scheduled order #${posOrderId}: ${updErr.message}` };
      }

      // Replace POS order line items cleanly
      await supabase.from('pos_order_items').delete().eq('order_id', posOrderId);
    } else {
      // Create new POS scheduled order in 'held' (Pre-ordered) status
      action = 'created';
      const insertPayload: any = {
        ...posOrderFields,
        status: 'held',
        tendered_amount: 0,
        tendered_currency: 'USD',
        change_amount: 0,
        change_currency: 'USD',
        exchange_rate: 90000,
        delivery_fee: 0,
        version: 1,
        inventory_status: 'PENDING',
        created_at: new Date().toISOString(),
        completed_at: null
      };

      let { data: insertedOrder, error: insErr } = await supabase
        .from('pos_orders')
        .insert([insertPayload])
        .select('id')
        .single();

      if (insErr) {
        const msg = String(insErr.message || '').toLowerCase();
        if (
          msg.includes('billing_type') ||
          msg.includes('company_name') ||
          msg.includes('company_address') ||
          msg.includes('concept_id') ||
          (insErr as any).code === 'PGRST204'
        ) {
          const safeInsert = { ...insertPayload };
          delete safeInsert.billing_type;
          delete safeInsert.company_name;
          delete safeInsert.company_address;
          delete safeInsert.concept_id;
          const retry = await supabase
            .from('pos_orders')
            .insert([safeInsert])
            .select('id')
            .single();
          insertedOrder = retry.data;
          insErr = retry.error;
        }
      }

      if (insErr || !insertedOrder?.id) {
        return { success: false, error: `Failed to create POS scheduled order: ${insErr?.message || 'Unknown error'}` };
      }

      posOrderId = insertedOrder.id;
    }

    // 4. Insert POS order items linked to real POS product_ids
    const posItemsPayload = resolvedItems.map((it) => ({
      order_id: posOrderId,
      concept_id: DEFAULT_CONCEPT_ID,
      line_item_id: generateLineItemId(),
      product_id: it.product_id,
      product_name: it.product_name,
      quantity: it.quantity,
      unit_price: it.unit_price,
      total_price: it.total_price,
      customizations: '',
      customizations_json: it.customizations_json,
      comment: it.comment,
      created_at: new Date().toISOString()
    }));

    let { error: itemsErr } = await supabase.from('pos_order_items').insert(posItemsPayload);
    if (itemsErr && (String(itemsErr.message || '').includes('concept_id') || (itemsErr as any).code === 'PGRST204')) {
      const legacyItems = posItemsPayload.map(({ concept_id, ...rest }) => rest);
      const retry = await supabase.from('pos_order_items').insert(legacyItems);
      itemsErr = retry.error;
    }

    if (itemsErr) {
      return {
        success: false,
        posOrderId,
        error: `POS order #${posOrderId} saved, but items failed: ${itemsErr.message}`
      };
    }

    // 5. Best-effort save pos_order_id back on client_orders (silently skips if column not yet migrated)
    try {
      await supabase
        .from('client_orders')
        .update({ pos_order_id: String(posOrderId) })
        .eq('id', order.id);
    } catch {
      // Non-fatal: [CRM:<id>] tag in pos_orders.special_instructions still links the two reliably
    }

    return {
      success: true,
      action,
      posOrderId,
      createdProducts
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Unexpected error while syncing to POS.'
    };
  }
}
