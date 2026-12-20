import { supabase } from '../../api/supabase';
import { getPhoneSearchVariants, normalizePhoneE164 } from '../components/CustomerSearchModal';
import { getOrCreateTableAndSession } from './tableService';
import type {
  BranchCapacity,
  PosReservation,
  PosTable,
  ReservationClient,
  ReservationStatus
} from './types';

/**
 * Number of minutes before a reservation's scheduled time that an assigned
 * available table shows as "Reserved" on the POS floor plan.
 */
export const RESERVATION_LEAD_WINDOW_MINUTES = 90;

/**
 * Grace window (minutes after scheduled time) that an unseated Pending/Confirmed
 * reservation continues to hold its "Reserved" indicator on the floor plan.
 */
export const RESERVATION_GRACE_WINDOW_MINUTES = 30;

/**
 * Conflict window (minutes before/after) when warning about double-booking the same table.
 */
export const RESERVATION_CONFLICT_WINDOW_MINUTES = 90;

const EXTENDED_POS_COLUMNS = [
  'branch_id',
  'assigned_table_id',
  'assigned_table_code',
  'session_id',
  'source',
  'created_by_staff_name',
  'seated_at',
  'seated_by'
] as const;

function isMissingColumnError(error: any): boolean {
  const msg = String(error?.message || error?.details || '').toLowerCase();
  return (
    msg.includes('column') &&
    (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find'))
  );
}

function stripExtendedPosColumns(payload: Record<string, any>): Record<string, any> {
  const clean = { ...payload };
  for (const key of EXTENDED_POS_COLUMNS) {
    delete clean[key];
  }
  return clean;
}

export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatReservationTime(timeStr?: string | null): string {
  if (!timeStr) return '--:--';
  return String(timeStr).substring(0, 5);
}

export function parseReservationDateTime(dateStr: string, timeStr: string): Date | null {
  if (!dateStr || !timeStr) return null;
  const hhmm = formatReservationTime(timeStr);
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}

/**
 * Returns a map of table_id (and uppercase table_code fallback) -> active upcoming reservation
 * for reservations that are Pending/Confirmed and within the 90-minute lead window
 * (or up to 30 minutes past their scheduled time).
 */
export function getActiveReservedTablesMap(
  reservations: PosReservation[],
  now: Date = new Date(),
  leadWindowMinutes: number = RESERVATION_LEAD_WINDOW_MINUTES
): { byTableId: Map<string, PosReservation>; byTableCode: Map<string, PosReservation> } {
  const byTableId = new Map<string, PosReservation>();
  const byTableCode = new Map<string, PosReservation>();
  const nowMs = now.getTime();
  const leadMs = leadWindowMinutes * 60 * 1000;
  const graceMs = RESERVATION_GRACE_WINDOW_MINUTES * 60 * 1000;

  const eligible = reservations
    .filter(r => {
      if (r.is_deleted) return false;
      if (r.status !== 'Pending' && r.status !== 'Confirmed') return false;
      if (!r.assigned_table_id && !r.assigned_table_code) return false;
      const dt = parseReservationDateTime(r.reservation_date, r.reservation_time);
      if (!dt) return false;
      const diffMs = dt.getTime() - nowMs;
      return diffMs <= leadMs && diffMs >= -graceMs;
    })
    .sort((a, b) => formatReservationTime(a.reservation_time).localeCompare(formatReservationTime(b.reservation_time)));

  for (const res of eligible) {
    if (res.assigned_table_id && !byTableId.has(res.assigned_table_id)) {
      byTableId.set(res.assigned_table_id, res);
    }
    if (res.assigned_table_code) {
      const norm = res.assigned_table_code.trim().toUpperCase();
      if (norm && !byTableCode.has(norm)) {
        byTableCode.set(norm, res);
      }
    }
  }

  return { byTableId, byTableCode };
}

/**
 * Count reservations that are due soon (within lead window) or waiting to be seated today.
 */
export function countUpcomingReservations(
  reservations: PosReservation[],
  now: Date = new Date(),
  leadWindowMinutes: number = RESERVATION_LEAD_WINDOW_MINUTES
): number {
  const nowMs = now.getTime();
  const leadMs = leadWindowMinutes * 60 * 1000;
  const graceMs = RESERVATION_GRACE_WINDOW_MINUTES * 60 * 1000;

  return reservations.filter(r => {
    if (r.is_deleted) return false;
    if (r.status !== 'Pending' && r.status !== 'Confirmed') return false;
    const dt = parseReservationDateTime(r.reservation_date, r.reservation_time);
    if (!dt) return false;
    const diffMs = dt.getTime() - nowMs;
    return diffMs <= leadMs && diffMs >= -graceMs;
  }).length;
}

/**
 * Checks whether a specific table already has another active reservation within ±90 minutes.
 */
export function findConflictingReservations(
  reservations: PosReservation[],
  tableId: string,
  reservationDate: string,
  reservationTime: string,
  excludeReservationId?: string | null
): PosReservation[] {
  const targetDt = parseReservationDateTime(reservationDate, reservationTime);
  if (!targetDt || !tableId) return [];
  const windowMs = RESERVATION_CONFLICT_WINDOW_MINUTES * 60 * 1000;

  return reservations.filter(r => {
    if (excludeReservationId && r.id === excludeReservationId) return false;
    if (r.is_deleted) return false;
    if (['Cancelled', 'No-Show', 'Deleted', 'Completed', 'Waiting List'].includes(r.status)) return false;
    if (r.assigned_table_id !== tableId) return false;
    const dt = parseReservationDateTime(r.reservation_date, r.reservation_time);
    if (!dt) return false;
    return Math.abs(dt.getTime() - targetDt.getTime()) < windowMs;
  });
}

/**
 * Fetch branch capacity from the shared `branches` table.
 */
export async function getBranchCapacity(
  restaurantId: string,
  branchName: string,
  branchId?: string
): Promise<BranchCapacity> {
  try {
    let query = supabase.from('branches').select('id, name, total_tables, total_chairs');
    if (restaurantId) query = query.eq('restaurant_id', restaurantId);
    const { data, error } = await query;
    if (!error && data && data.length > 0) {
      const byId = branchId ? data.find((b: any) => b.id === branchId) : null;
      const byName = branchName
        ? data.find((b: any) => String(b.name || '').trim().toLowerCase() === branchName.trim().toLowerCase())
        : null;
      const match = byId || byName;
      if (match) {
        return {
          id: match.id,
          name: match.name,
          total_tables: Number(match.total_tables || 0),
          total_chairs: Number(match.total_chairs || 0)
        };
      }
    }
  } catch (err) {
    console.warn('Could not load branch capacity:', err);
  }
  return { name: branchName, total_tables: 0, total_chairs: 0 };
}

/**
 * Load reservations for a branch and date, joined with `clients`.
 */
export async function loadBranchReservations(params: {
  restaurantId: string;
  branchName: string;
  branchId?: string;
  date: string;
  includeDeleted?: boolean;
}): Promise<{ success: boolean; data: PosReservation[]; error?: string }> {
  try {
    const { restaurantId, branchName, date, includeDeleted = false } = params;
    let resQuery = supabase
      .from('reservations')
      .select('*')
      .eq('reservation_date', date);

    if (!includeDeleted) {
      resQuery = resQuery.or('is_deleted.eq.false,is_deleted.is.null').neq('status', 'Deleted');
    }

    if (branchName && branchName !== 'All') {
      resQuery = resQuery.ilike('branch', branchName);
    }

    if (restaurantId) {
      resQuery = resQuery.eq('restaurant_id', restaurantId);
    }

    const { data: reservations, error: resError } = await resQuery.order('reservation_time', { ascending: true });
    if (resError) {
      return { success: false, data: [], error: resError.message };
    }

    const rows = reservations || [];
    const clientIds = Array.from(new Set(rows.map((r: any) => r.client_id).filter(Boolean)));
    const clientsMap = new Map<string, ReservationClient>();

    if (clientIds.length > 0) {
      const { data: clientsData, error: clientsErr } = await supabase
        .from('clients')
        .select('id, name, phone, email, notes, restaurant_id')
        .in('id', clientIds);
      if (!clientsErr && clientsData) {
        for (const c of clientsData) {
          clientsMap.set(c.id, c as ReservationClient);
        }
      }
    }

    const joined: PosReservation[] = rows.map((r: any) => ({
      ...r,
      guest_count: Number(r.guest_count || 2),
      table_count: Number(r.table_count || 1),
      baby_chairs: Number(r.baby_chairs || 0),
      is_smoking: Boolean(r.is_smoking),
      is_birthday: Boolean(r.is_birthday),
      confirmation_call: Boolean(r.confirmation_call),
      clients: r.client_id ? (clientsMap.get(r.client_id) || null) : null
    }));

    return { success: true, data: joined };
  } catch (err: any) {
    return { success: false, data: [], error: err?.message || 'Failed to load reservations' };
  }
}

/**
 * Search existing `clients` (and fallback to `whatsapp_contacts`) by name or phone
 * using the POS phone normalization helpers.
 */
export async function searchReservationClients(
  restaurantId: string,
  query: string
): Promise<{ success: boolean; data: Array<ReservationClient & { _fromWhatsapp?: boolean }>; error?: string }> {
  const trimmed = (query || '').trim();
  if (trimmed.length < 2) return { success: true, data: [] };

  try {
    const phoneVariants = getPhoneSearchVariants(trimmed);
    const orFilters: string[] = [`name.ilike.%${trimmed}%`, `phone.ilike.%${trimmed}%`];
    for (const v of phoneVariants) {
      orFilters.push(`phone.ilike.%${v}%`);
    }

    let clientsQuery = supabase
      .from('clients')
      .select('id, name, phone, email, notes, restaurant_id')
      .or(orFilters.join(','))
      .limit(12);
    if (restaurantId) clientsQuery = clientsQuery.eq('restaurant_id', restaurantId);

    const { data: clientsData, error: clientsErr } = await clientsQuery;
    if (clientsErr) {
      return { success: false, data: [], error: clientsErr.message };
    }

    const results: Array<ReservationClient & { _fromWhatsapp?: boolean }> = (clientsData || []) as ReservationClient[];
    const existingPhones = new Set(
      results.map(c => normalizePhoneE164(c.phone)).filter(Boolean)
    );

    // Fallback: also suggest matching POS/WhatsApp contacts so cashiers don't have to re-type
    try {
      const waOr: string[] = [`name.ilike.%${trimmed}%`, `phone_number.ilike.%${trimmed}%`];
      for (const v of phoneVariants) {
        waOr.push(`phone_number.ilike.%${v}%`);
      }
      let waQuery = supabase
        .from('whatsapp_contacts')
        .select('id, name, phone_number')
        .or(waOr.join(','))
        .limit(8);
      if (restaurantId) waQuery = waQuery.eq('restaurant_id', restaurantId);

      const { data: waData } = await waQuery;
      for (const wa of waData || []) {
        const norm = normalizePhoneE164(wa.phone_number || '');
        if (norm && existingPhones.has(norm)) continue;
        if (norm) existingPhones.add(norm);
        results.push({
          id: `wa:${wa.id}`,
          name: wa.name || wa.phone_number || 'Guest',
          phone: wa.phone_number || '',
          restaurant_id: restaurantId,
          _fromWhatsapp: true
        });
      }
    } catch {
      // Optional enrichment — ignore if whatsapp_contacts is unavailable
    }

    return { success: true, data: results };
  } catch (err: any) {
    return { success: false, data: [], error: err?.message || 'Client search failed' };
  }
}

/**
 * Creates a new client in the shared `clients` table (or returns an existing match by phone).
 */
export async function createReservationClient(params: {
  restaurantId: string;
  name: string;
  phone: string;
}): Promise<{ success: boolean; data?: ReservationClient; error?: string }> {
  try {
    const cleanName = params.name.trim();
    const cleanPhone = params.phone.trim();
    if (!cleanName || !cleanPhone) {
      return { success: false, error: 'Guest name and phone number are required.' };
    }

    // Check for existing client by phone variants first to avoid duplicates
    const variants = getPhoneSearchVariants(cleanPhone);
    if (variants.length > 0) {
      let existingQuery = supabase
        .from('clients')
        .select('id, name, phone, email, notes, restaurant_id')
        .or(variants.map(v => `phone.eq.${v}`).join(','))
        .limit(1);
      if (params.restaurantId) existingQuery = existingQuery.eq('restaurant_id', params.restaurantId);
      const { data: existing } = await existingQuery;
      if (existing && existing.length > 0) {
        return { success: true, data: existing[0] as ReservationClient };
      }
    }

    const payload: Record<string, any> = {
      name: cleanName,
      phone: cleanPhone
    };
    if (params.restaurantId) payload.restaurant_id = params.restaurantId;

    const { data, error } = await supabase
      .from('clients')
      .insert(payload)
      .select('id, name, phone, email, notes, restaurant_id')
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data: data as ReservationClient };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to create client' };
  }
}

