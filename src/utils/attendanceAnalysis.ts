/* eslint-disable @typescript-eslint/no-explicit-any */

export type ExtraHoursSegmentStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type ExtraHoursOverallStatus = 'none' | 'pending' | 'approved' | 'partial' | 'rejected';

export interface ExtraHoursBreakdown {
  extra_hours_before: number;
  extra_mins_before: number;
  extra_hours_after: number;
  extra_mins_after: number;
  extra_hours_total: number;
  is_unscheduled: boolean;
}

export interface ReconciliationRecord {
  id: string;
  employee_id: string;
  employee_name: string;
  position: string;
  branch: string;
  date: string;
  scheduled_shift_name: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  scheduled_break_mins: number;
  scheduled_hours: number;
  actual_punch_in: string | null;
  actual_punch_out: string | null;
  actual_hours: number;
  variance_hours: number;
  overtime_hours: number;
  extra_hours_before: number;
  extra_mins_before: number;
  extra_hours_after: number;
  extra_mins_after: number;
  extra_hours_total: number;
  extra_hours_before_status: ExtraHoursSegmentStatus;
  extra_hours_after_status: ExtraHoursSegmentStatus;
  extra_hours_status: ExtraHoursOverallStatus;
  approved_extra_hours_before: number;
  approved_extra_hours_after: number;
  approved_extra_hours: number;
  extra_hours_reviewed_by: string | null;
  extra_hours_reviewed_at: string | null;
  extra_hours_review_notes: string | null;
  flags: ('LATE_ARRIVAL' | 'EARLY_DEPARTURE' | 'MISSING_PUNCH' | 'ABSENCE' | 'UNSCHEDULED_WORK' | 'WRONG_BRANCH' | 'EXTRA_HOURS_PENDING')[];
  status: 'ON_TIME' | 'DISCREPANCY' | 'ABSENT' | 'UNSCHEDULED' | 'LEAVE';
  track_attendance?: boolean;
  raw_schedule: any | null;
  raw_punch: any | null;
}

export const DEFAULT_EXTRA_HOURS_GRACE_MINS = 15;

/**
 * Formats decimal hours as 60-minute hh:mm (e.g. 7.81 -> "7:49", 8.97 -> "8:58", 10 -> "10:00").
 */
export function formatHoursHHMM(hours: number | null | undefined): string {
  const totalMins = Math.round((Number(hours) || 0) * 60);
  const sign = totalMins < 0 ? '-' : '';
  const absMins = Math.abs(totalMins);
  const h = Math.floor(absMins / 60);
  const m = absMins % 60;
  return `${sign}${h}:${String(m).padStart(2, '0')}`;
}

/**
 * Formats an hour difference / variance in minutes (e.g. 0.9167 -> "+55m", -0.5 -> "-30m", 0 -> "0m").
 */
export function formatDiffMinutes(hours: number | null | undefined, showPlus = true): string {
  const totalMins = Math.round((Number(hours) || 0) * 60);
  if (totalMins === 0) return '0m';
  return `${totalMins > 0 && showPlus ? '+' : ''}${totalMins}m`;
}

/**
 * Calculates extra hours BEFORE scheduled shift start and AFTER scheduled shift end.
 * Applies a grace period (default 15 minutes): extra time only counts if >= gracePeriodMins.
 * Handles overnight shifts (e.g. 20:00 -> 04:00) cleanly.
 */
