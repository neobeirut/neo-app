import React, { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Circle,
  Clock,
  Phone,
  ShoppingBag,
  ClipboardList,
  ArrowRight,
  X,
  Plus,
} from 'lucide-react';
import {
  type CustomerRequest,
  type DuePreOrder,
  setCustomerRequestStatus,
} from '../services/customerRequestsService';
import { businessDay } from '../services/preparingOrders';

interface DailyDeadlineReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  dueRequests: CustomerRequest[];
  duePreOrders: DuePreOrder[];
  staffName?: string | null;
  onRefresh: () => Promise<void> | void;
  onOpenPreOrder: (preOrder: DuePreOrder) => void;
  onOpenAddRequest: () => void;
}

export const DailyDeadlineReminderModal: React.FC<DailyDeadlineReminderModalProps> = ({
  isOpen,
  onClose,
  dueRequests,
  duePreOrders,
  staffName,
  onRefresh,
  onOpenPreOrder,
  onOpenAddRequest,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const today = businessDay();

  if (!isOpen) return null;

  const totalCount = dueRequests.length + duePreOrders.length;

  const handleCheckDone = async (req: CustomerRequest) => {
    setBusyId(req.id);
    try {
      await setCustomerRequestStatus(req.id, 'done', staffName || 'Cashier');
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-2xl max-h-[88vh] rounded-2xl shadow-2xl border border-amber-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-amber-50 to-orange-50 border-b border-amber-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs flex-shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">
                Today's Reminders ({totalCount})
              </h2>
              <p className="text-xs text-slate-600">
                {dueRequests.length} client request{dueRequests.length === 1 ? '' : 's'} &bull;{' '}
                {duePreOrders.length} pre-order{duePreOrders.length === 1 ? '' : 's'} due today ({today})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white hover:bg-slate-100 border border-amber-200 text-slate-600 flex items-center justify-center cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {totalCount === 0 && (
            <div className="py-10 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <div className="text-sm font-black text-slate-800">All caught up for today!</div>
              <p className="text-xs text-slate-500">
                No pending client requests or pre-orders remaining.
              </p>
            </div>
          )}

          {/* Section 1: Client Requests */}
          {dueRequests.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-indigo-700">
                <ClipboardList className="w-4 h-4" />
                Client Requests Due ({dueRequests.length})
              </div>

              <div className="space-y-2">
                {dueRequests.map((req) => {
                  const isOverdue = req.due_date < today;
                  const isBusy = busyId === req.id;

                  return (
                    <div
                      key={req.id}
                      className={`p-3.5 rounded-xl border flex items-start gap-3 ${
                        isOverdue
                          ? 'bg-rose-50/70 border-rose-200'
                          : 'bg-indigo-50/40 border-indigo-200'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleCheckDone(req)}
                        className="mt-0.5 text-slate-400 hover:text-emerald-600 cursor-pointer flex-shrink-0"
                        title="Check as done"
                      >
                        <Circle className="w-6 h-6" />
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="text-sm font-black text-slate-900">
                            {req.customer_name}
                          </span>
                          {req.customer_phone && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-semibold">
                              <Phone className="w-3 h-3" /> {req.customer_phone}
                            </span>
                          )}
                          {isOverdue && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 uppercase">
                              Overdue ({req.due_date})
                            </span>
                          )}
                          {req.due_time && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white border border-slate-200 text-slate-700">
                              <Clock className="w-3 h-3" /> {req.due_time}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm text-slate-800 font-medium leading-snug">
                          {req.request_text}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleCheckDone(req)}
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer flex-shrink-0 transition"
                      >
                        {isBusy ? '...' : '✓ Done'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Section 2: Pre-Orders Due Today */}
          {duePreOrders.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-800">
                <ShoppingBag className="w-4 h-4" />
                Pre-Orders Due ({duePreOrders.length})
              </div>

              <div className="space-y-2">
                {duePreOrders.map((po) => {
                  const isOverdue = Boolean(po.scheduled_date && po.scheduled_date < today);
                  const itemsList = po.rawOrder?.pos_order_items || po.rawOrder?.items || [];
                  const itemCount = itemsList.reduce(
                    (sum: number, i: any) => sum + Number(i.quantity || i.qty || 1),
                    0
                  );

                  return (
                    <div
                      key={String(po.id)}
                      className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                        isOverdue
                          ? 'bg-rose-50/70 border-rose-200'
                          : 'bg-amber-50/50 border-amber-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="text-sm font-black text-slate-900">
                            {po.customer_name}
                          </span>
                          {po.customer_phone && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-semibold">
                              <Phone className="w-3 h-3" /> {po.customer_phone}
                            </span>
                          )}
                          {isOverdue && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 uppercase">
                              Overdue ({po.scheduled_date})
                            </span>
                          )}
                          {(po.scheduled_time || po.scheduled_time_display) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white border border-amber-300 text-amber-900">
                              <Clock className="w-3 h-3" />{' '}
                              {po.scheduled_time || po.scheduled_time_display}
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex items-center flex-wrap gap-2 text-xs text-slate-600 font-semibold">
                          <span>{itemCount} item{itemCount === 1 ? '' : 's'}</span>
                          <span>&bull;</span>
                          <span className="font-black text-slate-900">
                            ${Number(po.total_amount || 0).toFixed(2)}
                          </span>
                          {po.scheduled_notes && (
                            <>
                              <span>&bull;</span>
                              <span className="truncate max-w-[260px] italic text-slate-500">
                                {po.scheduled_notes}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenPreOrder(po)}
                        className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer flex-shrink-0 transition shadow-xs"
                      >
                        Open Pre-Order <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAddRequest();
            }}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Client Request
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
