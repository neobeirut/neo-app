/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../../api/client';
import { 
  X, Clock, FileText, Check, Loader2, AlertTriangle, 
  ShieldCheck, Trash2, XCircle, Sparkles, CheckCircle2, Ban
} from 'lucide-react';
import {
  calculateExtraHoursBreakdown,
  deriveExtraHoursOverallStatus,
  type ReconciliationRecord,
  type ExtraHoursSegmentStatus
} from '../../utils/attendanceAnalysis';

interface AttendanceAdjustmentModalProps {
  user?: any;
  isOpen: boolean;
  onClose: () => void;
  record: ReconciliationRecord | null;
  onSaved: () => void;
}

const formatToLocalInput = (isoStr: string | null | undefined): string => {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
};

export default function AttendanceAdjustmentModal({
  user,
  isOpen,
  onClose,
  record,
  onSaved
}: AttendanceAdjustmentModalProps) {
  const [punchIn, setPunchIn] = useState('');
  const [punchOut, setPunchOut] = useState('');
  const [excuseLate, setExcuseLate] = useState(false);
  const [managerNotes, setManagerNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Separate Before & After Shift Extra Hours approval state
  const [beforeStatus, setBeforeStatus] = useState<ExtraHoursSegmentStatus>('none');
  const [afterStatus, setAfterStatus] = useState<ExtraHoursSegmentStatus>('none');
  const [approvedBefore, setApprovedBefore] = useState<string>('0');
  const [approvedAfter, setApprovedAfter] = useState<string>('0');
  const [extraReviewNotes, setExtraReviewNotes] = useState('');

  // Missing / Short Hours & Absent Day Deduction Approval state
  const [missingStatus, setMissingStatus] = useState<'none' | 'pending' | 'approved' | 'excused'>('none');
  const [approvedMissingHours, setApprovedMissingHours] = useState<string>('0');
  const [absenceStatus, setAbsenceStatus] = useState<'none' | 'pending' | 'approved' | 'excused'>('none');

  const formatMinsToHHMM = (mins: number): string => {
    const abs = Math.max(0, Math.round(Number(mins) || 0));
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return `${h}:${String(m).padStart(2, '0')}`;
  };
  const hoursToMins = (hrs: number): number => Math.max(0, Math.round((Number(hrs) || 0) * 60));
  const minsToHours = (mins: number): number => Math.round((Math.max(0, Number(mins) || 0) / 60) * 100) / 100;

  useEffect(() => {
    if (isOpen && record) {
      // Load actual punches without inventing unrecorded punch out
      setPunchIn(formatToLocalInput(record.actual_punch_in));
      setPunchOut(formatToLocalInput(record.actual_punch_out));
      setExcuseLate(record.raw_punch?.is_excused || false);
      setManagerNotes(record.raw_punch?.notes || '');

      setBeforeStatus(record.extra_hours_before_status || (record.extra_hours_before > 0 ? 'pending' : 'none'));
      setAfterStatus(record.extra_hours_after_status || (record.extra_hours_after > 0 ? 'pending' : 'none'));
      setApprovedBefore(
        String(
          hoursToMins(
            record.extra_hours_before_status === 'approved'
              ? record.approved_extra_hours_before
              : record.extra_hours_before || 0
          )
        )
      );
      setApprovedAfter(
        String(
          hoursToMins(
            record.extra_hours_after_status === 'approved'
              ? record.approved_extra_hours_after
              : record.extra_hours_after || 0
          )
        )
      );
      setExtraReviewNotes(record.extra_hours_review_notes || '');

      const detectedShort =
        record.scheduled_hours > 0 && record.actual_hours > 0 && record.scheduled_hours - record.actual_hours >= 0.25
          ? Math.round((record.scheduled_hours - record.actual_hours) * 100) / 100
          : Number(record.raw_punch?.missing_hours || 0);
      setMissingStatus(
        detectedShort > 0
          ? (record.raw_punch?.missing_hours_status && record.raw_punch.missing_hours_status !== 'none'
              ? record.raw_punch.missing_hours_status
              : 'pending')
          : 'none'
      );
      setApprovedMissingHours(
        String(
          hoursToMins(
            record.raw_punch?.missing_hours_status === 'approved'
              ? record.raw_punch.approved_missing_hours
              : detectedShort
          )
        )
      );
      setAbsenceStatus(
        record.status === 'ABSENT'
          ? (record.raw_schedule?.absence_deduction_status && record.raw_schedule.absence_deduction_status !== 'none'
              ? record.raw_schedule.absence_deduction_status
              : 'pending')
          : 'none'
      );
    }
  }, [isOpen, record]);

  // Live recalculation of before/after shift extra hours when timestamps change
  const liveExtraBreakdown = useMemo(() => {
    if (!record) {
      return {
        extra_hours_before: 0,
        extra_mins_before: 0,
        extra_hours_after: 0,
        extra_mins_after: 0,
        extra_hours_total: 0,
        is_unscheduled: false
      };
    }
    const inIso = punchIn ? new Date(punchIn).toISOString() : null;
    const outIso = punchOut ? new Date(punchOut).toISOString() : null;
    return calculateExtraHoursBreakdown({
      punchInIso: inIso,
      punchOutIso: outIso,
      scheduledStart: record.scheduled_start,
      scheduledEnd: record.scheduled_end,
      shiftDate: record.date
    });
  }, [record, punchIn, punchOut]);

  if (!isOpen || !record) return null;

  const effectiveBeforeStatus: ExtraHoursSegmentStatus =
    liveExtraBreakdown.extra_hours_before > 0
      ? beforeStatus === 'none'
        ? 'pending'
        : beforeStatus
      : 'none';
  const effectiveAfterStatus: ExtraHoursSegmentStatus =
    liveExtraBreakdown.extra_hours_after > 0
      ? afterStatus === 'none'
        ? 'pending'
        : afterStatus
      : 'none';

  const computedApprovedBeforeMins =
    effectiveBeforeStatus === 'approved' ? Math.max(0, Math.round(parseFloat(approvedBefore) || 0)) : 0;
  const computedApprovedAfterMins =
    effectiveAfterStatus === 'approved' ? Math.max(0, Math.round(parseFloat(approvedAfter) || 0)) : 0;
  const computedApprovedTotalMins = computedApprovedBeforeMins + computedApprovedAfterMins;
  const liveTotalExtraMins = (liveExtraBreakdown.extra_mins_before || 0) + (liveExtraBreakdown.extra_mins_after || 0);

  const computedApprovedBefore = minsToHours(computedApprovedBeforeMins);
  const computedApprovedAfter = minsToHours(computedApprovedAfterMins);
  const computedApprovedTotal = minsToHours(computedApprovedTotalMins);

  // Live missing / short hours calculation (actual < scheduled by >= 15 mins)
  const liveMissingMins = (() => {
    if (!punchIn || !punchOut || !record.scheduled_hours) return 0;
    const inMs = new Date(punchIn).getTime();
    const outMs = new Date(punchOut).getTime();
    if (isNaN(inMs) || isNaN(outMs) || outMs <= inMs) return 0;
    const workedMins = Math.round((outMs - inMs) / 60000);
    const scheduledMins = Math.round(record.scheduled_hours * 60);
    const diffMins = scheduledMins - workedMins;
    return diffMins >= 15 ? diffMins : 0;
  })();
  const liveMissingHours = minsToHours(liveMissingMins);
  const effectiveMissingStatus: 'none' | 'pending' | 'approved' | 'excused' =
    liveMissingMins > 0 ? (missingStatus === 'none' ? 'pending' : missingStatus) : 'none';
  const computedApprovedMissing =
    effectiveMissingStatus === 'approved' ? minsToHours(parseFloat(approvedMissingHours) || 0) : 0;

  const handleSetToScheduled = () => {
    if (record.scheduled_start) {
      setPunchIn(`${record.date}T${record.scheduled_start}`);
    }
    if (record.scheduled_end) {
      setPunchOut(`${record.date}T${record.scheduled_end}`);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    const punchInIso = punchIn ? new Date(punchIn).toISOString() : null;
    const punchOutIso = punchOut ? new Date(punchOut).toISOString() : null;
    const managerName = user?.name || user?.email || 'Store Manager';

    // If both punch in and punch out are cleared and an attendance log exists in DB
    if (!punchInIso && !punchOutIso && record.raw_punch?.id) {
      if (confirm('Both Punch-In and Punch-Out are empty. Would you like to delete and reset this punch log record?')) {
        const delRes = await api.deleteAttendanceLog(record.raw_punch.id);
        setSaving(false);
        if (!delRes.success) {
          alert(`Error deleting attendance record: ${delRes.error}`);
          return;
        }
        onSaved();
        onClose();
        return;
      } else {
        setSaving(false);
        return;
      }
    }

    if (!punchInIso && punchOutIso) {
      alert('Cannot save a Punch-Out timestamp without a Punch-In timestamp. Please provide a Punch-In time or clear both.');
      setSaving(false);
      return;
    }

    const wasPunchedOut = Boolean(record.raw_punch?.punch_out);
    const auditAction = !wasPunchedOut && punchOutIso
      ? `Punch-out manually added by ${managerName}`
      : wasPunchedOut && !punchOutIso
      ? `Accidental punch-out removed/reset by ${managerName}`
      : `Punch timestamps adjusted by ${managerName}`;

    const finalNotes = managerNotes.trim() 
      ? `${managerNotes.trim()}` 
      : auditAction;

    // If this is an ABSENT day with no punch entered, save absence deduction approval directly on employee_schedules
    if (!punchInIso && !punchOutIso && !record.raw_punch?.id && record.status === 'ABSENT' && record.raw_schedule?.id) {
      const absRes = await api.reviewAbsenceDeduction({
        scheduleId: record.raw_schedule.id,
        status: absenceStatus === 'none' ? 'pending' : absenceStatus,
        reviewerName: managerName
      });
      setSaving(false);
      if (!absRes.success) {
        alert(`Error saving absence deduction status: ${absRes.error}`);
        return;
      }
      onSaved();
      onClose();
      return;
    }

    const overallExtraStatus = deriveExtraHoursOverallStatus(
      effectiveBeforeStatus,
      effectiveAfterStatus,
      liveExtraBreakdown.extra_hours_total
    );
    const hasExtraReviewDecision =
      effectiveBeforeStatus === 'approved' ||
      effectiveBeforeStatus === 'rejected' ||
      effectiveAfterStatus === 'approved' ||
      effectiveAfterStatus === 'rejected';

    const payload = {
      id: record.raw_punch?.id,
      employee_id: record.employee_id,
      branch: record.branch,
      punch_in: punchInIso,
      punch_out: punchOutIso,
      is_excused: excuseLate,
      notes: finalNotes,
      modified_by: managerName,
      modified_at: new Date().toISOString(),
      modification_reason: managerNotes.trim() ? `${managerNotes.trim()} (${auditAction})` : auditAction,
      scheduled_start_time: record.scheduled_start || null,
      scheduled_end_time: record.scheduled_end || null,
      extra_hours_before: liveExtraBreakdown.extra_hours_before,
      extra_hours_after: liveExtraBreakdown.extra_hours_after,
      extra_hours_total: liveExtraBreakdown.extra_hours_total,
      extra_hours_before_status: effectiveBeforeStatus,
      extra_hours_after_status: effectiveAfterStatus,
      extra_hours_status: overallExtraStatus,
      approved_extra_hours_before: computedApprovedBefore,
      approved_extra_hours_after: computedApprovedAfter,
      approved_extra_hours: computedApprovedTotal,
      missing_hours: liveMissingHours,
      missing_hours_status: effectiveMissingStatus,
      approved_missing_hours: computedApprovedMissing,
      ...(effectiveMissingStatus === 'approved' || effectiveMissingStatus === 'excused'
        ? {
            missing_hours_reviewed_by: managerName,
            missing_hours_reviewed_at: new Date().toISOString()
          }
        : {}),
      ...(hasExtraReviewDecision
        ? {
            extra_hours_reviewed_by: managerName,
            extra_hours_reviewed_at: new Date().toISOString(),
            extra_hours_review_notes: extraReviewNotes.trim() || null
          }
        : {})
    };

    const res = await api.saveAttendanceLog(payload);
    setSaving(false);

    if (!res.success) {
      alert(`Error saving punch adjustment: ${res.error}`);
      return;
    }

    // Notify employee on Mobile App if extra hours approval/rejection status changed
    const reviewChanged =
      hasExtraReviewDecision &&
      (effectiveBeforeStatus !== record.extra_hours_before_status ||
        effectiveAfterStatus !== record.extra_hours_after_status ||
        computedApprovedTotal !== record.approved_extra_hours);

    if (reviewChanged && typeof fetch !== 'undefined') {
      fetch('/api/attendance-extra-hours-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'extra_hours_reviewed',
          restaurant_id: user?.restaurant_id,
          attendance_id: res.id || record.raw_punch?.id,
          employee_id: record.employee_id,
          employee_name: record.employee_name,
          branch: record.branch,
          shift_date: record.date,
          approved_extra_hours: computedApprovedTotal,
          extra_hours_status: overallExtraStatus,
          reviewer_name: managerName
        })
      }).catch(() => {});
    }

    onSaved();
    onClose();
  };

  const handleDeletePunch = async () => {
    if (!record.raw_punch?.id) {
      setPunchIn('');
      setPunchOut('');
      return;
    }

    if (!confirm(`Are you sure you want to completely reset and remove the attendance punch record for ${record.employee_name} on ${record.date}?`)) {
      return;
    }

    setSaving(true);
    const res = await api.deleteAttendanceLog(record.raw_punch.id);
    setSaving(false);

    if (!res.success) {
      alert(`Error deleting attendance log: ${res.error}`);
      return;
    }

    onSaved();
    onClose();
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 12px',
    backgroundColor: '#ffffff',
    border: '1px solid var(--border)',
    borderRadius: '8px',
    fontSize: '13px',
    color: 'var(--text-main)',
    outline: 'none',
    boxSizing: 'border-box'
  };

  const labelStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    fontSize: '12px',
    fontWeight: 600,
    color: 'var(--text-main)',
    marginBottom: '6px'
  };

  const smallBtnStyle: React.CSSProperties = {
    background: 'none',
    border: 'none',
    fontSize: '11px',
    fontWeight: 600,
    cursor: 'pointer',
    padding: '2px 6px',
    borderRadius: '4px',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px'
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, backgroundColor: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
      <div style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '16px', width: '100%', maxWidth: '620px', maxHeight: '92vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', overflow: 'hidden' }}>
        
        {/* Header */}
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f8fafc' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '38px', height: '38px', borderRadius: '10px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)' }}>
              <Clock size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)', margin: 0 }}>Attendance Punch Override</h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>Update, clear accidental punches, or reset timestamps</p>
            </div>
          </div>
          <button onClick={onClose} style={{ padding: '6px', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px', overflowY: 'auto' }}>

          {/* Employee Header */}
          <div style={{ padding: '12px 16px', backgroundColor: '#f8fafc', border: '1px solid var(--border)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)' }}>{record.employee_name}</div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{record.position} • {record.branch}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--primary)' }}>Date: {record.date}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                Shift: {record.scheduled_start ? `${record.scheduled_start} - ${record.scheduled_end}` : 'Unscheduled'}
              </div>
            </div>
          </div>

          {/* Flags Banner */}
          {record.flags.length > 0 && (
            <div style={{ padding: '10px 14px', backgroundColor: '#fff7ed', border: '1px solid #ffedd5', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <AlertTriangle size={18} style={{ color: '#ea580c', flexShrink: 0 }} />
              <div style={{ fontSize: '12px', color: '#9a3412', fontWeight: 600 }}>
                Discrepancy Flags: {record.flags.join(', ').replace(/_/g, ' ')}
              </div>
            </div>
          )}

          {/* Quick Presets Bar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', backgroundColor: '#f1f5f9', borderRadius: '8px', flexWrap: 'wrap', gap: '6px' }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>Quick Actions:</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {record.scheduled_start && (
                <button
                  type="button"
                  onClick={handleSetToScheduled}
                  style={{ ...smallBtnStyle, backgroundColor: '#ffffff', border: '1px solid var(--border)', color: 'var(--primary)' }}
                >
                  <Sparkles size={12} /> Set to Shift Schedule
                </button>
              )}
              {punchOut && (
                <button
                  type="button"
                  onClick={() => setPunchOut('')}
                  style={{ ...smallBtnStyle, backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626' }}
                  title="Remove accidental punch-out"
                >
                  <XCircle size={12} /> Clear Punch Out
                </button>
              )}
            </div>
          </div>

          {/* Punch In & Punch Out Inputs */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            
            {/* Punch In Column */}
            <div>
              <div style={labelStyle}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#059669' }}>
                  <Clock size={14} /> Punch-In
                </span>
                {punchIn && (
                  <button
                    type="button"
                    onClick={() => setPunchIn('')}
                    style={{ ...smallBtnStyle, color: '#dc2626' }}
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                type="datetime-local"
                value={punchIn}
                onChange={(e) => setPunchIn(e.target.value)}
                style={inputStyle}
              />
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                {punchIn ? 'Recorded punch-in time' : 'No punch-in recorded'}
              </p>
            </div>

            {/* Punch Out Column */}
            <div>
              <div style={labelStyle}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#dc2626' }}>
                  <Clock size={14} /> Punch-Out
                </span>
                {punchOut && (
                  <button
                    type="button"
                    onClick={() => setPunchOut('')}
                    style={{ ...smallBtnStyle, color: '#dc2626', backgroundColor: '#fee2e2', borderRadius: '4px' }}
                    title="Remove punch-out if user clocked out by mistake"
                  >
                    ✕ Remove Out
                  </button>
                )}
              </div>
              <input
                type="datetime-local"
                value={punchOut}
                onChange={(e) => setPunchOut(e.target.value)}
                style={inputStyle}
              />
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                {punchOut ? 'Recorded punch-out time' : 'Empty = Shift currently active'}
              </p>
            </div>

          </div>

          {/* Extra Hours Breakdown & Approval (Before & After Shift) */}
          {liveExtraBreakdown.extra_hours_total > 0 && (
            <div style={{ padding: '14px 16px', backgroundColor: '#faf5ff', border: '1px solid #d8b4fe', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Clock size={16} style={{ color: '#7c3aed' }} />
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#5b21b6' }}>
                    Extra Hours Breakdown (15 min grace)
                  </span>
                </div>
                <span style={{ fontSize: '12px', fontWeight: 700, padding: '3px 10px', borderRadius: '999px', backgroundColor: '#ede9fe', color: '#6d28d9' }}>
                  Employee Approved: {formatMinsToHHMM(computedApprovedTotalMins)} / {formatMinsToHHMM(liveTotalExtraMins)} ({computedApprovedTotalMins}m / {liveTotalExtraMins}m)
                </span>
              </div>

              {/* Before Shift Row */}
              <div style={{ padding: '10px 12px', backgroundColor: '#ffffff', border: '1px solid #e9d5ff', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#1e293b' }}>
                      Before Shift Extra Hours
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>
                      {liveExtraBreakdown.extra_mins_before > 0
                        ? `Detected: +${formatMinsToHHMM(liveExtraBreakdown.extra_mins_before)} (${liveExtraBreakdown.extra_mins_before} min before ${record.scheduled_start})`
                        : 'None (within 15-min grace period)'}
                    </div>
                  </div>
                  {liveExtraBreakdown.extra_mins_before > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max="1440"
                        value={approvedBefore}
                        onChange={(e) => {
                          setApprovedBefore(e.target.value);
                          setBeforeStatus('approved');
                        }}
                        style={{ width: '68px', padding: '4px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', fontWeight: 600 }}
                        title="Approved extra minutes before shift"
                      />
                      <span style={{ fontSize: '11px', color: '#64748b', whiteSpace: 'nowrap' }}>
                        min ({formatMinsToHHMM(parseFloat(approvedBefore) || 0)})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (!parseFloat(approvedBefore)) setApprovedBefore(String(liveExtraBreakdown.extra_mins_before));
                          setBeforeStatus('approved');
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          border: effectiveBeforeStatus === 'approved' ? '1px solid #16a34a' : '1px solid #cbd5e1',
                          backgroundColor: effectiveBeforeStatus === 'approved' ? '#dcfce7' : '#ffffff',
                          color: effectiveBeforeStatus === 'approved' ? '#15803d' : '#475569'
                        }}
                      >
                        <CheckCircle2 size={12} /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBeforeStatus('rejected');
                          setApprovedBefore('0');
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          border: effectiveBeforeStatus === 'rejected' ? '1px solid #dc2626' : '1px solid #cbd5e1',
                          backgroundColor: effectiveBeforeStatus === 'rejected' ? '#fee2e2' : '#ffffff',
                          color: effectiveBeforeStatus === 'rejected' ? '#b91c1c' : '#475569'
                        }}
                      >
                        <Ban size={12} /> Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* After Shift Row */}
              <div style={{ padding: '10px 12px', backgroundColor: '#ffffff', border: '1px solid #e9d5ff', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#1e293b' }}>
                      {liveExtraBreakdown.is_unscheduled ? 'Unscheduled Shift Extra Hours' : 'After Shift Extra Hours'}
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>
                      {liveExtraBreakdown.extra_mins_after > 0
                        ? liveExtraBreakdown.is_unscheduled
                          ? `Detected: +${formatMinsToHHMM(liveExtraBreakdown.extra_mins_after)} (${liveExtraBreakdown.extra_mins_after} min unscheduled)`
                          : `Detected: +${formatMinsToHHMM(liveExtraBreakdown.extra_mins_after)} (${liveExtraBreakdown.extra_mins_after} min after ${record.scheduled_end})`
                        : 'None (within 15-min grace period)'}
                    </div>
                  </div>
                  {liveExtraBreakdown.extra_mins_after > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max="1440"
                        value={approvedAfter}
                        onChange={(e) => {
                          setApprovedAfter(e.target.value);
                          setAfterStatus('approved');
                        }}
                        style={{ width: '68px', padding: '4px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', fontWeight: 600 }}
                        title="Approved extra minutes after shift"
                      />
                      <span style={{ fontSize: '11px', color: '#64748b', whiteSpace: 'nowrap' }}>
                        min ({formatMinsToHHMM(parseFloat(approvedAfter) || 0)})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (!parseFloat(approvedAfter)) setApprovedAfter(String(liveExtraBreakdown.extra_mins_after));
                          setAfterStatus('approved');
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          border: effectiveAfterStatus === 'approved' ? '1px solid #16a34a' : '1px solid #cbd5e1',
                          backgroundColor: effectiveAfterStatus === 'approved' ? '#dcfce7' : '#ffffff',
                          color: effectiveAfterStatus === 'approved' ? '#15803d' : '#475569'
                        }}
                      >
                        <CheckCircle2 size={12} /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAfterStatus('rejected');
                          setApprovedAfter('0');
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          border: effectiveAfterStatus === 'rejected' ? '1px solid #dc2626' : '1px solid #cbd5e1',
                          backgroundColor: effectiveAfterStatus === 'rejected' ? '#fee2e2' : '#ffffff',
                          color: effectiveAfterStatus === 'rejected' ? '#b91c1c' : '#475569'
                        }}
                      >
                        <Ban size={12} /> Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <input
                  type="text"
                  value={extraReviewNotes}
                  onChange={(e) => setExtraReviewNotes(e.target.value)}
                  placeholder="Optional extra hours approval note (visible in audit trail)"
                  style={{ ...inputStyle, fontSize: '12px', padding: '6px 10px' }}
                />
                {record.extra_hours_reviewed_by && (
                  <div style={{ fontSize: '11px', color: '#6d28d9', marginTop: '4px' }}>
                    Last reviewed by {record.extra_hours_reviewed_by}
                    {record.extra_hours_reviewed_at ? ` on ${new Date(record.extra_hours_reviewed_at).toLocaleString()}` : ''}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Missing / Short Hours or Absent Day Deduction Approval */}
          {(liveMissingHours > 0 || (record.status === 'ABSENT' && !punchIn)) && (
            <div style={{ padding: '12px 14px', backgroundColor: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#92400e' }}>
                    {record.status === 'ABSENT' && !punchIn ? 'Absent Day Salary Deduction' : 'Missing / Short Hours Deduction'}
                  </div>
                  <div style={{ fontSize: '11px', color: '#b45309' }}>
                    {record.status === 'ABSENT' && !punchIn
                      ? 'Deducted from Expected Salary only once approved by Admin/Manager'
                      : `Detected short by ${formatMinsToHHMM(liveMissingMins)} (${liveMissingMins} min — deducted only once approved)`}
                  </div>
                </div>

                {record.status === 'ABSENT' && !punchIn ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => setAbsenceStatus('approved')}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: absenceStatus === 'approved' ? '1px solid #dc2626' : '1px solid #cbd5e1',
                        backgroundColor: absenceStatus === 'approved' ? '#fee2e2' : '#ffffff',
                        color: absenceStatus === 'approved' ? '#b91c1c' : '#475569'
                      }}
                    >
                      Approve Deduction
                    </button>
                    <button
                      type="button"
                      onClick={() => setAbsenceStatus('excused')}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: absenceStatus === 'excused' ? '1px solid #16a34a' : '1px solid #cbd5e1',
                        backgroundColor: absenceStatus === 'excused' ? '#dcfce7' : '#ffffff',
                        color: absenceStatus === 'excused' ? '#15803d' : '#475569'
                      }}
                    >
                      Excuse (No Deduction)
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      max="1440"
                      value={approvedMissingHours}
                      onChange={(e) => {
                        setApprovedMissingHours(e.target.value);
                        setMissingStatus('approved');
                      }}
                      style={{ width: '68px', padding: '4px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '12px', fontWeight: 600 }}
                    />
                    <span style={{ fontSize: '11px', color: '#92400e', whiteSpace: 'nowrap' }}>
                      min ({formatMinsToHHMM(parseFloat(approvedMissingHours) || 0)})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!parseFloat(approvedMissingHours)) setApprovedMissingHours(String(liveMissingMins));
                        setMissingStatus('approved');
                      }}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: effectiveMissingStatus === 'approved' ? '1px solid #dc2626' : '1px solid #cbd5e1',
                        backgroundColor: effectiveMissingStatus === 'approved' ? '#fee2e2' : '#ffffff',
                        color: effectiveMissingStatus === 'approved' ? '#b91c1c' : '#475569'
                      }}
                    >
                      Approve Deduction
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMissingStatus('excused');
                        setApprovedMissingHours('0');
                      }}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: effectiveMissingStatus === 'excused' ? '1px solid #16a34a' : '1px solid #cbd5e1',
                        backgroundColor: effectiveMissingStatus === 'excused' ? '#dcfce7' : '#ffffff',
                        color: effectiveMissingStatus === 'excused' ? '#15803d' : '#475569'
                      }}
                    >
                      Excuse
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Excuse Late Checkbox */}
          <div style={{ padding: '10px 14px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <input
              type="checkbox"
              id="excuseLate"
              checked={excuseLate}
              onChange={(e) => setExcuseLate(e.target.checked)}
              style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: 'var(--primary)' }}
            />
            <label htmlFor="excuseLate" style={{ fontSize: '12px', fontWeight: 600, color: '#1e40af', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldCheck size={16} /> Excuse / Approve Discrepancy (Mark as Justified)
            </label>
          </div>

          {/* Manager Notes */}
          <div>
            <div style={labelStyle}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-muted)' }}>
                <FileText size={14} /> Manager Audit Notes
              </span>
            </div>
            <input
              type="text"
              value={managerNotes}
              onChange={(e) => setManagerNotes(e.target.value)}
              placeholder="e.g. Accidental punch-out cleared by manager / Traffic excused"
              style={inputStyle}
            />
          </div>

          {/* Action Buttons */}
          <div style={{ marginTop: '6px', paddingTop: '16px', borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            {record.raw_punch?.id ? (
              <button
                type="button"
                onClick={handleDeletePunch}
                disabled={saving}
                style={{ padding: '8px 12px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', borderRadius: '8px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                title="Completely delete and reset this attendance record"
              >
                <Trash2 size={14} />
                <span>Reset Punch Record</span>
              </button>
            ) : <div />}

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                onClick={onClose}
                style={{ padding: '8px 16px', backgroundColor: '#f1f5f9', border: 'none', color: 'var(--text-muted)', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{ padding: '8px 18px', backgroundColor: 'var(--primary)', border: 'none', color: '#ffffff', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                {saving ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
                <span>Save Adjustment</span>
              </button>
            </div>
          </div>

        </form>

      </div>
    </div>
  );
}
