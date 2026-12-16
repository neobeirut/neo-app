import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Plus,
  CheckCircle2,
  Circle,
  Clock,
  Calendar,
  User,
  Phone,
  ClipboardList,
  Trash2,
  Bell,
  Search,
  AlertCircle,
} from 'lucide-react';
import { CustomerSearchModal, type CustomerData } from './CustomerSearchModal';
import {
  type CustomerRequest,
  createCustomerRequest,
  setCustomerRequestStatus,
  deleteCustomerRequest,
} from '../services/customerRequestsService';
import { businessDay } from '../services/preparingOrders';

interface CustomerRequestsModalProps {
  isOpen: boolean;
  onClose: () => void;
  requests: CustomerRequest[];
  loading: boolean;
  tableMissing?: boolean;
  duePreOrderCount?: number;
  onOpenDailyReminder?: () => void;
  onRefresh: () => Promise<void> | void;
  restaurantId?: string | null;
  conceptId?: string | null;
  conceptName?: string | null;
  branchId?: string | number | null;
  staffName?: string | null;
  initialCustomer?: {
    id?: string | number | null;
    name?: string | null;
    phone?: string | null;
  } | null;
}

type FilterTab = 'due' | 'upcoming' | 'done';

function addDaysToIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const CustomerRequestsModal: React.FC<CustomerRequestsModalProps> = ({
  isOpen,
  onClose,
  requests,
  loading,
  tableMissing,
  duePreOrderCount = 0,
  onOpenDailyReminder,
  onRefresh,
  restaurantId,
  conceptId,
  conceptName,
  branchId,
  staffName,
  initialCustomer,
}) => {
  const today = businessDay();

  const [filterTab, setFilterTab] = useState<FilterTab>('due');
  const [clientId, setClientId] = useState<string>('');
  const [clientName, setClientName] = useState<string>('');
  const [clientPhone, setClientPhone] = useState<string>('');
  const [requestText, setRequestText] = useState<string>('');
  const [dueDate, setDueDate] = useState<string>(today);
  const [dueTime, setDueTime] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setDueDate(businessDay());
    if (initialCustomer?.name || initialCustomer?.phone) {
      setClientId(initialCustomer.id != null ? String(initialCustomer.id) : '');
      setClientName(initialCustomer.name?.trim() || '');
      setClientPhone(initialCustomer.phone?.trim() || '');
    }
  }, [isOpen, initialCustomer?.id, initialCustomer?.name, initialCustomer?.phone]);

  const counts = useMemo(() => {
    let due = 0;
    let upcoming = 0;
    let done = 0;
    for (const r of requests) {
      if (r.status === 'done') done++;
      else if (r.due_date <= today) due++;
      else upcoming++;
    }
    return { due, upcoming, done };
  }, [requests, today]);

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (filterTab === 'done') return r.status === 'done';
      if (r.status === 'done') return false;
      if (filterTab === 'due') return r.due_date <= today;
      return r.due_date > today;
    });
  }, [requests, filterTab, today]);

  if (!isOpen) return null;

  const handleSelectClient = (c: CustomerData) => {
    setClientId(c.id != null ? String(c.id) : '');
    setClientName((c.customer_name || '').trim());
    setClientPhone((c.customer_phone || '').trim());
    setErrorMsg(null);
    setIsPickerOpen(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!clientName.trim()) {
      setErrorMsg('Please choose a client first.');
      return;
    }
    if (!requestText.trim()) {
      setErrorMsg('Please type the client request.');
      return;
    }
    if (!dueDate) {
      setErrorMsg('Please choose the deadline date.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createCustomerRequest({
        restaurantId,
        conceptId,
        branchId,
        customerId: clientId || null,
        customerName: clientName.trim(),
        customerPhone: clientPhone.trim() || null,
        requestText: requestText.trim(),
        dueDate,
        dueTime: dueTime || null,
        createdBy: staffName || 'Cashier',
      });
      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setRequestText('');
        setDueTime('');
        setFilterTab(dueDate <= today ? 'due' : 'upcoming');
        await onRefresh();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleDone = async (req: CustomerRequest) => {
    setTogglingId(req.id);
    setErrorMsg(null);
    try {
      const nextStatus = req.status === 'done' ? 'pending' : 'done';
      const res = await setCustomerRequestStatus(req.id, nextStatus, staffName || 'Cashier');
      if (res.error) {
        setErrorMsg(res.error);
      } else {
        await onRefresh();
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (req: CustomerRequest) => {
    if (!window.confirm(`Delete request for ${req.customer_name}?`)) return;
    setTogglingId(req.id);
    try {
      const res = await deleteCustomerRequest(req.id);
      if (res.error) setErrorMsg(res.error);
      else await onRefresh();
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[55] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
        onClick={onClose}
      >
        <div
          className="bg-white w-full max-w-2xl max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center flex-shrink-0">
                <ClipboardList className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-black text-slate-900 leading-tight flex items-center gap-2">
                  <span>Client Requests</span>
                  {conceptName && (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-black uppercase tracking-wide">
                      {conceptName}
                    </span>
                  )}
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  Log follow-ups promised to clients and check them off once done
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {onOpenDailyReminder && (counts.due > 0 || duePreOrderCount > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDailyReminder();
                  }}
                  className="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" />
                  Today's Reminder ({counts.due + duePreOrderCount})
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {tableMissing && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Database table not created yet:</span> Run{' '}
                  <code className="font-mono bg-amber-100 px-1 rounded">
                    database/migrations/20261217_customer_requests.sql
                  </code>{' '}
                  in Supabase to enable saving requests.
                </div>
              </div>
            )}

            {/* Quick Add Request Form */}
            <form
              onSubmit={handleSave}
              className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
            >
              <div className="text-xs font-black uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-indigo-600" /> New Client Request
              </div>

              {/* Client row */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPickerOpen(true)}
                  className={`flex-1 min-h-[44px] px-3 rounded-xl border flex items-center justify-between text-xs font-bold transition cursor-pointer ${
                    clientName
                      ? 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <User className="w-4 h-4 text-amber-600 flex-shrink-0" />
                    {clientName ? (
                      <span className="truncate">
                        {clientName}
                        {clientPhone ? ` • ${clientPhone}` : ''}
                      </span>
                    ) : (
                      <span>Choose Client...</span>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 uppercase font-extrabold flex-shrink-0">
                    <Search className="w-3 h-3" /> {clientName ? 'Change' : 'Pick'}
                  </span>
                </button>
                {clientName && (
                  <button
                    type="button"
                    onClick={() => {
                      setClientId('');
                      setClientName('');
                      setClientPhone('');
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 text-slate-500 hover:text-rose-600 text-xs font-bold cursor-pointer"
                    title="Clear client"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Request text */}
              <textarea
                rows={2}
                value={requestText}
                onChange={(e) => setRequestText(e.target.value)}
                placeholder="What did the client request? (e.g. Send photo of Pistachio Cake once ready)"
                className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 resize-none"
              />

              {/* Date + Time + Save */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Deadline Date *
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="flex-1 min-h-[42px] px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setDueDate(today)}
                      className={`px-2 rounded-xl border text-[10px] font-bold cursor-pointer ${
                        dueDate === today
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setDueDate(addDaysToIso(today, 1))}
                      className={`px-2 rounded-xl border text-[10px] font-bold cursor-pointer ${
                        dueDate === addDaysToIso(today, 1)
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Tmrw
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Time (optional)
                  </label>
                  <input
                    type="time"
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="sm:col-span-4">
                  <button
                    type="submit"
                    disabled={submitting || tableMissing}
                    className="w-full min-h-[42px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-black tracking-wide transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    {submitting ? 'Saving...' : 'Save Request'}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="text-xs font-semibold text-rose-600 flex items-center gap-1.5 pt-1">
                  <AlertCircle className="w-3.5 h-3.5" /> {errorMsg}
                </div>
              )}
            </form>

            {/* Filter Tabs */}
            <div className="flex items-center gap-2">
              {(
                [
                  { id: 'due', label: 'Today & Overdue', count: counts.due },
                  { id: 'upcoming', label: 'Upcoming', count: counts.upcoming },
                  { id: 'done', label: 'Done', count: counts.done },
                ] as { id: FilterTab; label: string; count: number }[]
              ).map((tab) => {
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer flex items-center gap-1.5 ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Requests List */}
            {loading ? (
              <div className="py-10 text-center text-xs text-slate-500">Loading requests...</div>
            ) : filteredRequests.length === 0 ? (
              <div className="py-10 text-center rounded-2xl border border-dashed border-slate-200 text-xs text-slate-500">
                {filterTab === 'due'
                  ? 'No client requests due today or overdue.'
                  : filterTab === 'upcoming'
                  ? 'No upcoming client requests scheduled.'
                  : 'No completed requests yet.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredRequests.map((req) => {
                  const isOverdue = req.status === 'pending' && req.due_date < today;
                  const isToday = req.status === 'pending' && req.due_date === today;
                  const isBusy = togglingId === req.id;

                  return (
                    <div
                      key={req.id}
                      className={`p-3.5 rounded-2xl border flex items-start gap-3 transition ${
                        req.status === 'done'
                          ? 'bg-slate-50 border-slate-200 opacity-75'
                          : isOverdue
                          ? 'bg-rose-50/70 border-rose-200'
                          : isToday
                          ? 'bg-amber-50/60 border-amber-200'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleDone(req)}
                        className={`mt-0.5 flex-shrink-0 cursor-pointer transition ${
                          req.status === 'done'
                            ? 'text-emerald-600 hover:text-emerald-700'
                            : 'text-slate-400 hover:text-emerald-600'
                        }`}
                        title={req.status === 'done' ? 'Mark as pending' : 'Mark as done'}
                      >
                        {req.status === 'done' ? (
                          <CheckCircle2 className="w-6 h-6" />
                        ) : (
                          <Circle className="w-6 h-6" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="text-sm font-black text-slate-900">
                            {req.customer_name}
                          </span>
                          {req.customer_phone && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                              <Phone className="w-3 h-3" /> {req.customer_phone}
                            </span>
                          )}
                          {isOverdue && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 uppercase">
                              Overdue
                            </span>
                          )}
                          {isToday && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 uppercase">
                              Due Today
                            </span>
                          )}
                        </div>

                        <p
                          className={`mt-1 text-sm leading-snug ${
                            req.status === 'done'
                              ? 'line-through text-slate-500'
                              : 'text-slate-800 font-medium'
                          }`}
                        >
                          {req.request_text}
                        </p>

                        <div className="mt-2 flex items-center flex-wrap gap-3 text-[11px] text-slate-500 font-semibold">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" /> {req.due_date}
                          </span>
                          {req.due_time && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" /> {req.due_time}
                            </span>
                          )}
                          {req.created_by && <span>Added by {req.created_by}</span>}
                          {req.status === 'done' && req.completed_by && (
                            <span className="text-emerald-700">
                              Done by {req.completed_by}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {req.status === 'pending' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleDone(req)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer transition"
                          >
                            ✓ Done
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(req)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Delete request"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Client Picker reusing existing POS CustomerSearchModal */}
      <CustomerSearchModal
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        onSelectCustomer={handleSelectClient}
        initialName={clientName}
        initialPhone={clientPhone}
        initialTab="phone"
        restaurantId={restaurantId || undefined}
      />
    </>
  );
};
