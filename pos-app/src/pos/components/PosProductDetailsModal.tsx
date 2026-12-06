import React, { useEffect, useState } from 'react';
import { Clock, FileText, ImageOff, X } from 'lucide-react';
import { PosProduct, resolveEffectivePosPrice } from '../services/posCatalogService';

interface PosProductDetailsModalProps {
  product: PosProduct | null;
  channel?: string | null;
  currencySymbol?: string;
  isUnavailable?: boolean;
  onClose: () => void;
}

function resolveDisplayImageUrl(product: PosProduct, channel?: string | null): string | null {
  if (channel && product.channel_overrides) {
    const chClean = channel.trim().toLowerCase();
    const matchKey = Object.keys(product.channel_overrides).find(
      (k) =>
        k.toLowerCase() === chClean ||
        (chClean.includes('toter') && k.toLowerCase().includes('toter')) ||
        (chClean.includes('nok') && k.toLowerCase().includes('nok')) ||
        (chClean.includes('what') && k.toLowerCase().includes('what')) ||
        ((chClean.includes('pos') || chClean.includes('pick') || chClean.includes('store')) &&
          (k.toLowerCase().includes('pos') || k.toLowerCase().includes('pick'))) ||
        (chClean.includes('app') && k.toLowerCase().includes('app'))
    );
    if (matchKey) {
      const override = product.channel_overrides[matchKey];
      if (override?.image_url && override.image_url.trim()) {
        return override.image_url.trim();
      }
    }
  }

  if (product.image_url && product.image_url.trim()) {
    return product.image_url.trim();
  }

  if (product.master_image_url && product.master_image_url.trim()) {
    return product.master_image_url.trim();
  }

  return null;
}

function formatPrepTime(prepTime: string | number | null | undefined): string {
  if (prepTime === null || prepTime === undefined) return 'Not specified';
  const raw = String(prepTime).trim();
  if (!raw) return 'Not specified';
  if (/min/i.test(raw)) return raw;
  return `${raw} min`;
}

export default function PosProductDetailsModal({
  product,
  channel,
  currencySymbol = '$',
  isUnavailable = false,
  onClose,
}: PosProductDetailsModalProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const effectivePrice = resolveEffectivePosPrice(product, channel);
  const imageUrl = resolveDisplayImageUrl(product, channel);
  const masterDescription = (product.master_description || product.description || '').trim();
  const prepTimeLabel = formatPrepTime(product.prep_time);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
      // Use onPointerDown so releasing the long-press finger never dismisses the popup immediately
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 select-none"
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-[#E0E3DF] overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Product Image */}
        <div className="relative w-full h-52 sm:h-56 bg-[#F5F6F4] flex items-center justify-center overflow-hidden shrink-0 border-b border-[#E0E3DF]">
          {imageUrl && !imageFailed ? (
            <img
              src={imageUrl}
              alt={product.name}
              onError={() => setImageFailed(true)}
              className="w-full h-full object-cover"
              draggable={false}
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-slate-400 gap-2">
              <ImageOff className="w-10 h-10 opacity-60" />
              <span className="text-xs font-bold uppercase tracking-wider">No Product Image</span>
            </div>
          )}

          {/* Top-left badges */}
          <div className="absolute top-3 left-3 flex items-center gap-1.5 flex-wrap max-w-[75%]">
            {product.category_name && (
              <span className="px-2.5 py-1 rounded-full bg-white/95 text-[#242B28] text-[11px] font-black uppercase tracking-wider shadow-sm border border-[#E0E3DF]">
                {product.category_name}
              </span>
            )}
            {isUnavailable && (
              <span className="px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-black uppercase tracking-wider shadow-sm">
                Unavailable
              </span>
            )}
          </div>

          {/* Close button */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-700 border border-[#E0E3DF] shadow-md flex items-center justify-center active:scale-95 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Product Details Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* Name & Price */}
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-xl font-black text-[#242B28] leading-snug break-words">
              {product.name}
            </h3>
            <div className="shrink-0 px-3 py-1.5 rounded-2xl bg-[#E9F4ED] border border-[#1e5c4f]/25 text-[#1e5c4f] text-lg font-black tabular-nums">
              {currencySymbol}
              {effectivePrice.toFixed(2)}
            </div>
          </div>

          {/* Prep Time */}
          <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#F5F6F4] border border-[#E0E3DF]">
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                Prep Time (min)
              </div>
              <div className="text-sm font-black text-[#242B28]">{prepTimeLabel}</div>
            </div>
          </div>

          {/* Default Master Description */}
          <div className="rounded-2xl bg-[#F5F6F4] border border-[#E0E3DF] p-3.5">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
              <FileText className="w-3.5 h-3.5 text-[#1e5c4f]" />
              <span>Default Master Description</span>
            </div>
            {masterDescription ? (
              <p className="text-sm text-[#242B28] leading-relaxed whitespace-pre-line break-words">
                {masterDescription}
              </p>
            ) : (
              <p className="text-sm text-slate-400 italic">No description available.</p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-[#E0E3DF] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-2xl bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-sm tracking-wide transition active:scale-[0.98] cursor-pointer shadow-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
