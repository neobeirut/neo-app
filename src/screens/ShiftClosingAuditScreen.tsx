import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Search,
  RefreshCw,
  Eye,
  X,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sliders,
  Filter,
  FileText,
  ChevronRight,
  Save
} from 'lucide-react';
import { supabase, getRestaurantId } from '../api/supabase';
import { useActiveConcept } from '../context/ConceptContext';

interface AuditSessionRow {
  id: string;
  shift_id: string;
  restaurant_id: string;
  branch_id: string | null;
  branch_name: string | null;
  concept_id: string | null;
  concept_code: string | null;
  cashier_id: string | null;
  cashier_name: string;
  shift_date: string | null;
  shift_label: string | null;
  exchange_rate: number;
  configured_threshold_usd: number;
  stage1_completed_at: string | null;
  discrepancy_revealed_at: string | null;
  initial_expected_cash_usd: number | null;
  initial_declared_total_usd: number | null;
  initial_discrepancy_usd: number | null;
  finalized_at: string | null;
  final_expected_cash_usd: number | null;
  final_declared_total_usd: number | null;
  final_discrepancy_usd: number | null;
  cash_adjustment_usd: number | null;
  audit_retention_active: boolean;
  retention_trigger_reason: string | null;
  reconciliation_attempts: number;
  abandoned_attempts: number;
  popup_open_count: number;
  popup_close_count: number;
  credit_card_edit_count: number;
  supplier_payment_edit_count: number;
  session_interrupted: boolean;
  session_status: string;
  audit_status: 'normal' | 'flagged' | 'reviewed';
  suspicious_flags: Array<{ code: string; severity: string; label: string; detail: string }>;
  review_notes: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  created_at: string;
}

interface AuditSnapshotRow {
  id: string;
  snapshot_stage: 'initial' | 'final';
  expected_cash_usd: number;
  expected_cash_lbp: number;
  declared_cash_usd: number;
  declared_cash_lbp: number;
  declared_total_usd: number;
  discrepancy_usd: number;
  discrepancy_lbp: number;
  credit_card_usd: number;
  credit_card_lbp: number;
  supplier_payments_usd: number;
  supplier_payments_lbp: number;
  cash_in_usd: number;
  cash_out_usd: number;
  declaration_timestamp: string;
}

interface AuditEventRow {
  id: string;
  seq_no: number;
  event_type: string;
  is_meaningful_correction: boolean;
  field_name: string | null;
  previous_value: string | null;
  new_value: string | null;
  financial_impact_usd: number | null;
  discrepancy_before_usd: number | null;
  discrepancy_after_usd: number | null;
  correction_reason: string | null;
  metadata: Record<string, any>;
  client_timestamp: string;
  server_timestamp: string;
}

