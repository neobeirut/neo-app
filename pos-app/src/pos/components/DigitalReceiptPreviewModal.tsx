import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Maximize2, Minimize2, QrCode, Copy, Check, RefreshCw, Sparkles } from 'lucide-react';
import { supabase } from '../../api/supabase';

export interface DigitalReceiptItem {
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface DigitalReceiptOrderData {
  orderId: number | string;
  restaurantId?: string;
  clientOrderToken?: string;
  invoiceNumber?: string | null;
  restaurantName?: string;
  branchName?: string;
  createdAt?: string;
  status?: string;
  isPaid: boolean;
  paymentMethod?: string;
  customerName?: string;
  billingType?: 'personal' | 'company';
  companyName?: string;
  companyMof?: string;
  companyAddress?: string;
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  totalAmount: number;
  items: DigitalReceiptItem[];
}

interface LoyaltyTokenIssueResponse {
  eligible: boolean;
  reprinted?: boolean;
  is_estimated?: boolean;
  points?: number;
  qr_url?: string | null;
  claim_expires_at?: string | null;
  code?: string;
  error?: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  order: DigitalReceiptOrderData | null;
}

export const DigitalReceiptPreviewModal: React.FC<Props> = ({ isOpen, onClose, order }) => {
  const [loadingQr, setLoadingQr] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [tokenData, setTokenData] = useState<LoyaltyTokenIssueResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [fullScreenQr, setFullScreenQr] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const fetchTokenAndRenderQr = async (posOrderId: number) => {
    setLoadingQr(true);
    setQrError(null);
    setQrDataUrl(null);

    try {
      let data: LoyaltyTokenIssueResponse | null = null;
      // Retry briefly in case optimistic POS order sync is still committing to Supabase
      for (let attempt = 0; attempt < 4; attempt++) {
        const resp = await fetch('/api/loyalty/tokens/issue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pos_order_id: posOrderId,
            base_url: typeof window !== 'undefined' ? window.location.origin : undefined,
          }),
        });
        if (resp.status === 404 && attempt < 3) {
          await new Promise((r) => setTimeout(r, 850));
          continue;
        }
        data = await resp.json().catch(() => ({ eligible: false, error: `HTTP ${resp.status}` }));
        break;
      }

