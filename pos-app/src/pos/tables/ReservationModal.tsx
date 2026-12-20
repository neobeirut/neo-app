import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  UserPlus,
  Users,
  Calendar,
  Clock,
  MapPin,
  Cake,
  Cigarette,
  Baby,
  Phone,
  PhoneCall,
  AlertTriangle,
  Trash2,
  Check,
  UtensilsCrossed
} from 'lucide-react';
import type {
  BranchCapacity,
  FloorArea,
  PosReservation,
  PosTable,
  ReservationClient,
  ReservationStatus
} from './types';
import {
  createReservationClient,
  findConflictingReservations,
  formatReservationTime,
  getLocalDateString,
  saveReservation,
  searchReservationClients,
  softDeleteReservation
} from './reservationService';

interface ReservationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (meta?: { status: ReservationStatus; date: string }) => void;
  editingReservation: PosReservation | null;
  defaultDate: string;
  restaurantId: string;
  branchId: string;
  branchName: string;
  cashierName: string;
  areas: FloorArea[];
  tables: PosTable[];
  existingReservations: PosReservation[];
  branchCapacity: BranchCapacity;
  canManage?: boolean;
  canCancel?: boolean;
  canOverrideCapacity?: boolean;
}

const QUICK_TIMES = [
  '12:00', '12:30', '13:00', '13:30', '14:00',
  '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30', '22:00'
];

