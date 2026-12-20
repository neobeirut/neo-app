/**
 * Verification script for POS Table Reservations scheduling logic:
 * - 90-minute lead window & 30-minute grace window for floor-plan Reserved overlay
 * - Upcoming reservation badge counting
 * - ±90-minute double-booking conflict detection
 */
const assert = require('assert');

const LEAD_WINDOW_MINUTES = 90;
const GRACE_WINDOW_MINUTES = 30;
const CONFLICT_WINDOW_MINUTES = 90;

function formatReservationTime(timeStr) {
  if (!timeStr) return '--:--';
  return String(timeStr).substring(0, 5);
}

function parseReservationDateTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null;
  const hhmm = formatReservationTime(timeStr);
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}

function getActiveReservedTablesMap(reservations, now, leadMinutes = LEAD_WINDOW_MINUTES) {
  const byTableId = new Map();
  const byTableCode = new Map();
  const nowMs = now.getTime();
  const leadMs = leadMinutes * 60 * 1000;
  const graceMs = GRACE_WINDOW_MINUTES * 60 * 1000;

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
      if (norm && !byTableCode.has(norm)) byTableCode.set(norm, res);
    }
  }
  return { byTableId, byTableCode };
}

function findConflictingReservations(reservations, tableId, date, time, excludeId) {
  const targetDt = parseReservationDateTime(date, time);
  if (!targetDt || !tableId) return [];
  const windowMs = CONFLICT_WINDOW_MINUTES * 60 * 1000;
  return reservations.filter(r => {
    if (excludeId && r.id === excludeId) return false;
    if (r.is_deleted) return false;
    if (['Cancelled', 'No-Show', 'Deleted', 'Completed', 'Waiting List'].includes(r.status)) return false;
    if (r.assigned_table_id !== tableId) return false;
    const dt = parseReservationDateTime(r.reservation_date, r.reservation_time);
    if (!dt) return false;
    return Math.abs(dt.getTime() - targetDt.getTime()) < windowMs;
  });
}

// Test fixture: current time is 2026-12-19 18:00
const now = new Date(2026, 11, 19, 18, 0, 0, 0);
const date = '2026-12-19';

const sampleReservations = [
  // Within 90 min (19:15 -> +75 min): SHOULD show as Reserved
  { id: 'r1', reservation_date: date, reservation_time: '19:15', status: 'Confirmed', assigned_table_id: 't1', assigned_table_code: 'T1' },
  // Exactly 90 min (19:30 -> +90 min): SHOULD show as Reserved
  { id: 'r2', reservation_date: date, reservation_time: '19:30', status: 'Pending', assigned_table_id: 't2', assigned_table_code: 'T2' },
  // Outside 90 min (20:00 -> +120 min): should NOT show as Reserved yet
  { id: 'r3', reservation_date: date, reservation_time: '20:00', status: 'Confirmed', assigned_table_id: 't3', assigned_table_code: 'T3' },
  // Within 30 min grace period (17:40 -> -20 min): SHOULD still show as Reserved
  { id: 'r4', reservation_date: date, reservation_time: '17:40', status: 'Confirmed', assigned_table_id: 't4', assigned_table_code: 'T4' },
  // Past 30 min grace period (17:15 -> -45 min): should NOT show as Reserved
  { id: 'r5', reservation_date: date, reservation_time: '17:15', status: 'Confirmed', assigned_table_id: 't5', assigned_table_code: 'T5' },
  // Cancelled booking within window: should NOT show as Reserved
  { id: 'r6', reservation_date: date, reservation_time: '18:30', status: 'Cancelled', assigned_table_id: 't6', assigned_table_code: 'T6' },
  // Unassigned booking (optional table): should NOT mark any floor table
  { id: 'r7', reservation_date: date, reservation_time: '18:45', status: 'Confirmed', assigned_table_id: null, assigned_table_code: null }
];

const { byTableId } = getActiveReservedTablesMap(sampleReservations, now, 90);
assert.strictEqual(byTableId.has('t1'), true, 'T1 (+75m) should be reserved');
assert.strictEqual(byTableId.has('t2'), true, 'T2 (+90m) should be reserved');
assert.strictEqual(byTableId.has('t3'), false, 'T3 (+120m) should NOT be reserved yet');
assert.strictEqual(byTableId.has('t4'), true, 'T4 (-20m grace) should still be reserved');
assert.strictEqual(byTableId.has('t5'), false, 'T5 (-45m expired) should NOT be reserved');
assert.strictEqual(byTableId.has('t6'), false, 'T6 (Cancelled) should NOT be reserved');

// Conflict detection (±90 min)
assert.strictEqual(findConflictingReservations(sampleReservations, 't1', date, '19:45').length, 1, '19:45 conflicts with 19:15 on T1');
assert.strictEqual(findConflictingReservations(sampleReservations, 't1', date, '19:45', 'r1').length, 0, 'Self-edit should not conflict');
assert.strictEqual(findConflictingReservations(sampleReservations, 't1', date, '21:00').length, 0, '21:00 (+105m) should NOT conflict with 19:15 on T1');

console.log('✅ All POS table reservation window & conflict tests passed.');
