import React, { useEffect } from 'react';
import { BellRing, Phone, ShoppingBag, Smartphone, Truck, X } from 'lucide-react';
import type { IncomingAppOrderAlert } from '../hooks/useIncomingAppOrderAlert';

interface NewAppOrderNotificationModalProps {
  order: IncomingAppOrderAlert | null;
  pendingCount?: number;
  currencySymbol?: string;
  onDismiss: () => void;
  onViewOrders?: () => void;
}

export default function NewAppOrderNotificationModal({
  order,
  pendingCount = 1,
  currencySymbol = '$',
  onDismiss,
  onViewOrders,
}: NewAppOrderNotificationModalProps) {
  useEffect(() => {
    if (!order) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [order, onDismiss]);

  if (!order) return null;

  const isDelivery = String(order.orderType || '').toLowerCase() === 'delivery';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="new-app-order-title"
      className="fixed inset-0 z-[130] bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-4 select-none"
    >
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border-2 border-[#1e5c4f] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header Banner */}
        <div className="bg-[#1e5c4f] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 animate-pulse">
              <BellRing className="w-6 h-6 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider">
                  <Smartphone className="w-3 h-3" />
                  APP Order
                </span>
                {pendingCount > 1 && (
                  <span className="px-2 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-black">
                    +{pendingCount - 1} more
                  </span>
                )}
              </div>
              <h2 id="new-app-order-title" className="text-lg font-black leading-tight mt-0.5">
                New Order from the APP
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close notification"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <p className="text-sm font-bold text-[#242B28] text-center bg-[#E9F4ED] border border-[#1e5c4f]/20 rounded-2xl px-4 py-3">
            There is a new order from the APP.
          </p>

          {/* Order Summary Card */}
          <div className="rounded-2xl bg-[#F5F6F4] border border-[#E0E3DF] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                Order {order.orderNumber}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-white border border-[#E0E3DF] text-[#242B28]">
                {isDelivery ? (
                  <>
                    <Truck className="w-3.5 h-3.5 text-[#1e5c4f]" />
                    Delivery
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-3.5 h-3.5 text-[#1e5c4f]" />
                    Pickup
                  </>
                )}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#E0E3DF]">
              <div className="min-w-0">
                <div className="text-base font-black text-[#242B28] truncate">
                  {order.customerName}
                </div>
                {order.customerPhone && (
                  <div className="flex items-center gap-1 text-xs font-semibold text-slate-500 mt-0.5">
                    <Phone className="w-3 h-3" />
                    <span>{order.customerPhone}</span>
                  </div>
                )}
              </div>

              <div className="text-right shrink-0">
                <div className="text-lg font-black text-[#1e5c4f] tabular-nums">
                  {currencySymbol}
                  {order.totalAmount.toFixed(2)}
                </div>
                {order.itemsCount > 0 && (
                  <div className="text-[11px] font-bold text-slate-500">
                    {order.itemsCount} {order.itemsCount === 1 ? 'item' : 'items'}
                  </div>
                )}
              </div>
            </div>

            {order.isScheduled && order.scheduledTimeDisplay && (
              <div className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
                Scheduled: {order.scheduledTimeDisplay}
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="px-5 py-4 bg-white border-t border-[#E0E3DF] flex items-center gap-2.5">
          <button
            type="button"
            onClick={onDismiss}
            className="flex-1 py-3 rounded-2xl bg-[#F5F6F4] hover:bg-slate-200 text-[#242B28] border border-[#E0E3DF] font-black text-sm transition active:scale-[0.98] cursor-pointer"
          >
            Dismiss
          </button>
          {onViewOrders && (
            <button
              type="button"
              onClick={onViewOrders}
              className="flex-[1.4] py-3 rounded-2xl bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-sm tracking-wide transition active:scale-[0.98] cursor-pointer shadow-md"
            >
              View Order
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