export function calculateExtraHoursBreakdown({
  punchInIso,
  punchOutIso,
  scheduledStart,
  scheduledEnd,
  shiftDate,
  gracePeriodMins = DEFAULT_EXTRA_HOURS_GRACE_MINS
}: {
  punchInIso: string | null | undefined;
  punchOutIso: string | null | undefined;
  scheduledStart: string | null | undefined;
  scheduledEnd: string | null | undefined;
  shiftDate?: string | null;
  gracePeriodMins?: number;
}): ExtraHoursBreakdown {
  if (!punchInIso) {
    return {
      extra_hours_before: 0,
      extra_mins_before: 0,
      extra_hours_after: 0,
      extra_mins_after: 0,
      extra_hours_total: 0,
      is_unscheduled: !scheduledStart || !scheduledEnd
    };
  }

  const inDate = new Date(punchInIso);
  if (isNaN(inDate.getTime())) {
    return {
      extra_hours_before: 0,
      extra_mins_before: 0,
      extra_hours_after: 0,
      extra_mins_after: 0,
      extra_hours_total: 0,
      is_unscheduled: !scheduledStart || !scheduledEnd
    };
  }

  // Unscheduled shift: all worked time >= gracePeriodMins counts as extra_hours_after
  if (!scheduledStart || !scheduledEnd) {
    if (!punchOutIso) {
      return {
        extra_hours_before: 0,
        extra_mins_before: 0,
        extra_hours_after: 0,
        extra_mins_after: 0,
        extra_hours_total: 0,
        is_unscheduled: true
      };
    }
    const outDate = new Date(punchOutIso);
    if (isNaN(outDate.getTime()) || outDate.getTime() <= inDate.getTime()) {
      return {
        extra_hours_before: 0,
        extra_mins_before: 0,
        extra_hours_after: 0,
        extra_mins_after: 0,
        extra_hours_total: 0,
        is_unscheduled: true
      };
    }
    const workedMins = Math.round((outDate.getTime() - inDate.getTime()) / 60000);
    const afterHours = workedMins >= gracePeriodMins ? Math.round((workedMins / 60) * 100) / 100 : 0;
    return {
      extra_hours_before: 0,
      extra_mins_before: 0,
      extra_hours_after: afterHours,
      extra_mins_after: workedMins >= gracePeriodMins ? workedMins : 0,
      extra_hours_total: afterHours,
      is_unscheduled: true
    };
  }

  // Build local scheduled start and end timestamps anchored to shiftDate (or punchIn local date)
  const baseDateStr =
    shiftDate ||
    `${inDate.getFullYear()}-${String(inDate.getMonth() + 1).padStart(2, '0')}-${String(inDate.getDate()).padStart(2, '0')}`;
  const [y, mo, d] = baseDateStr.split('-').map((n) => parseInt(n, 10));
  const [sh, sm] = scheduledStart.split(':').map((n) => parseInt(n, 10) || 0);
  const [eh, em] = scheduledEnd.split(':').map((n) => parseInt(n, 10) || 0);

  const schedStartDate = new Date(y, (mo || 1) - 1, d || 1, sh, sm, 0, 0);
  const schedEndDate = new Date(y, (mo || 1) - 1, d || 1, eh, em, 0, 0);
  if (schedEndDate.getTime() <= schedStartDate.getTime()) {
    // Overnight shift ends next day
    schedEndDate.setDate(schedEndDate.getDate() + 1);
  }

  const rawBeforeMins = Math.round((schedStartDate.getTime() - inDate.getTime()) / 60000);
  const lateArrivalMins = rawBeforeMins < 0 ? -rawBeforeMins : 0;

  let rawAfterMins = 0;
  let earlyDepartureMins = 0;
  if (punchOutIso) {
    const outDate = new Date(punchOutIso);
    if (!isNaN(outDate.getTime())) {
      rawAfterMins = Math.round((outDate.getTime() - schedEndDate.getTime()) / 60000);
      if (rawAfterMins < 0) {
        earlyDepartureMins = -rawAfterMins;
      }
    }
  }

  // Net early arrival against early departure, and late stay against late arrival
  // so an employee who arrives 33m late and leaves 34m late only nets 1m (below 15m grace -> 0h).
  const netBeforeMins = Math.max(0, rawBeforeMins - earlyDepartureMins);
  const extraMinsBefore = netBeforeMins >= gracePeriodMins ? netBeforeMins : 0;
  const extraHoursBefore = extraMinsBefore > 0 ? Math.round((extraMinsBefore / 60) * 100) / 100 : 0;

  const netAfterMins = Math.max(0, rawAfterMins - lateArrivalMins);
  const extraMinsAfter = netAfterMins >= gracePeriodMins ? netAfterMins : 0;
  const extraHoursAfter = extraMinsAfter > 0 ? Math.round((extraMinsAfter / 60) * 100) / 100 : 0;

  return {
    extra_hours_before: extraHoursBefore,
    extra_mins_before: extraMinsBefore,
    extra_hours_after: extraHoursAfter,
    extra_mins_after: extraMinsAfter,
    extra_hours_total: Math.round((extraHoursBefore + extraHoursAfter) * 100) / 100,
    is_unscheduled: false
  };
}