export interface SaveReservationInput {
  id?: string;
  restaurant_id: string;
  client_id: string;
  branch: string;
  branch_id?: string | null;
  reservation_date: string;
  reservation_time: string;
  area: string;
  guest_count: number;
  table_count: number;
  is_smoking: boolean;
  baby_chairs: number;
  is_birthday: boolean;
  comments?: string;
  status: ReservationStatus;
  cancel_reason?: string | null;
  confirmation_call: boolean;
  assigned_table_id?: string | null;
  assigned_table_code?: string | null;
  source?: string;
  created_by_staff_name?: string;
}

/**
 * Create or update a reservation, with graceful fallback if optional POS columns
 * have not yet been migrated on the database.
 */
export async function saveReservation(
  input: SaveReservationInput
): Promise<{ success: boolean; data?: PosReservation; error?: string }> {
  try {
    const payload: Record<string, any> = {
      ...(input.id ? { id: input.id } : {}),
      restaurant_id: input.restaurant_id || undefined,
      client_id: input.client_id,
      branch: input.branch,
      branch_id: input.branch_id || null,
      reservation_date: input.reservation_date,
      reservation_time: input.reservation_time,
      area: input.area || 'Inside',
      guest_count: Math.max(1, Number(input.guest_count) || 2),
      table_count: Math.max(1, Number(input.table_count) || 1),
      is_smoking: Boolean(input.is_smoking),
      baby_chairs: Math.max(0, Number(input.baby_chairs) || 0),
      is_birthday: Boolean(input.is_birthday),
      comments: input.comments || '',
      status: input.status || 'Pending',
      cancel_reason: input.status === 'Cancelled' ? (input.cancel_reason || 'Cancelled from POS') : null,
      confirmation_call: Boolean(input.confirmation_call),
      assigned_table_id: input.assigned_table_id || null,
      assigned_table_code: input.assigned_table_code || null,
      source: input.source || 'pos',
      ...(input.created_by_staff_name && !input.id ? { created_by_staff_name: input.created_by_staff_name } : {})
    };

    let res = input.id
      ? await supabase.from('reservations').update(payload).eq('id', input.id).select('*').single()
      : await supabase.from('reservations').insert(payload).select('*').single();

    if (res.error && isMissingColumnError(res.error)) {
      const fallback = stripExtendedPosColumns(payload);
      res = input.id
        ? await supabase.from('reservations').update(fallback).eq('id', input.id).select('*').single()
        : await supabase.from('reservations').insert(fallback).select('*').single();
    }

    if (res.error) return { success: false, error: res.error.message };
    return { success: true, data: res.data as PosReservation };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save reservation' };
  }
}