      setTokenData(data);
      if (data?.eligible && data.qr_url) {
        const dataUrl = await QRCode.toDataURL(data.qr_url, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 420,
          color: { dark: '#0f172a', light: '#ffffff' },
        });
        setQrDataUrl(dataUrl);
      } else if (data?.error) {
        setQrError(data.error);
      }
    } catch (err: any) {
      setQrError(err?.message || 'Unable to load loyalty QR code.');
    } finally {
      setLoadingQr(false);
    }
  };

  const [resolvedOrderId, setResolvedOrderId] = useState<number | null>(null);

  const resolveNumericOrderId = async (ord: DigitalReceiptOrderData): Promise<number | null> => {
    const direct = Number(ord.orderId);
    if (Number.isFinite(direct) && direct > 0) return direct;

    // For optimistic brand-new walk-in checkouts, wait briefly for background sync to insert pos_orders
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        if (ord.clientOrderToken) {
          const { data: byKey } = await supabase
            .from('pos_orders')
            .select('id')
            .eq('idempotency_key', ord.clientOrderToken)
            .maybeSingle();
          if (byKey?.id && Number(byKey.id) > 0) return Number(byKey.id);
        }
        const restId = ord.restaurantId || '79256f11-a9f8-4fec-901d-69baf929762d';
        const { data: recent } = await supabase
          .from('pos_orders')
          .select('id, total_amount, created_at')
          .eq('restaurant_id', restId)
          .order('id', { ascending: false })
          .limit(5);
        if (Array.isArray(recent) && recent.length > 0) {
          const match = recent.find(
            (r: any) =>
              Math.abs(Number(r.total_amount || 0) - Number(ord.totalAmount || 0)) <= 0.02 &&
              Date.now() - new Date(r.created_at).getTime() < 120_000
          );
          if (match?.id) return Number(match.id);
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 750));
    }
    return null;
  };

  useEffect(() => {
    if (!isOpen || !order) {
      setFullScreenQr(false);
      setResolvedOrderId(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoadingQr(true);
      setQrError(null);
      const numericId = await resolveNumericOrderId(order);
      if (cancelled) return;
      if (!numericId) {
        setLoadingQr(false);
        setTokenData({ eligible: false });
        setQrError('Order is still syncing to the server. Open it from Orders History in a moment or tap Retry.');
        return;
      }
      setResolvedOrderId(numericId);
      await fetchTokenAndRenderQr(numericId);
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, order?.orderId, order?.clientOrderToken]);

  if (!isOpen || !order) return null;

  const eligibleSpend = Math.max(0, Number(order.totalAmount || 0) - Number(order.deliveryFee || 0));
  const points = Number(tokenData?.points ?? Math.floor(eligibleSpend * 10));
  const monetaryEq = (points / 200).toFixed(2);
  const isEstimated = tokenData?.is_estimated ?? !order.isPaid;
  const expiryText = tokenData?.claim_expires_at
    ? new Date(tokenData.claim_expires_at).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const handleCopyUrl = async () => {
    if (!tokenData?.qr_url) return;
    try {
      await navigator.clipboard.writeText(tokenData.qr_url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {}
  };

  // Full-Screen Glare-Free QR Mode (ideal for scanning directly from monitor/tablet)
  if (fullScreenQr && qrDataUrl) {
    return (
      <div className="fixed inset-0 z-[120] bg-white flex flex-col items-center justify-center p-6 text-slate-900">
        <button
          type="button"
          onClick={() => setFullScreenQr(false)}
          className="fixed top-5 right-5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold flex items-center gap-2 hover:bg-slate-800 cursor-pointer shadow-lg"
        >
          <Minimize2 size={16} /> Exit Full-Screen
        </button>

        <div className="text-center mb-4">
          <div className="text-xs font-black tracking-[0.25em] uppercase text-[#1e5c4f]">
            NÉO REWARDS · SCAN. COLLECT. UNLOCK.
          </div>
          <h2 className="text-2xl font-black text-slate-900 mt-1">
            {isEstimated ? 'Scan to Check In & Use Rewards' : `Scan to Collect +${points.toLocaleString()} Points`}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Invoice #{order.invoiceNumber || order.orderId} · Eligible Spend ${eligibleSpend.toFixed(2)}
            {!isEstimated && ` · Value $${monetaryEq}`}
          </p>
        </div>

        <div className="p-6 bg-white rounded-3xl border-4 border-[#1e5c4f] shadow-2xl">
          <img
            src={qrDataUrl}
            alt="NÉO Loyalty Receipt QR Code"
            className="w-[340px] h-[340px] sm:w-[380px] sm:h-[380px] object-contain"
          />
        </div>

        <div className="mt-5 text-center space-y-1">
          <p className="text-sm font-semibold text-slate-700">
            Point your iPhone or Android camera at the QR code above
          </p>
          {expiryText && !isEstimated && (
            <p className="text-xs text-slate-500">Valid for 48 hours · Expires {expiryText}</p>
          )}
          {isEstimated && (
            <p className="text-xs text-amber-700 font-semibold">
              Unpaid Invoice — Scan before paying to identify your account or authorize $5+ redemption
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[110] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-100 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-300 my-auto">
        {/* Top Modal Header */}
        <div className="bg-[#1e5c4f] text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode size={18} />
            <div>
              <h3 className="text-sm font-black leading-tight">Digital Customer Receipt</h3>
              <p className="text-[11px] text-emerald-100">
                Invoice #{order.invoiceNumber || order.orderId} · {order.isPaid ? 'PAID' : 'UNPAID BILL'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {qrDataUrl && (
              <button
                type="button"
                onClick={() => setFullScreenQr(true)}
                className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                title="Full-Screen QR Display"
              >
                <Maximize2 size={14} /> Full-Screen QR
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Thermal Paper Preview Body */}
        <div className="p-4 max-h-[82vh] overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 font-mono text-slate-900 text-xs">
            {/* Restaurant Header */}
            <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3">
              <div className="text-base font-black tracking-wider">
                {(order.restaurantName || 'NÉO BEIRUT').toUpperCase()}
              </div>
              {order.branchName && <div className="text-[11px] text-slate-500">{order.branchName}</div>}
              <div className="mt-1 inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                {order.isPaid ? 'CUSTOMER RECEIPT' : 'PRE-PAYMENT BILL (UNPAID)'}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Invoice #{order.invoiceNumber || order.orderId}
                {order.createdAt ? ` · ${new Date(order.createdAt).toLocaleString()}` : ''}
              </div>
              {order.billingType === 'company' && order.companyName ? (
                <div className="mt-2 pt-2 border-t border-dashed border-slate-200 text-left text-[11px] space-y-0.5">
                  <div className="font-black text-slate-900">Company: {order.companyName}</div>
                  {order.companyMof && <div className="text-slate-700">Client MOF: {order.companyMof}</div>}
                  {order.companyAddress && <div className="text-slate-600">Address: {order.companyAddress}</div>}
                </div>
              ) : order.customerName && !['direct order', 'pickup customer', 'walk-in', 'walkin', 'n/a'].includes(order.customerName.trim().toLowerCase()) ? (
                <div className="mt-2 pt-2 border-t border-dashed border-slate-200 text-left text-[11px] font-bold text-slate-800">
                  Client: {order.customerName}
                </div>
              ) : null}
            </div>

            {/* Line Items */}
            <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3 mb-3">
              {order.items.length > 0 ? (
                order.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span className="truncate">
                      {item.quantity}x {item.name}
                    </span>
                    <span className="font-semibold shrink-0">${Number(item.totalPrice || 0).toFixed(2)}</span>
                  </div>
                ))
              ) : (
                <div className="text-slate-400 italic text-center">Order Summary</div>
              )}
            </div>

            {/* Totals */}
            <div className="space-y-1 border-b border-dashed border-slate-300 pb-3 mb-4">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>${Number(order.subtotal || order.totalAmount).toFixed(2)}</span>
              </div>
              {Number(order.discountAmount || 0) > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>-${Number(order.discountAmount).toFixed(2)}</span>
                </div>
              )}
              {Number(order.deliveryFee || 0) > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Delivery Fee</span>
                  <span>${Number(order.deliveryFee).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-black pt-1 border-t border-slate-200">
                <span>TOTAL</span>
                <span>${Number(order.totalAmount || 0).toFixed(2)}</span>
              </div>
              {order.paymentMethod && order.isPaid && (
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>Payment</span>
                  <span>{order.paymentMethod}</span>
                </div>
              )}
            </div>

            {/* NÉO LOYALTY QR SECTION */}
            <div className="text-center font-sans bg-emerald-50/60 border border-emerald-200 rounded-xl p-4">
              <div className="inline-flex items-center gap-1 text-[11px] font-black tracking-wider uppercase text-[#1e5c4f]">
                <Sparkles size={13} /> NÉO REWARDS
              </div>
              <div className="text-xs font-bold text-slate-800 mt-0.5">
                {isEstimated
                  ? 'Scan before paying to identify or redeem points'
                  : 'Scan to collect your NÉO Rewards points'}
              </div>

              {loadingQr ? (
                <div className="py-8 flex flex-col items-center gap-2 text-slate-500 text-xs">
                  <RefreshCw size={20} className="animate-spin text-[#1e5c4f]" />
                  <span>Loading receipt QR token…</span>
                </div>
              ) : qrDataUrl ? (
                <>
                  <div className="my-3 inline-block p-2.5 bg-white rounded-xl border border-slate-200 shadow-xs">
                    <img
                      src={qrDataUrl}
                      alt="NÉO Loyalty QR Code"
                      className="w-52 h-52 object-contain mx-auto"
                    />
                  </div>

                  {/* Eligible Spend, Points & Validity */}
                  <div className="grid grid-cols-2 gap-2 text-left bg-white rounded-lg p-2.5 border border-emerald-100 text-[11px]">
                    <div>
                      <div className="text-slate-400 font-semibold">Eligible Amount</div>
                      <div className="text-slate-900 font-black text-xs">${eligibleSpend.toFixed(2)}</div>
                    </div>
                    <div>
                      <div className="text-slate-400 font-semibold">
                        {isEstimated ? 'Estimated Points' : 'Points Earned'}
                      </div>
                      <div className="text-[#1e5c4f] font-black text-xs">
                        +{points.toLocaleString()} pts (${monetaryEq})
                      </div>
                    </div>
                    <div className="col-span-2 pt-1 border-t border-slate-100">
                      <div className="text-slate-400 font-semibold">Claim Validity</div>
                      <div className="text-slate-700 font-bold">
                        {isEstimated
                          ? 'Pre-payment check-in · Points unlock upon payment'
                          : expiryText
                            ? `Valid 48h · Expires ${expiryText}`
                            : 'Valid for 48 hours after payment'}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setFullScreenQr(true)}
                      className="px-3 py-1.5 rounded-lg bg-[#1e5c4f] hover:bg-[#174a3f] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Maximize2 size={13} /> Full-Screen QR
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedUrl ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                      {copiedUrl ? 'Copied' : 'Copy Link'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="py-4 text-xs text-slate-500">
                  {qrError ||
                    (tokenData?.code === 'PILOT_RESTRICTED'
                      ? 'Loyalty QR is restricted to authorized pilot accounts.'
                      : 'Loyalty QR is not enabled for this order/channel.')}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