export function deriveExtraHoursOverallStatus(
  beforeStatus: ExtraHoursSegmentStatus,
  afterStatus: ExtraHoursSegmentStatus,
  extraTotal: number
): ExtraHoursOverallStatus {
  if (extraTotal <= 0) return 'none';
  if (beforeStatus === 'pending' || afterStatus === 'pending') {
    if (beforeStatus === 'approved' || afterStatus === 'approved') return 'partial';
    return 'pending';
  }
  if (
    (beforeStatus === 'approved' || beforeStatus === 'none') &&
    (afterStatus === 'approved' || afterStatus === 'none') &&
    (beforeStatus === 'approved' || afterStatus === 'approved')
  ) {
    return 'approved';
  }
  if (
    (beforeStatus === 'rejected' || beforeStatus === 'none') &&
    (afterStatus === 'rejected' || afterStatus === 'none') &&
    (beforeStatus === 'rejected' || afterStatus === 'rejected')
  ) {
    return 'rejected';
  }
  return 'partial';
}

export function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const parts = timeStr.split(':');
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
}

export function computeHoursDuration(startTimeStr: string, endTimeStr: string): number {
  if (!startTimeStr || !endTimeStr) return 0;
  let startMin = parseTimeToMinutes(startTimeStr);
  let endMin = parseTimeToMinutes(endTimeStr);
  if (endMin <= startMin) endMin += 1440; // Overnight

  const totalMins = endMin - startMin;
  return Math.round((totalMins / 60) * 100) / 100;
}

export function computePunchDuration(punchInIso: string | null, punchOutIso: string | null): number {
  if (!punchInIso || !punchOutIso) return 0;
  const inTime = new Date(punchInIso).getTime();
  const outTime = new Date(punchOutIso).getTime();
  if (isNaN(inTime) || isNaN(outTime) || outTime <= inTime) return 0;

  const diffMs = outTime - inTime;
  const hours = diffMs / (1000 * 60 * 60);
  return Math.round(hours * 100) / 100;
}

export const isEmployeeActive = (emp: any): boolean => {
  if (!emp) return false;
  const status = (emp.status || '').toString().trim().toLowerCase();
  if (status === 'inactive' || status === 'disabled' || status === 'archived' || status === 'terminated') return false;
  if (emp.is_active === false || emp.is_active === 0 || emp.is_active === 'false') return false;
  if (emp.active === false || emp.active === 0 || emp.active === 'false') return false;
  return true;
};