export async function updateReservationFields(
  id: string,
  updates: Record<string, any>
): Promise<{ success: boolean; error?: string }> {
  try {
    let { error } = await supabase.from('reservations').update(updates).eq('id', id);
    if (error && isMissingColumnError(error)) {
      const fallback = stripExtendedPosColumns(updates);
      if (Object.keys(fallback).length === 0) {
        return { success: true };
      }
      const retry = await supabase.from('reservations').update(fallback).eq('id', id);
      error = retry.error;
    }
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update reservation' };
  }
}

export async function assignTableToReservation(
  reservationId: string,
  table: Pick<PosTable, 'id' | 'table_code'> | null
): Promise<{ success: boolean; error?: string }> {
  return updateReservationFields(reservationId, {
    assigned_table_id: table ? table.id : null,
    assigned_table_code: table ? table.table_code : null
  });
}

export async function softDeleteReservation(
  id: string,
  reason: string = 'Deleted from POS'
): Promise<{ success: boolean; error?: string }> {
  return updateReservationFields(id, {
    is_deleted: true,
    status: 'Deleted',
    cancel_reason: reason
  });
}

/**
 * One-tap Seat Guest workflow:
 * 1. Opens (or reuses) a live POS table session via getOrCreateTableAndSession
 * 2. Marks the reservation as Seated and links assigned_table_id + session_id
 */