export const ReservationModal: React.FC<ReservationModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  editingReservation,
  defaultDate,
  restaurantId,
  branchId,
  branchName,
  cashierName,
  areas,
  tables,
  existingReservations,
  branchCapacity,
  canManage = true,
  canCancel = true,
  canOverrideCapacity = true
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<ReservationClient & { _fromWhatsapp?: boolean }>>([]);
  const [searchingClients, setSearchingClients] = useState(false);
  const [selectedClient, setSelectedClient] = useState<(ReservationClient & { _fromWhatsapp?: boolean }) | null>(null);
  const [isNewClient, setIsNewClient] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');

  const [reservationDate, setReservationDate] = useState(defaultDate || getLocalDateString());
  const [reservationTime, setReservationTime] = useState('19:30');
  const [area, setArea] = useState('Inside');
  const [guestCount, setGuestCount] = useState(2);
  const [tableCount, setTableCount] = useState(1);
  const [assignedTableId, setAssignedTableId] = useState<string>('');
  const [isSmoking, setIsSmoking] = useState(false);
  const [babyChairs, setBabyChairs] = useState(0);
  const [isBirthday, setIsBirthday] = useState(false);
  const [confirmationCall, setConfirmationCall] = useState(false);
  const [comments, setComments] = useState('');
  const [status, setStatus] = useState<ReservationStatus>('Confirmed');
  const [cancelReason, setCancelReason] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [capacityWarning, setCapacityWarning] = useState<{
    usedTables: number;
    totalTables: number;
    usedChairs: number;
    totalChairs: number;
  } | null>(null);

  const areaOptions = ['Inside', 'Outside'] as const;

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setCapacityWarning(null);
    setSearchQuery('');
    setSearchResults([]);
    setIsNewClient(false);
    setNewClientName('');
    setNewClientPhone('');

    if (editingReservation) {
      setSelectedClient(editingReservation.clients || null);
      setReservationDate(editingReservation.reservation_date || defaultDate || getLocalDateString());
      setReservationTime(formatReservationTime(editingReservation.reservation_time || '19:30'));
      setArea(editingReservation.area === 'Outside' ? 'Outside' : 'Inside');
      setGuestCount(Number(editingReservation.guest_count) || 2);
      setTableCount(Number(editingReservation.table_count) || 1);
      setAssignedTableId(editingReservation.assigned_table_id || '');
      setIsSmoking(Boolean(editingReservation.is_smoking));
      setBabyChairs(Number(editingReservation.baby_chairs) || 0);
      setIsBirthday(Boolean(editingReservation.is_birthday));
      setConfirmationCall(Boolean(editingReservation.confirmation_call));
      setComments(editingReservation.comments || '');
      setStatus(editingReservation.status || 'Confirmed');
      setCancelReason(editingReservation.cancel_reason || '');
    } else {
      setSelectedClient(null);
      setReservationDate(defaultDate || getLocalDateString());
      setReservationTime('19:30');
      setArea('Inside');
      setGuestCount(2);
      setTableCount(1);
      setAssignedTableId('');
      setIsSmoking(false);
      setBabyChairs(0);
      setIsBirthday(false);
      setConfirmationCall(false);
      setComments('');
      setStatus('Confirmed');
      setCancelReason('');
    }
  }, [isOpen, editingReservation, defaultDate]);

  useEffect(() => {
    if (!isOpen || searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingClients(true);
      const res = await searchReservationClients(restaurantId, searchQuery);
      if (res.success) {
        setSearchResults(res.data);
      }
      setSearchingClients(false);
    }, 250);
    return () => clearTimeout(timer);
  }, [isOpen, searchQuery, restaurantId]);

  const tableConflicts = useMemo(() => {
    if (!assignedTableId) return [];
    return findConflictingReservations(
      existingReservations,
      assignedTableId,
      reservationDate,
      reservationTime,
      editingReservation?.id
    );
  }, [assignedTableId, existingReservations, reservationDate, reservationTime, editingReservation?.id]);

  if (!isOpen) return null;

  const selectedTableObj = tables.find(t => t.id === assignedTableId) || null;

  const executeSave = async (statusOverride?: ReservationStatus) => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      let resolvedClientId = selectedClient?.id;

      if (isNewClient) {
        if (!newClientName.trim() || !newClientPhone.trim()) {
          setErrorMsg('Please enter guest name and phone number.');
          setSubmitting(false);
          return;
        }
        const created = await createReservationClient({
          restaurantId,
          name: newClientName,
          phone: newClientPhone
        });
        if (!created.success || !created.data) {
          setErrorMsg(created.error || 'Could not create guest profile.');
          setSubmitting(false);
          return;
        }
        resolvedClientId = created.data.id;
      } else if (selectedClient?._fromWhatsapp) {
        // Convert WhatsApp contact into a `clients` record seamlessly
        const created = await createReservationClient({
          restaurantId,
          name: selectedClient.name,
          phone: selectedClient.phone
        });
        if (!created.success || !created.data) {
          setErrorMsg(created.error || 'Could not link WhatsApp contact to guest directory.');
          setSubmitting(false);
          return;
        }
        resolvedClientId = created.data.id;
      }

      if (!resolvedClientId) {
        setErrorMsg('Please select an existing guest or create a new guest.');
        setSubmitting(false);
        return;
      }

      const finalStatus = statusOverride || status;
      const saveRes = await saveReservation({
        id: editingReservation?.id,
        restaurant_id: restaurantId,
        client_id: resolvedClientId,
        branch: branchName,
        branch_id: branchId || null,
        reservation_date: reservationDate,
        reservation_time: reservationTime,
        area,
        guest_count: guestCount,
        table_count: tableCount,
        is_smoking: isSmoking,
        baby_chairs: babyChairs,
        is_birthday: isBirthday,
        comments: comments.trim(),
        status: finalStatus,
        cancel_reason: finalStatus === 'Cancelled' ? (cancelReason.trim() || 'Cancelled from POS') : null,
        confirmation_call: confirmationCall,
        assigned_table_id: selectedTableObj ? selectedTableObj.id : null,
        assigned_table_code: selectedTableObj ? selectedTableObj.table_code : null,
        source: editingReservation?.source || 'pos',
        created_by_staff_name: cashierName || 'POS Staff'
      });

      if (!saveRes.success) {
        setErrorMsg(saveRes.error || 'Failed to save reservation.');
        setSubmitting(false);
        return;
      }

      setCapacityWarning(null);
      onSaved({ status: finalStatus, date: reservationDate });
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unexpected error saving reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reservationDate || !reservationTime) {
      setErrorMsg('Date and time are required.');
      return;
    }

    if (['Waiting List', 'Cancelled', 'No-Show', 'Completed'].includes(status)) {
      executeSave();
      return;
    }

    // Capacity check against same-day active reservations
    if (branchCapacity.total_tables > 0 && reservationDate === defaultDate) {
      const active = existingReservations.filter(
        r =>
          !r.is_deleted &&
          !['Cancelled', 'No-Show', 'Waiting List', 'Deleted', 'Completed'].includes(r.status) &&
          (!editingReservation || r.id !== editingReservation.id)
      );
      const usedTables = active.reduce((sum, r) => sum + (Number(r.table_count) || 1), 0) + tableCount;
      const usedChairs = active.reduce((sum, r) => sum + (Number(r.guest_count) || 2), 0) + guestCount;

      if (
        usedTables > branchCapacity.total_tables ||
        (branchCapacity.total_chairs > 0 && usedChairs > branchCapacity.total_chairs)
      ) {
        setCapacityWarning({
          usedTables,
          totalTables: branchCapacity.total_tables,
          usedChairs,
          totalChairs: branchCapacity.total_chairs
        });
        return;
      }
    }

    executeSave();
  };

  const handleDelete = async () => {
    if (!editingReservation) return;
    if (!window.confirm(`Delete reservation for ${editingReservation.clients?.name || 'this guest'}?`)) return;
    setSubmitting(true);
    const res = await softDeleteReservation(editingReservation.id, `Deleted by ${cashierName || 'POS Staff'}`);
    setSubmitting(false);
    if (res.success) {
      onSaved({ status: 'Deleted', date: reservationDate });
      onClose();
    } else {
      setErrorMsg(res.error || 'Failed to delete reservation.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#F5F6F4] border-b border-slate-200 flex items-center justify-between flex-shrink-0">
          <div>
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-700" />
              <span>{editingReservation ? 'Edit Table Reservation' : 'New Table Reservation'}</span>
            </h3>
            <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
              Branch: {branchName} • Synced live with App & Admin
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-200/80 text-slate-600 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Capacity Exceeded Prompt */}
          {capacityWarning && (
            <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-300 space-y-2.5">
              <div className="flex items-start gap-2 text-amber-900">
                <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-black uppercase">Branch Capacity Exceeded</div>
                  <div className="text-xs font-semibold text-amber-800 mt-0.5">
                    Tables: {capacityWarning.usedTables}/{capacityWarning.totalTables}
                    {capacityWarning.totalChairs > 0 && ` • Chairs: ${capacityWarning.usedChairs}/${capacityWarning.totalChairs}`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => executeSave('Waiting List')}
                  className="flex-1 py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black transition cursor-pointer"
                >
                  Add to Waiting List
                </button>
                {canOverrideCapacity && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => executeSave()}
                    className="flex-1 py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black transition cursor-pointer"
                  >
                    Force Book Anyway
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Guest Selection Section */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-emerald-700" />
                <span>Guest</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setIsNewClient(v => !v);
                  if (!isNewClient) setSelectedClient(null);
                }}
                className="text-xs font-black text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{isNewClient ? 'Search Existing Guest' : '+ New Guest'}</span>
              </button>
            </div>

            {isNewClient ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder="Guest Full Name *"
                  value={newClientName}
                  onChange={e => setNewClientName(e.target.value)}
                  className="px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <input
                  type="tel"
                  placeholder="Phone Number (e.g. 03 123 456) *"
                  value={newClientPhone}
                  onChange={e => setNewClientPhone(e.target.value)}
                  className="px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            ) : selectedClient ? (
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <div>
                  <div className="text-sm font-black text-emerald-950">{selectedClient.name}</div>
                  <div className="text-xs font-semibold text-emerald-800">{selectedClient.phone}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedClient(null);
                    setSearchQuery('');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  placeholder="Search by guest name or phone number..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {searchingClients && (
                  <div className="text-[11px] font-semibold text-slate-500 mt-1.5">Searching...</div>
                )}
                {searchResults.length > 0 && (
                  <div className="mt-1.5 max-h-40 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm">
                    {searchResults.map(c => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedClient(c);
                          setSearchQuery('');
                          setSearchResults([]);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-emerald-50 flex items-center justify-between cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-black text-slate-900">{c.name}</div>
                          <div className="text-[11px] font-semibold text-slate-500">{c.phone}</div>
                        </div>
                        {c._fromWhatsapp && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            POS Contact
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
                {!searchingClients && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsNewClient(true);
                      if (/^\+?\d[\d\s-]+$/.test(searchQuery.trim())) {
                        setNewClientPhone(searchQuery.trim());
                      } else {
                        setNewClientName(searchQuery.trim());
                      }
                    }}
                    className="mt-1.5 w-full py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-black text-emerald-800 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Create New Guest "{searchQuery.trim()}"</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-black text-slate-700 uppercase block mb-1">Date</label>
              <input
                type="date"
                required
                value={reservationDate}
                onChange={e => setReservationDate(e.target.value)}
                style={{ colorScheme: 'light' }}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="text-xs font-black text-slate-700 uppercase block mb-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <span>Time</span>
              </label>
              <input
                type="time"
                required
                value={reservationTime}
                onChange={e => setReservationTime(e.target.value)}
                style={{ colorScheme: 'light' }}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Quick Time Pills */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TIMES.map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setReservationTime(t)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  reservationTime === t
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Party Size, Table Count, Area */}
          <div className="grid grid-cols-3 gap-3">
            <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50">
              <label className="text-[11px] font-black text-slate-600 uppercase flex items-center gap-1 mb-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>Guests</span>
              </label>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setGuestCount(v => Math.max(1, v - 1))}
                  className="w-8 h-8 rounded-lg bg-white border border-slate-300 font-black text-base hover:bg-slate-100 cursor-pointer"
                >
                  −
                </button>
                <span className="text-base font-black text-slate-900">{guestCount}</span>
                <button
                  type="button"
                  onClick={() => setGuestCount(v => v + 1)}
                  className="w-8 h-8 rounded-lg bg-white border border-slate-300 font-black text-base hover:bg-slate-100 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50">
              <label className="text-[11px] font-black text-slate-600 uppercase block mb-1.5">
                Tables
              </label>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setTableCount(v => Math.max(1, v - 1))}
                  className="w-8 h-8 rounded-lg bg-white border border-slate-300 font-black text-base hover:bg-slate-100 cursor-pointer"
                >
                  −
                </button>
                <span className="text-base font-black text-slate-900">{tableCount}</span>
                <button
                  type="button"
                  onClick={() => setTableCount(v => v + 1)}
                  className="w-8 h-8 rounded-lg bg-white border border-slate-300 font-black text-base hover:bg-slate-100 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50">
              <label className="text-[11px] font-black text-slate-600 uppercase flex items-center gap-1 mb-1.5">
                <Baby className="w-3.5 h-3.5" />
                <span>Baby Chairs</span>
              </label>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setBabyChairs(v => Math.max(0, v - 1))}
                  className="w-8 h-8 rounded-lg bg-white border border-slate-300 font-black text-base hover:bg-slate-100 cursor-pointer"
                >
                  −
                </button>
                <span className="text-base font-black text-slate-900">{babyChairs}</span>
                <button
                  type="button"
                  onClick={() => setBabyChairs(v => v + 1)}
                  className="w-8 h-8 rounded-lg bg-white border border-slate-300 font-black text-base hover:bg-slate-100 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Area & Optional Table Assignment */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-black text-slate-700 uppercase mb-1 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-slate-500" />
                <span>Seating Area</span>
              </label>
              <select
                value={area}
                onChange={e => setArea(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {areaOptions.map(a => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-black text-slate-700 uppercase mb-1 flex items-center gap-1">
                <UtensilsCrossed className="w-3.5 h-3.5 text-slate-500" />
                <span>Assign Table (Optional)</span>
              </label>
              <select
                value={assignedTableId}
                onChange={e => setAssignedTableId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">Unassigned (Choose on Arrival)</option>
                {tables.map(t => {
                  const areaObj = areas.find(a => a.id === t.floor_area_id);
                  return (
                    <option key={t.id} value={t.id}>
                      Table {t.table_code} ({t.capacity} seats{areaObj ? ` • ${areaObj.name}` : ''})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {tableConflicts.length > 0 && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
              <span>
                Table {selectedTableObj?.table_code} already has {tableConflicts.length} booking(s) within 90 min:{' '}
                {tableConflicts
                  .map(c => `${formatReservationTime(c.reservation_time)} (${c.clients?.name || 'Guest'})`)
                  .join(', ')}
              </span>
            </div>
          )}

          {/* Flags */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setIsBirthday(v => !v)}
              className={`px-3 py-2 rounded-xl text-xs font-black border flex items-center gap-1.5 transition cursor-pointer ${
                isBirthday
                  ? 'bg-pink-50 border-pink-300 text-pink-800'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Cake className="w-3.5 h-3.5" />
              <span>Birthday</span>
            </button>
            <button
              type="button"
              onClick={() => setIsSmoking(v => !v)}
              className={`px-3 py-2 rounded-xl text-xs font-black border flex items-center gap-1.5 transition cursor-pointer ${
                isSmoking
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Cigarette className="w-3.5 h-3.5" />
              <span>Smoking</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmationCall(v => !v)}
              className={`px-3 py-2 rounded-xl text-xs font-black border flex items-center gap-1.5 transition cursor-pointer ${
                confirmationCall
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>Confirmation Call Done</span>
            </button>
          </div>

          {/* Status & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-black text-slate-700 uppercase block mb-1">Status</label>
              <select
                value={status}
                onChange={e => setStatus(e.target.value as ReservationStatus)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="Confirmed">Confirmed</option>
                <option value="Pending">Pending</option>
                <option value="Waiting List">Waiting List</option>
                <option value="Seated">Seated</option>
                <option value="Completed">Completed</option>
                {canCancel && <option value="Cancelled">Cancelled</option>}
                {canCancel && <option value="No-Show">No-Show</option>}
              </select>
            </div>
            {status === 'Cancelled' && (
              <div>
                <label className="text-xs font-black text-slate-700 uppercase block mb-1">Cancel Reason</label>
                <input
                  type="text"
                  placeholder="Optional reason..."
                  value={cancelReason}
                  onChange={e => setCancelReason(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-black text-slate-700 uppercase block mb-1">Special Requests / Notes</label>
            <textarea
              rows={2}
              placeholder="Allergies, window seat preference, anniversary setup..."
              value={comments}
              onChange={e => setComments(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </form>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#F5F6F4] border-t border-slate-200 flex items-center justify-between gap-2 flex-shrink-0">
          <div>
            {editingReservation && canCancel && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDelete}
                className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-black transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || !canManage}
              onClick={handleSubmit}
              className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{submitting ? 'Saving...' : editingReservation ? 'Save Changes' : 'Book Table'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
