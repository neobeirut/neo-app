// FLOW POS — Table & Item Transfer Service
import { supabase } from '../../api/supabase';
import { COMMERCE_API_BASE, HAS_COMMERCE_API } from '../config';
import { logSensitivePosAction } from './posPermissionService';
import { createDirectOrder, updateDirectOrderStatus } from './posOrderService';

export interface TransferEntireTableParams {
  fromTableCode: string;
  toTableCode: string;
  fromOrderId?: string | number | null;
  fromSessionId?: string | null;
  branchId: string;
  restaurantId: string;
  staffUser: {
    id: string;
    name: string;
    role: string;
  };
  authorizer?: {
    id: string;
    name: string;
    role: string;
  };
}

export interface TransferItemSelection {
  line_item_id: string;
  order_item_id?: string | number;
  product_id: string | number;
  name: string;
  unit_price: number;
  transferQty: number;
  remainingQty: number;
  selectedCustomizations?: any[];
  note?: string;
  isOrdered?: boolean;
  item_added_by?: string;
  item_added_by_id?: string;
}

export interface TransferSelectedItemsParams {
  fromTableCode: string;
  toTableCode: string;
  fromOrderId?: string | number | null;
  fromSessionId?: string | null;
  conceptId?: string | null;
  branchId: string;
  restaurantId: string;
  selectedItems: TransferItemSelection[];
  allTicketItems: any[];
  staffUser: {
    id: string;
    name: string;
    role: string;
  };
  authorizer?: {
    id: string;
    name: string;
    role: string;
  };
}

/**
 * Finds or auto-creates a table in pos_tables by code.
 */
export async function resolveOrCreatePosTable(
  branchId: string,
  tableCodeInput: string
): Promise<{ id: string; table_code: string; display_name: string }> {
  const clean = tableCodeInput.trim().toUpperCase();
  const destCode = clean.startsWith('T') ? clean : `T${clean}`;
  const simpleDest = clean.replace(/^T/, '');

  // 1. Check existing in pos_tables
  const { data: existing } = await supabase
    .from('pos_tables')
    .select('id, table_code, display_name')
    .eq('branch_id', branchId)
    .or(`table_code.eq.${destCode},table_code.eq.${simpleDest}`);

  if (existing && existing.length > 0) {
    return existing[0];
  }

  // 2. Create if not found
  const { data: created, error } = await supabase
    .from('pos_tables')
    .insert([{
      branch_id: branchId,
      table_code: destCode,
      display_name: `Table ${simpleDest}`,
      capacity: 4,
      shape: 'square',
      active: true
    }])
    .select('id, table_code, display_name')
    .single();

  if (error || !created) {
    throw new Error(`Failed to resolve destination table ${destCode}: ${error?.message || 'DB error'}`);
  }

  return created;
}

/**
 * Transfers the ENTIRE table (session and orders) to another table.
 */