export async function seatReservation(params: {
  reservation: PosReservation;
  tableCode: string;
  tableId?: string | null;
  branchId: string;
  restaurantId: string;
  externalBranchId?: string;
  waiterName: string;
  operatorName: string;
}): Promise<{
  success: boolean;
  sessionId?: string;
  orderId?: number | null;
  tableId?: string;
  tableCode?: string;
  error?: string;
}> {
  try {
    const cleanCode = params.tableCode.trim().toUpperCase();
    if (!cleanCode) {
      return { success: false, error: 'Please select or enter a table number to seat this reservation.' };
    }

    const sessionRes = await getOrCreateTableAndSession({
      tableCode: cleanCode,
      branchId: params.branchId,
      restaurantId: params.restaurantId,
      externalBranchId: params.externalBranchId,
      guestCount: Math.max(1, Number(params.reservation.guest_count) || 2),
      waiterName: params.waiterName || params.operatorName || 'Staff',
      operatorName: params.operatorName || 'Staff'
    });

    if (!sessionRes.success || !sessionRes.session) {
      return { success: false, error: sessionRes.error || 'Failed to open table session.' };
    }

    const resolvedTableId = sessionRes.table?.id || params.tableId || null;
    const resolvedTableCode = sessionRes.table?.table_code || cleanCode;

    const updateRes = await updateReservationFields(params.reservation.id, {
      status: 'Seated',
      assigned_table_id: resolvedTableId,
      assigned_table_code: resolvedTableCode,
      session_id: sessionRes.session.id,
      seated_at: new Date().toISOString(),
      seated_by: params.operatorName || 'Staff'
    });

    if (!updateRes.success) {
      console.warn('Table session opened, but failed to update reservation status:', updateRes.error);
    }

    return {
      success: true,
      sessionId: sessionRes.session.id,
      orderId: sessionRes.orderId ?? null,
      tableId: resolvedTableId || undefined,
      tableCode: resolvedTableCode
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to seat reservation' };
  }
}

/**
 * Automatically marks any Seated reservation linked to a closed table session as Completed.
 * Safe no-op if `session_id` column is not yet migrated.
 */
export async function completeReservationsForSession(sessionId: string): Promise<void> {
  if (!sessionId) return;
  try {
    const { error } = await supabase
      .from('reservations')
      .update({ status: 'Completed' })
      .eq('session_id', sessionId)
      .eq('status', 'Seated');

    if (error && !isMissingColumnError(error)) {
      console.warn('Could not auto-complete reservation for session:', error.message);
    }
  } catch {
    // Non-blocking best-effort hook
  }
}
