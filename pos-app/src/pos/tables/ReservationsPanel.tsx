import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  Users,
  Phone,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  MapPin,
  Cake,
  Cigarette,
  Baby,
  CheckCircle2,
  XCircle,
  Edit3,
  UtensilsCrossed,
  AlertCircle,
  UserCheck
} from 'lucide-react';
import type {
  BranchCapacity,
  FloorArea,
  PosReservation,
  PosTable,
  ReservationStatus
} from './types';
import {
  assignTableToReservation,
  formatReservationTime,
  getLocalDateString,
  seatReservation,
  updateReservationFields
} from './reservationService';

interface ReservationsPanelProps {
  reservations: PosReservation[];
  loading: boolean;
  selectedDate: string;
  onDateChange: (date: string) => void;
  onRefresh: () => void;
  branchCapacity: BranchCapacity;
  branchId: string;
  branchName: string;
  restaurantId: string;
  externalBranchId?: string;
  cashierName: string;
  shiftOpen: boolean;
  onOpenShift?: () => void;
  areas: FloorArea[];
  tables: PosTable[];
  onAddNew: () => void;
  onEdit: (res: PosReservation) => void;
  onReservationMutated: () => void;
  onSeated?: (result: {
    orderId: number | null;
    tableCode: string;
    sessionId?: string;
    guestCount: number;
    waiterName: string;
    tableId?: string;
  }) => void;
  canCreate?: boolean;
  canManage?: boolean;
  canSeat?: boolean;
  canCancel?: boolean;
}