export async function executeTransferEntireTable(params: TransferEntireTableParams): Promise<{
  success: boolean;
  targetTableCode: string;
  targetTableId: string;
  error?: string;
}> {
  try {
    const fromClean = params.fromTableCode.trim().toUpperCase();
    const toClean = params.toTableCode.trim().toUpperCase();

    if (fromClean === toClean || fromClean.replace(/^T/, '') === toClean.replace(/^T/, '')) {
      throw new Error('Destination table cannot be the same as current table.');
    }

    const targetTable = await resolveOrCreatePosTable(params.branchId, params.toTableCode);
    const finalTargetCode = targetTable.table_code;
    const finalTargetId = targetTable.id;

    const fromVariants = [
      fromClean,
      `T${fromClean.replace(/^T/, '')}`,
      fromClean.replace(/^T/, ''),
      `Table ${fromClean}`,
      `Table ${fromClean.replace(/^T/, '')}`
    ];

    const cleanDest = finalTargetCode.replace(/^T/i, '');
    const toVariants = [
      finalTargetCode,
      `T${cleanDest}`,
      cleanDest,
      `Table ${finalTargetCode}`,
      `Table ${cleanDest}`
    ];

    // 0. Guard: prevent moving an entire table onto a table that is already occupied
    const { data: conflictingDestOrders } = await supabase
      .from('pos_orders')
      .select('id, table_label, status')
      .eq('branch_id', params.branchId)
      .in('status', ['held', 'preparing', 'new', 'confirmed', 'ready', 'open', 'occupied', 'bill_requested'])
      .in('table_label', toVariants);

    const otherDestOrder = (conflictingDestOrders || []).find(
      (o: any) => !params.fromOrderId || String(o.id) !== String(params.fromOrderId)
    );
    if (otherDestOrder) {
      throw new Error(
        `Table ${finalTargetCode} is already occupied (Order #${otherDestOrder.id}). Use "Selected Items" mode to move items into an occupied table.`
      );
    }

    const { data: destSessionLinks } = await supabase
      .from('pos_table_session_tables')
      .select('session_id, session:pos_table_sessions(id, status, commerce_order_id)')
      .eq('table_id', finalTargetId);

    const conflictingSessionLink = (destSessionLinks || []).find((link: any) => {
      const s = link.session;
      if (!s) return false;
      const st = String(s.status || '').toLowerCase();
      if (['closed', 'cancelled', 'canceled', 'completed'].includes(st)) return false;
      if (params.fromSessionId && String(s.id) === String(params.fromSessionId)) return false;
      if (params.fromOrderId && s.commerce_order_id && String(s.commerce_order_id) === String(params.fromOrderId)) return false;
      return Boolean(s.commerce_order_id);
    });
    if (conflictingSessionLink) {
      throw new Error(
        `Table ${finalTargetCode} already has an active table session. Use "Selected Items" mode to move items into an occupied table.`
      );
    }

    // 1. Update ONLY the target order in pos_orders (never blanket-overwrite other orders on the same label)
    if (params.fromOrderId) {
      const { error: ordUpdateErr } = await supabase
        .from('pos_orders')
        .update({ 
          table_label: finalTargetCode,
          customer_name: `Table ${cleanDest}`
        })
        .eq('id', params.fromOrderId);

      if (ordUpdateErr) {
        throw new Error(`Failed to update order table label: ${ordUpdateErr.message}`);
      }

      if (HAS_COMMERCE_API && COMMERCE_API_BASE) {
        fetch(`${COMMERCE_API_BASE}/api/pos/orders/${params.fromOrderId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            table_label: finalTargetCode,
            customerName: `Table ${cleanDest}`,
            status: 'held'
          })
        }).catch(() => {});
      }
    } else {
      // Fallback only when fromOrderId was not provided, strictly scoped to this branch
      const { error: fallbackOrdErr } = await supabase
        .from('pos_orders')
        .update({ 
          table_label: finalTargetCode,
          customer_name: `Table ${cleanDest}`
        })
        .eq('branch_id', params.branchId)
        .in('status', ['held', 'preparing', 'new', 'confirmed', 'ready', 'open', 'occupied', 'bill_requested'])
        .in('table_label', fromVariants);

      if (fallbackOrdErr) {
        throw new Error(`Failed to update table orders: ${fallbackOrdErr.message}`);
      }
    }

    // 2. Update pos_table_session_tables linkages (insert new link BEFORE deleting old links so failure never orphans the session)
    let resolvedSessionId = params.fromSessionId || null;
    if (!resolvedSessionId && params.fromOrderId) {
      const { data: existingSession } = await supabase
        .from('pos_table_sessions')
        .select('id')
        .eq('commerce_order_id', params.fromOrderId)
        .in('status', ['opening', 'open', 'occupied', 'bill_requested'])
        .maybeSingle();
      if (existingSession?.id) {
        resolvedSessionId = existingSession.id;
      }
    }

    if (resolvedSessionId) {
      const { data: sessionTables } = await supabase
        .from('pos_table_session_tables')
        .select('table_id')
        .eq('session_id', resolvedSessionId);

      const oldTableIds = (sessionTables || [])
        .map((st: any) => st.table_id)
        .filter((tid: string) => tid !== finalTargetId);

      const alreadyLinked = (sessionTables || []).some((st: any) => st.table_id === finalTargetId);
      if (!alreadyLinked) {
        const { error: linkInsertErr } = await supabase
          .from('pos_table_session_tables')
          .insert([{
            session_id: resolvedSessionId,
            table_id: finalTargetId,
            is_primary: true
          }]);

        if (linkInsertErr) {
          throw new Error(`Failed to move table session to ${finalTargetCode}: ${linkInsertErr.message}`);
        }
      }

      for (const oldTid of oldTableIds) {
        await supabase
          .from('pos_table_session_tables')
          .delete()
          .eq('session_id', resolvedSessionId)
          .eq('table_id', oldTid);
      }

      await supabase
        .from('pos_table_sessions')
        .update({ 
          table_id: finalTargetId,
          table_code: finalTargetCode,
          version: Date.now() 
        })
        .eq('id', resolvedSessionId);
    } else if (params.fromOrderId) {
      const { data: createdSess } = await supabase
        .from('pos_table_sessions')
        .insert([{
          branch_id: params.branchId,
          restaurant_id: params.restaurantId,
          table_id: finalTargetId,
          table_code: finalTargetCode,
          commerce_order_id: params.fromOrderId,
          status: 'occupied',
          guest_count: 2,
          waiter_name: params.staffUser?.name || 'Staff',
          opened_by_name_snapshot: params.staffUser?.name || 'Staff',
          assigned_waiter_name_snapshot: params.staffUser?.name || 'Staff',
          version: 1
        }])
        .select('id')
        .single();
      if (createdSess?.id) {
        await supabase
          .from('pos_table_session_tables')
          .insert([{
            session_id: createdSess.id,
            table_id: finalTargetId,
            is_primary: true
          }]);
      }
    }

    // 3. Log sensitive action audit
    await logSensitivePosAction({
      restaurantId: params.restaurantId,
      branch: params.branchId,
      employeeId: params.staffUser?.id || '',
      employeeName: params.staffUser?.name || 'Staff',
      authorizerId: params.authorizer?.id || null,
      authorizerName: params.authorizer?.name || null,
      tableNumber: finalTargetCode,
      orderId: params.fromOrderId,
      actionType: 'transfer_table',
      actionLabel: `Transfer Entire Table: ${fromClean} -> ${finalTargetCode}`,
      previousValue: `Table ${fromClean}`,
      newValue: `Table ${finalTargetCode}`,
      reason: 'Entire table moved'
    });

    return {
      success: true,
      targetTableCode: finalTargetCode,
      targetTableId: finalTargetId
    };
  } catch (err: any) {
    console.error('executeTransferEntireTable error:', err);
    return {
      success: false,
      targetTableCode: params.toTableCode,
      targetTableId: '',
      error: err.message || 'Transfer failed'
    };
  }
}

/**
 * Transfers SELECTED ITEMS from Table A to Table B.
 */
export async function executeTransferSelectedItems(params: TransferSelectedItemsParams): Promise<{
  success: boolean;
  remainingTicketItems: any[];
  transferredCount: number;
  destTableCode: string;
  destOrderId?: string | number;
  error?: string;
}> {
  try {
    const fromClean = params.fromTableCode.trim().toUpperCase();
    const toClean = params.toTableCode.trim().toUpperCase();

    if (fromClean === toClean || fromClean.replace(/^T/, '') === toClean.replace(/^T/, '')) {
      throw new Error('Destination table cannot be the same as current table.');
    }

    if (!params.selectedItems || params.selectedItems.length === 0) {
      throw new Error('No items selected to transfer.');
    }

    // 1. Resolve concept_id
    let conceptId = params.conceptId;
    if (!conceptId && params.fromOrderId) {
      try {
        const { data: ord } = await supabase
          .from('pos_orders')
          .select('concept_id')
          .eq('id', params.fromOrderId)
          .maybeSingle();
        if (ord?.concept_id) conceptId = ord.concept_id;
      } catch (e) {}
    }
    if (!conceptId) conceptId = '00000000-0000-0000-0000-000000000001';

    // 2. Resolve destination table
    const targetTable = await resolveOrCreatePosTable(params.branchId, params.toTableCode);
    const finalTargetCode = targetTable.table_code;
    const cleanDestCode = finalTargetCode.replace(/^T/i, '');

    // 3. Check if destination table has an active order
    const toVariants = [
      finalTargetCode,
      `T${cleanDestCode}`,
      cleanDestCode,
      `Table ${finalTargetCode}`,
      `Table ${cleanDestCode}`
    ];

    const { data: existingDestOrders } = await supabase
      .from('pos_orders')
      .select('id, items:pos_order_items(*)')
      .eq('branch_id', params.branchId)
      .in('table_label', toVariants)
      .in('status', ['held', 'preparing', 'new', 'confirmed', 'ready', 'open', 'occupied', 'bill_requested'])
      .order('id', { ascending: false })
      .limit(1);

    let destOrder = existingDestOrders && existingDestOrders.length > 0 ? existingDestOrders[0] : null;

    // Also check if targetTable has an active session pointing to an open order (protects against any label mismatch)
    if (!destOrder) {
      const { data: destLinks } = await supabase
        .from('pos_table_session_tables')
        .select('session:pos_table_sessions(id, status, commerce_order_id)')
        .eq('table_id', targetTable.id);
      const activeSess: any = (destLinks || []).find((l: any) => {
        const s = Array.isArray(l.session) ? l.session[0] : l.session;
        return s && s.commerce_order_id && !['closed', 'cancelled', 'canceled', 'completed'].includes(String(s.status || '').toLowerCase());
      });
      const activeSessObj = Array.isArray(activeSess?.session) ? activeSess.session[0] : activeSess?.session;
      if (activeSessObj?.commerce_order_id) {
        const { data: sessOrd } = await supabase
          .from('pos_orders')
          .select('id, status, items:pos_order_items(*)')
          .eq('id', activeSessObj.commerce_order_id)
          .in('status', ['held', 'preparing', 'new', 'confirmed', 'ready', 'open', 'occupied', 'bill_requested'])
          .maybeSingle();
        if (sessOrd) destOrder = sessOrd;
      }
    }

    // Items to add to destination table
    const itemsToAdd = params.selectedItems.map(item => ({
      line_item_id: 'line-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      product_id: item.product_id,
      name: item.name,
      quantity: item.transferQty,
      unit_price: item.unit_price,
      customizations: item.selectedCustomizations || [],
      comment: item.note ? `${item.note} (Transferred from ${fromClean})` : `Transferred from ${fromClean}`,
      item_added_by: params.staffUser.name || 'Staff',
      item_added_by_id: params.staffUser.id || null
    }));

    let targetDestOrderId: string | number | null = null;

    if (destOrder) {
      // Append items to existing destination order
      const currentDestItems = (destOrder.items || []).map((i: any) => ({
        line_item_id: i.line_item_id || String(i.id),
        order_item_id: i.id,
        product_id: i.product_id,
        name: i.name || i.product_name,
        quantity: Number(i.quantity || i.qty) || 1,
        unit_price: Number(i.unit_price) || 0,
        customizations: i.customizations || [],
        customizations_json: i.customizations_json,
        comment: i.comment || i.note || '',
        item_added_by: i.item_added_by,
        item_added_by_id: i.item_added_by_id
      }));

      const mergedDestItems = [...currentDestItems, ...itemsToAdd];
      const newDestSubtotal = mergedDestItems.reduce((acc, it) => acc + it.unit_price * it.quantity, 0);

      // Update Commerce API if available
      if (HAS_COMMERCE_API && COMMERCE_API_BASE && /^\d+$/.test(String(destOrder.id))) {
        try {
          await fetch(`${COMMERCE_API_BASE}/api/pos/orders/${destOrder.id}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: 'held',
              subtotal: newDestSubtotal,
              total: newDestSubtotal,
              items: mergedDestItems
            })
          });
        } catch (e) {
          console.warn('Commerce API update existing dest order error:', e);
        }
      }

      const destUpdateRes = await updateDirectOrderStatus(destOrder.id, {
        subtotal: newDestSubtotal,
        total: newDestSubtotal,
        items: mergedDestItems
      });
      if (!destUpdateRes?.success) {
        throw new Error(destUpdateRes?.error || 'Failed to add transferred items to destination table. Source items were NOT modified.');
      }

      targetDestOrderId = destOrder.id;
    } else {
      // Create new dine-in order for destination table
      const newDestSubtotal = itemsToAdd.reduce((acc, it) => acc + it.unit_price * it.quantity, 0);

      // 1. Authoritative create in Supabase pos_orders (the source of truth for POS table sessions)
      const createRes = await createDirectOrder({
        branch_id: params.branchId,
        restaurant_id: params.restaurantId,
        concept_id: conceptId,
        orderType: 'dine_in',
        service_type: 'dine_in',
        table_label: finalTargetCode,
        customerName: `Table ${cleanDestCode}`,
        guest_count: 2,
        waiter_reference: params.staffUser.name || 'Staff',
        cashierName: params.staffUser.name || 'Staff',
        orderSource: 'POS',
        paymentMethod: 'Cash',
        status: 'held',
        subtotal: newDestSubtotal,
        total: newDestSubtotal,
        items: itemsToAdd
      });

      let extOrderId: any = null;
      if (HAS_COMMERCE_API && COMMERCE_API_BASE) {
        try {
          const extRes = await fetch(`${COMMERCE_API_BASE}/api/pos/orders`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              branch_id: params.branchId,
              restaurant_id: params.restaurantId,
              concept_id: conceptId,
              orderType: 'dine_in',
              service_type: 'dine_in',
              table_label: finalTargetCode,
              customerName: `Table ${cleanDestCode}`,
              guest_count: 2,
              waiter_reference: params.staffUser.name || 'Staff',
              cashierName: params.staffUser.name || 'Staff',
              orderSource: 'POS',
              paymentMethod: 'Cash',
              status: 'held',
              subtotal: newDestSubtotal,
              total: newDestSubtotal,
              items: itemsToAdd
            })
          });
          if (extRes.ok) {
            const extData = await extRes.json();
            extOrderId = extData?.order?.id || extData?.orderId || extData?.id;
          }
        } catch (e) {
          console.warn('Commerce API create new dest order error:', e);
        }
      }

      // Canonical targetDestOrderId must prioritize authoritative Supabase pos_orders ID
      targetDestOrderId = createRes?.order?.id || createRes?.orderId || extOrderId;

      // SAFETY GATE: If destination order creation failed, DO NOT subtract items from source table!
      if (!createRes?.success && !targetDestOrderId) {
        throw new Error(createRes?.error || 'Failed to create destination table order. Source items were NOT modified.');
      }

      // Check/create table session for destination table
      const { data: newSession } = await supabase
        .from('pos_table_sessions')
        .insert([{
          branch_id: params.branchId,
          restaurant_id: params.restaurantId,
          table_id: targetTable.id,
          table_code: finalTargetCode,
          commerce_order_id: targetDestOrderId,
          status: 'occupied',
          guest_count: 2,
          waiter_name: params.staffUser.name || 'Staff',
          opened_by_name_snapshot: params.staffUser.name || 'Staff',
          assigned_waiter_name_snapshot: params.staffUser.name || 'Staff',
          version: 1
        }])
        .select('id')
        .single();

      if (newSession?.id) {
        await supabase
          .from('pos_table_session_tables')
          .insert([{
            session_id: newSession.id,
            table_id: targetTable.id,
            is_primary: true
          }]);
      }
    }

    // 4. NOW AND ONLY NOW: Update source order items (subtract or remove transferred items)
    const transferMap = new Map<string, number>();
    params.selectedItems.forEach(it => {
      transferMap.set(it.line_item_id, it.transferQty);
    });

    const updatedSourceItems: any[] = [];
    for (const item of params.allTicketItems) {
      if (item.isHoldSeparator) {
        updatedSourceItems.push(item);
        continue;
      }
      const transferQty = transferMap.get(item.line_item_id) || 0;
      if (transferQty > 0) {
        const remaining = item.qty - transferQty;
        if (remaining > 0) {
          updatedSourceItems.push({
            ...item,
            qty: remaining,
            originalQty: Math.max(0, (Number(item.originalQty !== undefined ? item.originalQty : item.qty)) - transferQty)
          });
        }
      } else {
        updatedSourceItems.push(item);
      }
    }

    // Save updated source order
    const sourceHasItems = updatedSourceItems.filter(i => !i.isHoldSeparator).length > 0;
    const newSourceSubtotal = updatedSourceItems.reduce((acc, it) => acc + (it.isHoldSeparator ? 0 : it.unit_price * it.qty), 0);

    if (params.fromOrderId) {
      if (sourceHasItems) {
        // Dual-write update to Commerce API & Supabase pos_orders
        if (HAS_COMMERCE_API && COMMERCE_API_BASE && /^\d+$/.test(String(params.fromOrderId))) {
          try {
            await fetch(`${COMMERCE_API_BASE}/api/pos/orders/${params.fromOrderId}/status`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                status: 'held',
                subtotal: newSourceSubtotal,
                total: newSourceSubtotal,
                items: updatedSourceItems
              })
            });
          } catch (e) {
            console.warn('Commerce API update source order error:', e);
          }
        }

        const srcUpdateRes = await updateDirectOrderStatus(params.fromOrderId, {
          subtotal: newSourceSubtotal,
          total: newSourceSubtotal,
          items: updatedSourceItems.map(it => ({
            line_item_id: it.line_item_id,
            order_item_id: it.order_item_id,
            product_id: it.product_id,
            name: it.name,
            quantity: it.qty,
            unit_price: it.unit_price,
            customizations: it.selectedCustomizations || [],
            comment: it.note || '',
            item_added_by: it.item_added_by,
            item_added_by_id: it.item_added_by_id
          }))
        });
        if (!srcUpdateRes?.success) {
          throw new Error(srcUpdateRes?.error || 'Items were added to destination table, but updating the source table failed.');
        }
      } else {
        // All items transferred out: close the empty source order and release its table session
        if (HAS_COMMERCE_API && COMMERCE_API_BASE && /^\d+$/.test(String(params.fromOrderId))) {
          try {
            await fetch(`${COMMERCE_API_BASE}/api/pos/orders/${params.fromOrderId}/status`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                status: 'cancelled',
                subtotal: 0,
                total: 0,
                items: []
              })
            });
          } catch (e) {}
        }
        await updateDirectOrderStatus(params.fromOrderId, {
          status: 'cancelled',
          subtotal: 0,
          total: 0,
          items: []
        });
        const closedAt = new Date().toISOString();
        if (params.fromSessionId) {
          await supabase
            .from('pos_table_sessions')
            .update({ status: 'closed', closed_at: closedAt })
            .eq('id', params.fromSessionId);
        } else {
          await supabase
            .from('pos_table_sessions')
            .update({ status: 'closed', closed_at: closedAt })
            .eq('commerce_order_id', params.fromOrderId)
            .in('status', ['opening', 'open', 'occupied', 'bill_requested']);
        }
      }
    }

    // 4. Audit Log
    const itemSummary = params.selectedItems.map(i => `${i.transferQty}x ${i.name}`).join(', ');
    await logSensitivePosAction({
      restaurantId: params.restaurantId,
      branch: params.branchId,
      employeeId: params.staffUser?.id || '',
      employeeName: params.staffUser?.name || 'Staff',
      authorizerId: params.authorizer?.id || null,
      authorizerName: params.authorizer?.name || null,
      tableNumber: fromClean,
      orderId: params.fromOrderId,
      actionType: 'transfer_table',
      actionLabel: `Transfer Items: ${fromClean} -> ${finalTargetCode} (${itemSummary})`,
      previousValue: `Table ${fromClean}`,
      newValue: `Table ${finalTargetCode}`,
      reason: `Transferred: ${itemSummary}`
    });

    return {
      success: true,
      remainingTicketItems: updatedSourceItems,
      transferredCount: params.selectedItems.reduce((a, b) => a + b.transferQty, 0),
      destTableCode: finalTargetCode,
      destOrderId: targetDestOrderId || undefined
    };
  } catch (err: any) {
    console.error('executeTransferSelectedItems error:', err);
    return {
      success: false,
      remainingTicketItems: params.allTicketItems,
      transferredCount: 0,
      destTableCode: params.toTableCode,
      error: err.message || 'Item transfer failed'
    };
  }
}