function formatConceptBadge(conceptId?: string | null, conceptCode?: string | null): { label: string; colorClass: string } {
  const code = (conceptCode || '').toUpperCase();
  if (code === 'OVRLOAD' || conceptId === '00000000-0000-0000-0000-000000000002') {
    return { label: 'OVRLOAD', colorClass: 'bg-rose-50 text-rose-800 border-rose-200' };
  }
  if (code === 'CINN' || code === 'WICKD' || conceptId === '00000000-0000-0000-0000-000000000003') {
    return { label: 'CINN', colorClass: 'bg-purple-50 text-purple-800 border-purple-200' };
  }
  return { label: 'NÉO', colorClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
}

function formatSignedUsd(val: number | null | undefined): string {
  if (val == null || Number.isNaN(Number(val))) return '—';
  const n = Number(val);
  return `${n >= 0 ? '+' : '-'}$${Math.abs(n).toFixed(2)}`;
}

function formatUsd(val: number | null | undefined): string {
  if (val == null || Number.isNaN(Number(val))) return '—';
  return `$${Number(val).toFixed(2)}`;
}

export default function ShiftClosingAuditScreen({ user }: { user: any; permissions?: any }) {
  const restaurantId = getRestaurantId(user);
  const { activeConcept } = useActiveConcept();

  const [sessions, setSessions] = useState<AuditSessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [dateFrom, setDateFrom] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 14);
    return d.toISOString().split('T')[0];
  });
  const [dateTo, setDateTo] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [conceptFilter, setConceptFilter] = useState<string>('ALL');
  const [cashierFilter, setCashierFilter] = useState<string>('');
  const [minDiscrepancy, setMinDiscrepancy] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'normal' | 'flagged' | 'reviewed'>('all');

  // Configurable Discrepancy Threshold
  const [thresholdUsd, setThresholdUsd] = useState<string>('2.00');
  const [savingThreshold, setSavingThreshold] = useState(false);
  const [thresholdMsg, setThresholdMsg] = useState<string | null>(null);

  // Drill-down detail modal
  const [selectedSession, setSelectedSession] = useState<AuditSessionRow | null>(null);
  const [detailSnapshots, setDetailSnapshots] = useState<AuditSnapshotRow[]>([]);
  const [detailEvents, setDetailEvents] = useState<AuditEventRow[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [showRawEvents, setShowRawEvents] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Server-verified audit auth token state
  const [adminToken, setAdminToken] = useState<string | null>(() => {
    try {
      return typeof window !== 'undefined' ? window.sessionStorage.getItem('@flow_admin_audit_token') : null;
    } catch {
      return null;
    }
  });
  const [needsPinAuth, setNeedsPinAuth] = useState<boolean>(false);
  const [authPin, setAuthPin] = useState<string>('');
  const [authPinError, setAuthPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState<boolean>(false);

  const canManageAudit = useMemo(() => {
    const role = String(user?.role || '').toLowerCase();
    return Boolean(
      user?.is_super_admin ||
      ['superadmin', 'admin', 'owner', 'manager', 'finance_admin'].includes(role)
    );
  }, [user]);

  const handlePinAuthenticate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authPin.trim()) return;
    setVerifyingPin(true);
    setAuthPinError(null);
    try {
      const { data, error: tokErr } = await supabase.rpc('issue_shift_audit_token', {
        p_pin: authPin.trim(),
        p_restaurant_id: restaurantId,
        p_email: null
      });
      if (tokErr || !data?.token) {
        setAuthPinError(tokErr?.message || 'Invalid manager PIN.');
        return;
      }
      if (!data.is_manager) {
        setAuthPinError('Access denied: manager or administrator PIN required.');
        return;
      }
      try {
        window.sessionStorage.setItem('@flow_admin_audit_token', data.token);
      } catch {}
      setAdminToken(data.token);
      setNeedsPinAuth(false);
      setAuthPin('');
    } catch (err: any) {
      setAuthPinError(err?.message || 'Authentication failed.');
    } finally {
      setVerifyingPin(false);
    }
  };

  useEffect(() => {
    if (activeConcept === 'NEO') setConceptFilter('NEO');
    else if (activeConcept === 'OVRLOAD') setConceptFilter('OVRLOAD');
    else if (activeConcept === 'WICKD') setConceptFilter('CINN');
    else setConceptFilter('ALL');
  }, [activeConcept]);

  const loadThreshold = async (tokenOverride?: string | null) => {
    try {
      const tok = tokenOverride !== undefined ? tokenOverride : adminToken;
      const { data, error: tErr } = await supabase.rpc('get_shift_closing_audit_threshold', {
        p_auth_token: tok,
        p_restaurant_id: restaurantId,
        p_concept_id: null
      });
      if (!tErr && data != null) {
        setThresholdUsd(Number(data).toFixed(2));
      }
    } catch {}
  };

  const loadSessions = async (tokenOverride?: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const tok = tokenOverride !== undefined ? tokenOverride : adminToken;
      const { data, error: qErr } = await supabase.rpc('admin_list_shift_closing_audits', {
        p_auth_token: tok,
        p_restaurant_id: restaurantId,
        p_date_from: dateFrom || null,
        p_date_to: dateTo || null,
        p_concept_id: null,
        p_status: null
      });
      if (qErr) {
        if (/authentication required|invalid or expired|access denied/i.test(qErr.message)) {
          setNeedsPinAuth(true);
          setSessions([]);
          return;
        }
        throw new Error(qErr.message);
      }
      setNeedsPinAuth(false);
      setSessions(Array.isArray(data) ? (data as AuditSessionRow[]) : []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load shift closing audit records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadThreshold(adminToken);
    loadSessions(adminToken);
  }, [restaurantId, dateFrom, dateTo, adminToken]);

  const handleSaveThreshold = async () => {
    if (!canManageAudit) return;
    const val = parseFloat(thresholdUsd);
    if (Number.isNaN(val) || val < 0) {
      setThresholdMsg('Enter a valid non-negative USD threshold.');
      return;
    }
    setSavingThreshold(true);
    setThresholdMsg(null);
    try {
      const { error: uErr } = await supabase.rpc('update_shift_closing_audit_threshold', {
        p_auth_token: adminToken,
        p_restaurant_id: restaurantId,
        p_threshold_usd: val,
        p_concept_id: null
      });
      if (uErr) throw new Error(uErr.message);
      setThresholdUsd(val.toFixed(2));
      setThresholdMsg(`Saved: $${val.toFixed(2)} USD`);
      setTimeout(() => setThresholdMsg(null), 3500);
    } catch (err: any) {
      setThresholdMsg(err?.message || 'Failed to update threshold.');
    } finally {
      setSavingThreshold(false);
    }
  };

  const openSessionDetail = async (row: AuditSessionRow) => {
    setSelectedSession(row);
    setReviewNotes(row.review_notes || '');
    setShowRawEvents(false);
    setLoadingDetail(true);
    try {
      const { data, error: dErr } = await supabase.rpc('admin_get_shift_closing_audit_detail', {
        p_auth_token: adminToken,
        p_session_id: row.id
      });
      if (dErr) throw new Error(dErr.message);
      setDetailSnapshots((data?.snapshots || []) as AuditSnapshotRow[]);
      setDetailEvents((data?.events || []) as AuditEventRow[]);
    } catch (err) {
      console.error('Failed to load audit session detail:', err);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleMarkReviewed = async () => {
    if (!selectedSession || !canManageAudit) return;
    setSubmittingReview(true);
    try {
      const { error: revErr } = await supabase.rpc('review_shift_closing_audit_session', {
        p_auth_token: adminToken,
        p_session_id: selectedSession.id,
        p_review_notes: reviewNotes.trim() || null
      });
      if (revErr) throw new Error(revErr.message);
      await loadSessions(adminToken);
      setSelectedSession((prev) =>
        prev ? { ...prev, audit_status: 'reviewed', review_notes: reviewNotes.trim() || null, reviewed_by_name: user?.name } : null
      );
    } catch (err: any) {
      alert(err?.message || 'Failed to mark session as reviewed.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const filteredSessions = useMemo(() => {
    const minDisc = minDiscrepancy.trim() !== '' ? parseFloat(minDiscrepancy) : null;
    const cashierQ = cashierFilter.trim().toLowerCase();

    return sessions.filter((s) => {
      const badge = formatConceptBadge(s.concept_id, s.concept_code).label;
      if (conceptFilter !== 'ALL') {
        if (conceptFilter === 'NEO' && badge !== 'NÉO') return false;
        if (conceptFilter === 'OVRLOAD' && badge !== 'OVRLOAD') return false;
        if (conceptFilter === 'CINN' && badge !== 'CINN') return false;
      }
      if (cashierQ && !String(s.cashier_name || '').toLowerCase().includes(cashierQ)) return false;
      if (statusFilter !== 'all' && s.audit_status !== statusFilter) return false;
      if (minDisc != null && !Number.isNaN(minDisc)) {
        const maxAbs = Math.max(
          Math.abs(Number(s.initial_discrepancy_usd || 0)),
          Math.abs(Number(s.final_discrepancy_usd || 0))
        );
        if (maxAbs < minDisc) return false;
      }
      return true;
    });
  }, [sessions, conceptFilter, cashierFilter, statusFilter, minDiscrepancy]);

  const kpis = useMemo(() => {
    const total = filteredSessions.length;
    const flagged = filteredSessions.filter((s) => s.audit_status === 'flagged').length;
    const reviewed = filteredSessions.filter((s) => s.audit_status === 'reviewed').length;
    const totalAdjustment = filteredSessions.reduce((sum, s) => sum + Math.abs(Number(s.cash_adjustment_usd || 0)), 0);
    return { total, flagged, reviewed, totalAdjustment };
  }, [filteredSessions]);

  const visibleEvents = useMemo(() => {
    if (showRawEvents) return detailEvents;
    return detailEvents.filter(
      (e) =>
        e.is_meaningful_correction ||
        ['popup_opened', 'popup_reopened', 'stage1_snapshot_submitted', 'discrepancy_revealed', 'session_abandoned', 'close_attempt', 'close_succeeded'].includes(e.event_type)
    );
  }, [detailEvents, showRawEvents]);

  return (
    <div className="p-6 max-w-[1600px] mx-auto space-y-5">
      {/* Header & Configurable Threshold */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shadow-xs">
            <ShieldAlert size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">Shift Closing Audit</h1>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                Discrepancy Control
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 font-medium">
              Review blind initial declarations, post-reveal reconciliation adjustments, and flagged sessions across NÉO, OVRLOAD, and CINN.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canManageAudit && (
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2">
              <Sliders size={15} className="text-slate-500" />
              <span className="text-xs font-bold text-slate-700">Audit Threshold ($ USD):</span>
              <input
                type="number"
                step="0.50"
                min="0"
                value={thresholdUsd}
                onChange={(e) => setThresholdUsd(e.target.value)}
                className="w-20 px-2 py-1 border border-slate-300 rounded-lg text-xs font-mono font-black text-slate-900 bg-white"
              />
              <button
                type="button"
                disabled={savingThreshold}
                onClick={handleSaveThreshold}
                className="px-3 py-1 bg-[#1e5c4f] hover:bg-[#16473D] text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Save size={12} />
                <span>{savingThreshold ? 'Saving...' : 'Save'}</span>
              </button>
              {thresholdMsg && <span className="text-[11px] font-bold text-emerald-700">{thresholdMsg}</span>}
            </div>
          )}

          <button
            type="button"
            onClick={() => loadSessions()}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {needsPinAuth && (
        <form onSubmit={handlePinAuthenticate} className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-amber-900">
            <ShieldAlert size={18} className="shrink-0 text-amber-700" />
            <div className="text-xs">
              <strong className="font-black block">Manager Authentication Required</strong>
              <span>Enter your Manager/Admin PIN to obtain a server-verified audit access token.</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={authPin}
              onChange={(e) => setAuthPin(e.target.value)}
              placeholder="Manager PIN..."
              className="px-3 py-1.5 border border-amber-300 rounded-xl text-xs font-mono font-bold bg-white text-slate-900 w-36"
              required
            />
            <button
              type="submit"
              disabled={verifyingPin}
              className="px-4 py-1.5 bg-[#1e5c4f] hover:bg-[#16473D] text-white rounded-xl text-xs font-black cursor-pointer disabled:opacity-50"
            >
              {verifyingPin ? 'Verifying...' : 'Unlock Audit'}
            </button>
            {authPinError && <span className="text-xs font-bold text-rose-700">{authPinError}</span>}
          </div>
        </form>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Audited Shifts</span>
          <div className="text-2xl font-black text-slate-900 mt-1">{kpis.total}</div>
        </div>
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">Flagged for Review</span>
          <div className="text-2xl font-black text-rose-800 mt-1">{kpis.flagged}</div>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Reviewed by Management</span>
          <div className="text-2xl font-black text-emerald-800 mt-1">{kpis.reviewed}</div>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Cumulative Cash Adjustments</span>
          <div className="text-2xl font-black text-amber-900 font-mono mt-1">${kpis.totalAdjustment.toFixed(2)}</div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">From Date</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">To Date</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Concept</label>
          <select
            value={conceptFilter}
            onChange={(e) => setConceptFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 bg-white"
          >
            <option value="ALL">All Concepts (Consolidated)</option>
            <option value="NEO">NÉO</option>
            <option value="OVRLOAD">OVRLOAD</option>
            <option value="CINN">CINN</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Cashier</label>
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
            <input
              type="text"
              value={cashierFilter}
              onChange={(e) => setCashierFilter(e.target.value)}
              placeholder="Filter cashier..."
              className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 w-40"
            />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Min |Discrepancy| ($)</label>
          <input
            type="number"
            step="0.50"
            min="0"
            value={minDiscrepancy}
            onChange={(e) => setMinDiscrepancy(e.target.value)}
            placeholder="e.g. 2.00"
            className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-800 w-28"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Review Status</label>
          <select
            value={statusFilter}
            onChange={(e: any) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="flagged">Flagged</option>
            <option value="reviewed">Reviewed</option>
            <option value="normal">Normal</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs font-bold flex items-center gap-2">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Main Audit Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black uppercase tracking-wider text-slate-600">
                <th className="py-3 px-3">Date</th>
                <th className="py-3 px-3">Concept</th>
                <th className="py-3 px-3">Cashier</th>
                <th className="py-3 px-3 text-right">Expected Cash</th>
                <th className="py-3 px-3 text-right">Initial Declared</th>
                <th className="py-3 px-3 text-right">Initial Discrepancy</th>
                <th className="py-3 px-3 text-right">Final Declared</th>
                <th className="py-3 px-3 text-right">Final Discrepancy</th>
                <th className="py-3 px-3 text-right">Cash Adjustment</th>
                <th className="py-3 px-3 text-center">Recon Attempts</th>
                <th className="py-3 px-3 text-center">Abandoned</th>
                <th className="py-3 px-3 text-center">Audit Status</th>
                <th className="py-3 px-3 text-right">Trail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center text-slate-400 font-semibold">
                    Loading shift closing audit records...
                  </td>
                </tr>
              ) : filteredSessions.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center text-slate-400 font-semibold">
                    No shift closing audit sessions match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredSessions.map((row) => {
                  const concept = formatConceptBadge(row.concept_id, row.concept_code);
                  const adj = Number(row.cash_adjustment_usd || 0);
                  const initDisc = Number(row.initial_discrepancy_usd || 0);
                  const finalDisc = Number(row.final_discrepancy_usd || 0);

                  return (
                    <tr
                      key={row.id}
                      onClick={() => openSessionDetail(row)}
                      className={`hover:bg-slate-50/90 transition cursor-pointer ${
                        row.audit_status === 'flagged' ? 'bg-rose-50/30' : ''
                      }`}
                    >
                      <td className="py-3 px-3 font-mono font-bold text-slate-800 whitespace-nowrap">
                        <div>{row.shift_date || row.created_at?.split('T')[0]}</div>
                        <div className="text-[10px] text-slate-400 font-sans">
                          {row.shift_label || 'SHIFT'} • {row.branch_name || 'Branch'}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase ${concept.colorClass}`}>
                          {concept.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-bold text-slate-900">{row.cashier_name}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-700">
                        {formatUsd(row.final_expected_cash_usd ?? row.initial_expected_cash_usd)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-800">
                        {formatUsd(row.initial_declared_total_usd)}
                      </td>
                      <td className={`py-3 px-3 text-right font-mono font-black ${
                        Math.abs(initDisc) > Number(row.configured_threshold_usd || 2)
                          ? 'text-rose-700'
                          : 'text-slate-700'
                      }`}>
                        {formatSignedUsd(row.initial_discrepancy_usd)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                        {formatUsd(row.final_declared_total_usd)}
                      </td>
                      <td className={`py-3 px-3 text-right font-mono font-bold ${
                        Math.abs(finalDisc) > Number(row.configured_threshold_usd || 2)
                          ? 'text-rose-700'
                          : 'text-emerald-700'
                      }`}>
                        {formatSignedUsd(row.final_discrepancy_usd)}
                      </td>
                      <td className={`py-3 px-3 text-right font-mono font-black ${
                        Math.abs(adj) > 0.01 ? 'text-amber-700' : 'text-slate-400'
                      }`}>
                        {row.cash_adjustment_usd != null ? formatSignedUsd(row.cash_adjustment_usd) : '—'}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-700">
                        {row.reconciliation_attempts}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-700">
                        {row.abandoned_attempts > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">
                            {row.abandoned_attempts}
                          </span>
                        ) : (
                          '0'
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {row.audit_status === 'flagged' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-black uppercase">
                            <AlertTriangle size={11} /> Flagged
                          </span>
                        ) : row.audit_status === 'reviewed' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200 text-[10px] font-black uppercase">
                            <CheckCircle2 size={11} /> Reviewed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black uppercase">
                            <ShieldCheck size={11} /> Normal
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openSessionDetail(row);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] cursor-pointer"
                        >
                          <Eye size={12} /> Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Chronological Audit Trail Drill-Down Modal */}
      {selectedSession && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-black text-slate-900">
                    Shift Closing Audit Trail — {selectedSession.cashier_name}
                  </h2>
                  <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase ${formatConceptBadge(selectedSession.concept_id, selectedSession.concept_code).colorClass}`}>
                    {formatConceptBadge(selectedSession.concept_id, selectedSession.concept_code).label}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Date: {selectedSession.shift_date} • Shift: {selectedSession.shift_label} • Branch: {selectedSession.branch_name || 'N/A'} • Threshold: ${Number(selectedSession.configured_threshold_usd || 2).toFixed(2)} USD
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSession(null)}
                className="w-9 h-9 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Suspicious Flags (for management review — never automatically classified as theft) */}
              {selectedSession.suspicious_flags && selectedSession.suspicious_flags.length > 0 && (
                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-amber-900 font-black text-xs uppercase tracking-wider">
                    <AlertTriangle size={15} className="text-amber-700" />
                    <span>Flagged for Management Review ({selectedSession.suspicious_flags.length})</span>
                  </div>
                  <div className="space-y-1.5">
                    {selectedSession.suspicious_flags.map((f, idx) => (
                      <div key={idx} className="bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs">
                        <span className="font-black text-slate-900">{f.label}:</span>{' '}
                        <span className="text-slate-700">{f.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Initial vs Final Declaration Snapshots */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(['initial', 'final'] as const).map((stage) => {
                  const snap = detailSnapshots.find((s) => s.snapshot_stage === stage);
                  return (
                    <div key={stage} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                          {stage === 'initial' ? 'Stage 1 — Immutable Initial Declaration' : 'Stage 2 — Final Closing Declaration'}
                        </span>
                        {snap && (
                          <span className="text-[10px] font-mono text-slate-500">
                            {new Date(snap.declaration_timestamp).toLocaleTimeString()}
                          </span>
                        )}
                      </div>
                      {snap ? (
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div><span className="text-slate-500">Expected:</span> <strong className="font-mono">{formatUsd(snap.expected_cash_usd)}</strong></div>
                          <div><span className="text-slate-500">Declared Total:</span> <strong className="font-mono">{formatUsd(snap.declared_total_usd)}</strong></div>
                          <div><span className="text-slate-500">Declared USD/LBP:</span> <strong className="font-mono">${Number(snap.declared_cash_usd).toFixed(2)} / {Number(snap.declared_cash_lbp).toLocaleString()}</strong></div>
                          <div>
                            <span className="text-slate-500">Discrepancy:</span>{' '}
                            <strong className={`font-mono ${Math.abs(snap.discrepancy_usd) > Number(selectedSession.configured_threshold_usd || 2) ? 'text-rose-700' : 'text-emerald-700'}`}>
                              {formatSignedUsd(snap.discrepancy_usd)}
                            </strong>
                          </div>
                          <div><span className="text-slate-500">Credit Card:</span> <strong className="font-mono">${Number(snap.credit_card_usd).toFixed(2)}</strong></div>
                          <div><span className="text-slate-500">Supplier Payouts:</span> <strong className="font-mono">${Number(snap.supplier_payments_usd).toFixed(2)}</strong></div>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400 italic">Snapshot not recorded yet.</div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Chronological Audit Timeline */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-slate-900">
                    Chronological Audit Trail ({visibleEvents.length} events shown / {detailEvents.length} total)
                  </h3>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showRawEvents}
                      onChange={(e) => setShowRawEvents(e.target.checked)}
                      className="rounded"
                    />
                    <span>Show raw numerical keystrokes &amp; all events</span>
                  </label>
                </div>

                {loadingDetail ? (
                  <div className="p-8 text-center text-xs text-slate-400 font-semibold">Loading chronological events...</div>
                ) : visibleEvents.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                    No detailed event history retained for this shift (within discrepancy tolerance; initial and final snapshots preserved).
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500">
                        <tr>
                          <th className="py-2 px-3">#</th>
                          <th className="py-2 px-3">Server Time</th>
                          <th className="py-2 px-3">Action / Event</th>
                          <th className="py-2 px-3">Field</th>
                          <th className="py-2 px-3">Previous → New</th>
                          <th className="py-2 px-3 text-right">Impact</th>
                          <th className="py-2 px-3 text-right">Discrepancy</th>
                          <th className="py-2 px-3">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleEvents.map((ev) => (
                          <tr key={ev.id} className={ev.is_meaningful_correction ? 'bg-amber-50/40' : ''}>
                            <td className="py-2 px-3 font-mono text-slate-400">{ev.seq_no}</td>
                            <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                              {new Date(ev.server_timestamp).toLocaleTimeString()}
                            </td>
                            <td className="py-2 px-3 font-bold text-slate-900">{ev.event_type}</td>
                            <td className="py-2 px-3 font-mono text-slate-600">{ev.field_name || '—'}</td>
                            <td className="py-2 px-3 font-mono text-slate-800">
                              {ev.previous_value != null || ev.new_value != null
                                ? `${ev.previous_value ?? '∅'} → ${ev.new_value ?? '∅'}`
                                : '—'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-slate-800">
                              {ev.financial_impact_usd != null ? formatSignedUsd(ev.financial_impact_usd) : '—'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-slate-800">
                              {ev.discrepancy_after_usd != null ? formatSignedUsd(ev.discrepancy_after_usd) : '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">{ev.correction_reason || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Management Review Section */}
              {canManageAudit && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-700">Management Review</span>
                    {selectedSession.reviewed_by_name && (
                      <span className="text-xs text-emerald-700 font-bold">
                        Reviewed by {selectedSession.reviewed_by_name}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      placeholder="Enter management review notes (e.g. verified recount with cashier, legitimate supplier invoice update)..."
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-900 bg-white"
                    />
                    <button
                      type="button"
                      disabled={submittingReview}
                      onClick={handleMarkReviewed}
                      className="px-4 py-2 bg-[#1e5c4f] hover:bg-[#16473D] text-white rounded-xl text-xs font-black cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {submittingReview ? 'Saving...' : 'Mark as Reviewed'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