const STATUS_FILTERS: Array<{ label: string; value: 'All' | ReservationStatus }> = [
  { label: 'All', value: 'All' },
  { label: 'Pending', value: 'Pending' },
  { label: 'Confirmed', value: 'Confirmed' },
  { label: 'Seated', value: 'Seated' },
  { label: 'Waiting List', value: 'Waiting List' },
  { label: 'Completed', value: 'Completed' },
  { label: 'Cancelled', value: 'Cancelled' },
  { label: 'No-Show', value: 'No-Show' }
];

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'Confirmed':
      return 'bg-emerald-100 text-emerald-900 border-emerald-300';
    case 'Pending':
      return 'bg-amber-100 text-amber-900 border-amber-300';
    case 'Seated':
      return 'bg-sky-100 text-sky-900 border-sky-300';
    case 'Completed':
      return 'bg-slate-200 text-slate-700 border-slate-300';
    case 'Waiting List':
      return 'bg-purple-100 text-purple-900 border-purple-300';
    case 'Cancelled':
    case 'No-Show':
      return 'bg-rose-100 text-rose-800 border-rose-300';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export const ReservationsPanel: React.FC<ReservationsPanelProps> = ({
  reservations,
  loading,
  selectedDate,
  onDateChange,
  onRefresh,
  branchCapacity,
  branchId,
  branchName,
  restaurantId,
  externalBranchId,
  cashierName,
  shiftOpen,
  onOpenShift,
  areas,
  tables,
  onAddNew,
  onEdit,
  onReservationMutated,
  onSeated,
  canCreate = true,
  canManage = true,
  canSeat = true,
  canCancel = true
}) => {
  const [statusFilter, setStatusFilter] = useState<'All' | ReservationStatus>('All');
  const [searchText, setSearchText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [waitlistBanner, setWaitlistBanner] = useState<string | null>(null);

  // Table picker modal for Seating or Assigning a table
  const [seatTarget, setSeatTarget] = useState<{ mode: 'seat' | 'assign'; reservation: PosReservation } | null>(null);
  const [customTableCode, setCustomTableCode] = useState('');

  const todayStr = getLocalDateString(new Date());
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowStr = getLocalDateString(tomorrowDate);

  const metrics = useMemo(() => {
    const active = reservations.filter(
      r => !r.is_deleted && !['Cancelled', 'No-Show', 'Waiting List', 'Deleted'].includes(r.status)
    );
    const usedTables = active.reduce((sum, r) => sum + (Number(r.table_count) || 1), 0);
    const usedChairs = active.reduce((sum, r) => sum + (Number(r.guest_count) || 2), 0);
    const waitlistCount = reservations.filter(r => r.status === 'Waiting List').length;
    const remainingTables = branchCapacity.total_tables > 0 ? Math.max(0, branchCapacity.total_tables - usedTables) : null;
    return { activeCount: active.length, usedTables, usedChairs, waitlistCount, remainingTables };
  }, [reservations, branchCapacity]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return reservations.filter(r => {
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (!q) return true;
      const name = String(r.clients?.name || '').toLowerCase();
      const phone = String(r.clients?.phone || '').toLowerCase();
      const tbl = String(r.assigned_table_code || '').toLowerCase();
      const comments = String(r.comments || '').toLowerCase();
      return name.includes(q) || phone.includes(q) || tbl.includes(q) || comments.includes(q);
    });
  }, [reservations, statusFilter, searchText]);

  const handleQuickStatus = async (res: PosReservation, nextStatus: ReservationStatus) => {
    setBusyId(res.id);
    const updates: Record<string, any> = { status: nextStatus };
    if (nextStatus === 'Cancelled') {
      updates.cancel_reason = `Cancelled from POS by ${cashierName || 'Staff'}`;
    }
    const result = await updateReservationFields(res.id, updates);
    setBusyId(null);
    if (!result.success) {
      alert(`Failed to update status: ${result.error}`);
      return;
    }
    if (nextStatus === 'Cancelled' && metrics.waitlistCount > 0) {
      setWaitlistBanner(`Spot opened! ${metrics.waitlistCount} guest(s) on the Waiting List for ${selectedDate}.`);
    }
    onReservationMutated();
  };

  const handleToggleCall = async (res: PosReservation) => {
    setBusyId(res.id);
    await updateReservationFields(res.id, { confirmation_call: !res.confirmation_call });
    setBusyId(null);
    onReservationMutated();
  };

  const handleConfirmTableAction = async (table: PosTable | null, manualCode?: string) => {
    if (!seatTarget) return;
    const { mode, reservation } = seatTarget;
    setBusyId(reservation.id);

    if (mode === 'assign') {
      const res = await assignTableToReservation(reservation.id, table);
      setBusyId(null);
      if (!res.success) {
        alert(res.error || 'Failed to assign table.');
        return;
      }
      setSeatTarget(null);
      onReservationMutated();
      return;
    }

    // Mode === 'seat'
    const codeToUse = table?.table_code || manualCode?.trim() || reservation.assigned_table_code || '';
    if (!codeToUse) {
      setBusyId(null);
      alert('Select a table or enter a table number.');
      return;
    }

    const seated = await seatReservation({
      reservation,
      tableCode: codeToUse,
      tableId: table?.id || reservation.assigned_table_id,
      branchId,
      restaurantId,
      externalBranchId,
      waiterName: cashierName || 'Staff',
      operatorName: cashierName || 'Staff'
    });

    setBusyId(null);
    if (!seated.success) {
      alert(seated.error || 'Failed to seat guest.');
      return;
    }

    setSeatTarget(null);
    setCustomTableCode('');
    onReservationMutated();
    if (onSeated && seated.tableCode) {
      onSeated({
        orderId: seated.orderId ?? null,
        tableCode: seated.tableCode,
        sessionId: seated.sessionId,
        guestCount: Number(reservation.guest_count) || 2,
        waiterName: cashierName || 'Staff',
        tableId: seated.tableId
      });
    }
  };

  return (
    <div className="w-full flex-1 flex flex-col min-h-0 bg-[#E2E6E1]">
      {/* Top Toolbar */}
      <div className="px-3 py-2.5 bg-[#F5F6F4] border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onDateChange(todayStr)}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
              selectedDate === todayStr
                ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => onDateChange(tomorrowStr)}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
              selectedDate === tomorrowStr
                ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Tomorrow
          </button>
          <div className="relative flex items-center">
            <Calendar className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 pointer-events-none" />
            <input
              type="date"
              value={selectedDate}
              onChange={e => onDateChange(e.target.value)}
              style={{ colorScheme: 'light' }}
              className="pl-8 pr-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="p-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 transition cursor-pointer"
            title="Refresh reservations"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              placeholder="Search guest, phone, table..."
              className="pl-8 pr-3 py-1.5 w-48 sm:w-56 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={onAddNew}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black flex items-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Booking</span>
            </button>
          )}
        </div>
      </div>

      {/* Capacity & Filter Strip */}
      <div className="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {STATUS_FILTERS.map(f => {
            const count =
              f.value === 'All'
                ? reservations.length
                : reservations.filter(r => r.status === f.value).length;
            const active = statusFilter === f.value;
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => setStatusFilter(f.value)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition flex items-center gap-1 flex-shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>{f.label}</span>
                {count > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Live Branch Capacity Pills */}
        <div className="flex items-center gap-2 text-[11px] font-black flex-shrink-0">
          <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200">
            {metrics.activeCount} Bookings • {metrics.usedChairs} Guests
          </span>
          {metrics.remainingTables !== null && (
            <span
              className={`px-2 py-0.5 rounded-lg border ${
                metrics.remainingTables === 0
                  ? 'bg-rose-100 text-rose-800 border-rose-300'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {metrics.remainingTables === 0
                ? 'BRANCH FULL'
                : `${metrics.remainingTables}/${branchCapacity.total_tables} Tables Left`}
            </span>
          )}
          {metrics.waitlistCount > 0 && (
            <span className="px-2 py-0.5 rounded-lg bg-purple-100 text-purple-900 border border-purple-300">
              {metrics.waitlistCount} Waitlist
            </span>
          )}
        </div>
      </div>

      {/* Waitlist Notification Banner */}
      {waitlistBanner && (
        <div className="mx-3 mt-2 px-3 py-2 rounded-xl bg-purple-50 border border-purple-300 text-purple-900 text-xs font-black flex items-center justify-between flex-shrink-0">
          <span className="flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-purple-700" />
            <span>{waitlistBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('Waiting List');
              setWaitlistBanner(null);
            }}
            className="px-2.5 py-1 rounded-lg bg-purple-700 text-white text-[11px] font-black cursor-pointer"
          >
            View Waitlist
          </button>
        </div>
      )}

      {/* Reservations List */}
      <div className="flex-1 overflow-y-auto p-3">
        {loading && reservations.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 text-xs font-bold gap-2">
            <RefreshCw className="w-6 h-6 animate-spin text-emerald-700" />
            <span>Loading reservations for {selectedDate}...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-8 max-w-md mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-3xl mb-3 shadow-xs">
              📅
            </div>
            <h3 className="text-sm font-black text-slate-800">No Reservations Found</h3>
            <p className="text-xs text-slate-500 mt-1">
              {reservations.length === 0
                ? `No table bookings scheduled for ${selectedDate}.`
                : 'No reservations match your active filter or search.'}
            </p>
            {canCreate && (
              <button
                type="button"
                onClick={onAddNew}
                className="mt-4 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create Reservation</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 max-w-7xl mx-auto">
            {filtered.map(res => {
              const isBusy = busyId === res.id;
              const guestName = res.clients?.name || 'Walk-in / Unknown Guest';
              const guestPhone = res.clients?.phone || '';
              const canSeatThis =
                canSeat && (res.status === 'Pending' || res.status === 'Confirmed' || res.status === 'Waiting List');

              return (
                <div
                  key={res.id}
                  className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs hover:shadow-md transition flex flex-col justify-between gap-2.5"
                >
                  {/* Top Row: Time + Guest + Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-center flex-shrink-0 min-w-[64px]">
                        <div className="text-sm font-black leading-none flex items-center justify-center gap-1">
                          <Clock className="w-3 h-3 text-emerald-400" />
                          <span>{formatReservationTime(res.reservation_time)}</span>
                        </div>
                        <div className="text-[10px] font-bold text-slate-300 mt-1 flex items-center justify-center gap-0.5">
                          <Users className="w-2.5 h-2.5" />
                          <span>{res.guest_count}p</span>
                        </div>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-black text-slate-900 truncate">{guestName}</span>
                          {res.source && (
                            <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                              {res.source}
                            </span>
                          )}
                        </div>
                        {guestPhone && (
                          <div className="text-xs font-semibold text-slate-600 flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>{guestPhone}</span>
                          </div>
                        )}
                        <div className="flex items-center gap-2 flex-wrap mt-1 text-[11px] font-bold text-slate-600">
                          <span className="flex items-center gap-0.5">
                            <MapPin className="w-3 h-3 text-emerald-700" />
                            {res.area || 'Inside'}
                          </span>
                          <span>• {res.table_count || 1} tbl</span>
                          {res.assigned_table_code && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 font-black">
                              Table {res.assigned_table_code}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-black border flex-shrink-0 ${statusBadgeClass(
                        res.status
                      )}`}
                    >
                      {res.status}
                    </span>
                  </div>

                  {/* Special Requests / Badges */}
                  {(res.is_birthday || res.is_smoking || res.baby_chairs > 0 || res.confirmation_call || res.comments) && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                      {res.is_birthday && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-pink-50 text-pink-800 border border-pink-200 text-[10px] font-black">
                          <Cake className="w-3 h-3" /> Birthday
                        </span>
                      )}
                      {res.is_smoking && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-black">
                          <Cigarette className="w-3 h-3" /> Smoking
                        </span>
                      )}
                      {res.baby_chairs > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-black">
                          <Baby className="w-3 h-3" /> {res.baby_chairs} Baby Chair{res.baby_chairs > 1 ? 's' : ''}
                        </span>
                      )}
                      {res.confirmation_call && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-black">
                          <PhoneCall className="w-3 h-3" /> Call Confirmed
                        </span>
                      )}
                      {res.comments && (
                        <span className="text-[11px] font-medium text-slate-600 italic truncate max-w-full">
                          "{res.comments}"
                        </span>
                      )}
                    </div>
                  )}

                  {/* Action Bar */}
                  <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {canSeatThis && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            if (!shiftOpen) {
                              onOpenShift?.();
                              return;
                            }
                            setCustomTableCode(res.assigned_table_code || '');
                            setSeatTarget({ mode: 'seat', reservation: res });
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 shadow-xs active:scale-95 transition cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Seat Guest</span>
                        </button>
                      )}

                      {canManage && res.status === 'Pending' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickStatus(res, 'Confirmed')}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-black flex items-center gap-1 transition cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Confirm</span>
                        </button>
                      )}

                      {canManage && ['Pending', 'Confirmed'].includes(res.status) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setSeatTarget({ mode: 'assign', reservation: res })}
                          className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-black flex items-center gap-1 transition cursor-pointer"
                        >
                          <UtensilsCrossed className="w-3.5 h-3.5" />
                          <span>{res.assigned_table_code ? `T-${res.assigned_table_code}` : 'Assign Table'}</span>
                        </button>
                      )}

                      {canManage && ['Pending', 'Confirmed'].includes(res.status) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleCall(res)}
                          className={`px-2 py-1.5 rounded-xl border text-xs font-black transition cursor-pointer ${
                            res.confirmation_call
                              ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                          title="Toggle Confirmation Call"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {canManage && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onEdit(res)}
                          className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                          title="Edit reservation"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canCancel && ['Pending', 'Confirmed', 'Waiting List'].includes(res.status) && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickStatus(res, 'No-Show')}
                            className="px-2 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-600 text-[11px] font-black transition cursor-pointer"
                            title="Mark No-Show"
                          >
                            No-Show
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickStatus(res, 'Cancelled')}
                            className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 transition cursor-pointer"
                            title="Cancel reservation"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Seat Guest / Assign Table Modal */}
      {seatTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#F5F6F4] border-b border-slate-200 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">
                  {seatTarget.mode === 'seat' ? 'Seat Reservation' : 'Assign Floor Table'}
                </h4>
                <p className="text-xs font-semibold text-slate-600">
                  {seatTarget.reservation.clients?.name || 'Guest'} • {seatTarget.reservation.guest_count} guests •{' '}
                  {formatReservationTime(seatTarget.reservation.reservation_time)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSeatTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              {seatTarget.mode === 'seat' && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Or type table number (e.g. 12)..."
                    value={customTableCode}
                    onChange={e => setCustomTableCode(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm font-black focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={!customTableCode.trim() || busyId === seatTarget.reservation.id}
                    onClick={() => {
                      const matched = tables.find(
                        t => t.table_code.trim().toUpperCase() === customTableCode.trim().toUpperCase()
                      );
                      handleConfirmTableAction(matched || null, customTableCode);
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
                  >
                    Seat Now
                  </button>
                </div>
              )}

              {seatTarget.mode === 'assign' && seatTarget.reservation.assigned_table_id && (
                <button
                  type="button"
                  onClick={() => handleConfirmTableAction(null)}
                  className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black cursor-pointer"
                >
                  Clear Assigned Table (Leave Unassigned)
                </button>
              )}

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {tables.map(t => {
                  const isBusyTable =
                    t.status === 'occupied' || t.status === 'bill_requested' || t.status === 'open';
                  const isAssignedHere = seatTarget.reservation.assigned_table_id === t.id;
                  const areaObj = areas.find(a => a.id === t.floor_area_id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={seatTarget.mode === 'seat' && isBusyTable}
                      onClick={() => handleConfirmTableAction(t)}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        isAssignedHere
                          ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-300'
                          : isBusyTable && seatTarget.mode === 'seat'
                          ? 'bg-slate-100 border-slate-200 opacity-50 cursor-not-allowed'
                          : 'bg-white border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/40'
                      }`}
                    >
                      <div className="text-sm font-black text-slate-900">T-{t.table_code}</div>
                      <div className="text-[10px] font-bold text-slate-500">
                        {t.capacity} seats{areaObj ? ` • ${areaObj.name}` : ''}
                      </div>
                      {isBusyTable && (
                        <div className="text-[9px] font-black uppercase text-rose-600 mt-0.5">Occupied</div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