export function reconcileSchedulesAndPunches({
  schedules,
  attendanceLogs,
  employees,
  lateGracePeriodMins = 5
}: {
  schedules: any[];
  attendanceLogs: any[];
  employees: any[];
  lateGracePeriodMins?: number;
}): ReconciliationRecord[] {
  const records: ReconciliationRecord[] = [];

  const empMap = new Map<string, any>();
  (employees || []).forEach((emp) => {
    if (emp.employee_id) empMap.set(String(emp.employee_id), emp);
    if (emp.id) empMap.set(String(emp.id), emp);
  });

  // Also collect employees from schedules and attendance logs in case employees prop is incomplete or loading
  (schedules || []).forEach((s) => {
    if (s.employees) {
      if (s.employees.employee_id) empMap.set(String(s.employees.employee_id), s.employees);
      if (s.employees.id) empMap.set(String(s.employees.id), s.employees);
      if (s.employee_id) empMap.set(String(s.employee_id), s.employees);
    }
  });
  (attendanceLogs || []).forEach((log) => {
    if (log.employees) {
      if (log.employees.employee_id) empMap.set(String(log.employees.employee_id), log.employees);
      if (log.employees.id) empMap.set(String(log.employees.id), log.employees);
      if (log.employee_id) empMap.set(String(log.employee_id), log.employees);
    }
  });

  // Group schedules by employee_id + date
  const scheduleKeyMap = new Map<string, any[]>();
  schedules.forEach((s) => {
    if (s.employees && !isEmployeeActive(s.employees)) return;
    const key = `${s.employee_id}_${s.date}`;
    if (!scheduleKeyMap.has(key)) scheduleKeyMap.set(key, []);
    scheduleKeyMap.get(key)!.push(s);
  });

  // Group attendance logs by employee_id + date
  const logKeyMap = new Map<string, any[]>();
  attendanceLogs.forEach((log) => {
    if (log.employees && !isEmployeeActive(log.employees)) return;
    let dateStr = log.date;
    if (!dateStr && log.punch_in) {
      dateStr = new Date(log.punch_in).toISOString().split('T')[0];
    }
    if (dateStr) {
      const key = `${log.employee_id}_${dateStr}`;
      if (!logKeyMap.has(key)) logKeyMap.set(key, []);
      logKeyMap.get(key)!.push(log);
    }
  });

  // Collect all unique keys (employee_id + date pairs)
  const allKeys = new Set<string>([...scheduleKeyMap.keys(), ...logKeyMap.keys()]);

  allKeys.forEach((key) => {
    const [empId, dateStr] = key.split('_');
    const empSchedules = scheduleKeyMap.get(key) || [];
    const empPunches = logKeyMap.get(key) || [];

    const empObj = empMap.get(String(empId)) || empSchedules[0]?.employees || empPunches[0]?.employees;
    if (empObj && !isEmployeeActive(empObj)) {
      return; // Skip inactive employees
    }

    const rawFullName = empObj ? `${empObj.first_name || ''} ${empObj.last_name || ''}`.trim() : '';
    const empName = rawFullName || empObj?.name || empObj?.full_name || empSchedules[0]?.employee_name || empId;
    const pos = empObj?.position || empSchedules[0]?.position || 'Staff';
    const branch = empObj?.branch || empSchedules[0]?.branch || empPunches[0]?.branch || 'Main';

    const workShift = empSchedules.find((s) => s.assignment_type === 'shift');
    const leaveShift = empSchedules.find((s) => s.assignment_type !== 'shift');
    const punch = empPunches[0] || null;

    const flags: ('LATE_ARRIVAL' | 'EARLY_DEPARTURE' | 'MISSING_PUNCH' | 'ABSENCE' | 'UNSCHEDULED_WORK' | 'WRONG_BRANCH' | 'EXTRA_HOURS_PENDING')[] = [];

    let scheduledHours = 0;
    let actualHours = 0;
    let varianceHours = 0;
    let overtimeHours = 0;
    let status: 'ON_TIME' | 'DISCREPANCY' | 'ABSENT' | 'UNSCHEDULED' | 'LEAVE' = 'ON_TIME';

    const isAttendanceTracked = empObj?.track_attendance !== false;

    // Compute Extra Hours Breakdown (Before Shift & After Shift with 15-min grace period)
    const breakdown = punch
      ? calculateExtraHoursBreakdown({
          punchInIso: punch.punch_in,
          punchOutIso: punch.punch_out,
          scheduledStart: workShift?.start_time || punch.scheduled_start_time || null,
          scheduledEnd: workShift?.end_time || punch.scheduled_end_time || null,
          shiftDate: dateStr
        })
      : {
          extra_hours_before: 0,
          extra_mins_before: 0,
          extra_hours_after: 0,
          extra_mins_after: 0,
          extra_hours_total: 0,
          is_unscheduled: false
        };

    const rawBeforeStatus = punch?.extra_hours_before_status as ExtraHoursSegmentStatus | undefined;
    const rawAfterStatus = punch?.extra_hours_after_status as ExtraHoursSegmentStatus | undefined;

    // For unreviewed (pending/none) rows, always trust the freshly netted breakdown
    // so late arrival offsets after-shift time and early departure offsets before-shift time.
    const isBeforeReviewed = rawBeforeStatus === 'approved' || rawBeforeStatus === 'rejected';
    const isAfterReviewed = rawAfterStatus === 'approved' || rawAfterStatus === 'rejected';

    const extraHoursBefore =
      isBeforeReviewed && punch && punch.extra_hours_before !== undefined && punch.extra_hours_before !== null
        ? Number(punch.extra_hours_before)
        : breakdown.extra_hours_before;
    const extraHoursAfter =
      isAfterReviewed && punch && punch.extra_hours_after !== undefined && punch.extra_hours_after !== null
        ? Number(punch.extra_hours_after)
        : breakdown.extra_hours_after;
    const extraHoursTotal = Math.round((extraHoursBefore + extraHoursAfter) * 100) / 100;

    const extraHoursBeforeStatus: ExtraHoursSegmentStatus =
      extraHoursBefore <= 0 ? 'none' : rawBeforeStatus && rawBeforeStatus !== 'none' ? rawBeforeStatus : 'pending';
    const extraHoursAfterStatus: ExtraHoursSegmentStatus =
      extraHoursAfter <= 0 ? 'none' : rawAfterStatus && rawAfterStatus !== 'none' ? rawAfterStatus : 'pending';
    const extraHoursStatus = deriveExtraHoursOverallStatus(extraHoursBeforeStatus, extraHoursAfterStatus, extraHoursTotal);

    const approvedExtraBefore =
      extraHoursBeforeStatus === 'approved' ? Number(punch?.approved_extra_hours_before ?? extraHoursBefore) : 0;
    const approvedExtraAfter =
      extraHoursAfterStatus === 'approved' ? Number(punch?.approved_extra_hours_after ?? extraHoursAfter) : 0;
    const approvedExtraHours = Math.round((approvedExtraBefore + approvedExtraAfter) * 100) / 100;

    if (leaveShift) {
      status = 'LEAVE';
    } else if (workShift && !punch) {
      if (isAttendanceTracked) {
        // Scheduled but NO punch -> ABSENT
        flags.push('ABSENCE');
        scheduledHours = computeHoursDuration(workShift.start_time, workShift.end_time);
        actualHours = 0;
        varianceHours = -scheduledHours;
        status = 'ABSENT';
      } else {
        // Attendance exempt (fixed salary, no punch clock required) -> ON_TIME
        scheduledHours = computeHoursDuration(workShift.start_time, workShift.end_time);
        actualHours = scheduledHours;
        varianceHours = 0;
        status = 'ON_TIME';
      }
    } else if (!workShift && punch) {
      // NO schedule but punch logged -> UNSCHEDULED WORK
      flags.push('UNSCHEDULED_WORK');
      scheduledHours = 0;
      actualHours = computePunchDuration(punch.punch_in, punch.punch_out);
      varianceHours = actualHours;
      overtimeHours = actualHours;
      status = 'UNSCHEDULED';

      if (punch.punch_in && !punch.punch_out) {
        flags.push('MISSING_PUNCH');
      }
    } else if (workShift && punch) {
      // Both schedule & punch exist -> Reconcile times and flags!
      // Full shift duration including break (e.g. 12PM-9PM = 9h)
      scheduledHours = computeHoursDuration(workShift.start_time, workShift.end_time);
      // Full punch duration on-site (e.g. 12PM-9PM = 9h)
      actualHours = computePunchDuration(punch.punch_in, punch.punch_out);

      varianceHours = Math.round((actualHours - scheduledHours) * 100) / 100;
      overtimeHours = Math.max(0, varianceHours);

      // Check Missing Punch
      if (punch.punch_in && !punch.punch_out) {
        flags.push('MISSING_PUNCH');
      }

      // Check Late Arrival
      if (punch.punch_in && workShift.start_time) {
        const punchInDate = new Date(punch.punch_in);
        const punchInMinutes = punchInDate.getHours() * 60 + punchInDate.getMinutes();
        const scheduledStartMinutes = parseTimeToMinutes(workShift.start_time);

        if (punchInMinutes > scheduledStartMinutes + lateGracePeriodMins) {
          flags.push('LATE_ARRIVAL');
        }
      }

      // Check Early Departure
      if (punch.punch_out && workShift.end_time) {
        const punchOutDate = new Date(punch.punch_out);
        const punchOutMinutes = punchOutDate.getHours() * 60 + punchOutDate.getMinutes();
        const scheduledEndMinutes = parseTimeToMinutes(workShift.end_time);

        if (punchOutMinutes < scheduledEndMinutes - 5) {
          flags.push('EARLY_DEPARTURE');
        }
      }

      // Check Wrong Branch
      if (punch.branch && workShift.branch && punch.branch !== workShift.branch) {
        flags.push('WRONG_BRANCH');
      }

      status = flags.length > 0 ? 'DISCREPANCY' : 'ON_TIME';
    }

    if (extraHoursBeforeStatus === 'pending' || extraHoursAfterStatus === 'pending') {
      flags.push('EXTRA_HOURS_PENDING');
    }

    records.push({
      id: `${empId}_${dateStr}`,
      employee_id: empId,
      employee_name: empName,
      position: pos,
      branch: workShift?.branch || punch?.branch || branch,
      date: dateStr,
      scheduled_shift_name: workShift ? workShift.shift_name : leaveShift ? (leaveShift.shift_name || leaveShift.assignment_type.replace('_', ' ').toUpperCase()) : null,
      scheduled_start: workShift?.start_time || null,
      scheduled_end: workShift?.end_time || null,
      scheduled_break_mins: workShift?.break_duration_mins || 0,
      scheduled_hours: scheduledHours,
      actual_punch_in: punch?.punch_in || null,
      actual_punch_out: punch?.punch_out || null,
      actual_hours: actualHours,
      variance_hours: varianceHours,
      overtime_hours: overtimeHours,
      extra_hours_before: extraHoursBefore,
      extra_mins_before: breakdown.extra_mins_before,
      extra_hours_after: extraHoursAfter,
      extra_mins_after: breakdown.extra_mins_after,
      extra_hours_total: extraHoursTotal,
      extra_hours_before_status: extraHoursBeforeStatus,
      extra_hours_after_status: extraHoursAfterStatus,
      extra_hours_status: extraHoursStatus,
      approved_extra_hours_before: approvedExtraBefore,
      approved_extra_hours_after: approvedExtraAfter,
      approved_extra_hours: approvedExtraHours,
      extra_hours_reviewed_by: punch?.extra_hours_reviewed_by || null,
      extra_hours_reviewed_at: punch?.extra_hours_reviewed_at || null,
      extra_hours_review_notes: punch?.extra_hours_review_notes || null,
      flags,
      status,
      track_attendance: isAttendanceTracked,
      raw_schedule: workShift || leaveShift || null,
      raw_punch: punch
    });
  });

  return records.sort((a, b) => b.date.localeCompare(a.date));
}
