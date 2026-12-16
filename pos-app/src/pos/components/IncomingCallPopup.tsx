import React, { useEffect, useState } from 'react';
import { PhoneIncoming, MessageCircle, MapPin, Award, UserPlus, ShoppingBag, X, AlertCircle, User } from 'lucide-react';
import type { IncomingCallEvent } from '../hooks/useIncomingCallAlert';

const CONCEPT_META: Record<string, { label: string; color: string }> = {
  '00000000-0000-0000-0000-000000000001': { label: 'NÉO', color: '#1e5c4f' },
  '00000000-0000-0000-0000-000000000002': { label: 'OVRLOAD', color: '#e11d48' },
  '00000000-0000-0000-0000-000000000003': { label: 'CINN', color: '#7c3aed' },
};

export interface IncomingCallOrderSelection {
  callEvent: IncomingCallEvent;
  conceptId: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  addressId: string | null;
  callSource: 'PHONE' | 'WHATSAPP' | 'WHATSAPP_BUSINESS';
}

interface IncomingCallPopupProps {
  call: IncomingCallEvent | null;
  pendingCount: number;
  activeConceptId: string;
  hasActiveOrderInCart: boolean;
  onDismiss: () => void;
  onOpenCustomer360?: (call: IncomingCallEvent) => void;
  onCreateOrderForExisting: (selection: IncomingCallOrderSelection) => void;
  onCreateNewCustomerAndOrder: (params: {
    callEvent: IncomingCallEvent;
    conceptId: string;
    name: string;
    phone: string;
    deliveryAddress: string;
  }) => Promise<void>;
}

/**
 * Non-blocking floating caller identification card for FLOW POS.
 * Never overlays or interrupts an active order, and never auto-creates customers or orders.
 */
export const IncomingCallPopup: React.FC<IncomingCallPopupProps> = ({
  call,
  pendingCount,
  activeConceptId,
  hasActiveOrderInCart,
  onDismiss,
  onOpenCustomer360,
  onCreateOrderForExisting,
  onCreateNewCustomerAndOrder,
}) => {
  const [selectedConceptId, setSelectedConceptId] = useState<string>(activeConceptId);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerAddress, setNewCustomerAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    if (!call) return;
    const allowed = call.allowed_concept_ids || [];
    if (allowed.includes(activeConceptId)) {
      setSelectedConceptId(activeConceptId);
    } else if (allowed.length > 0) {
      setSelectedConceptId(allowed[0]);
    } else {
      setSelectedConceptId(activeConceptId);
    }
    setNewCustomerName(call.customer_snapshot?.name || call.caller_name_hint || '');
    setNewCustomerAddress(call.customer_snapshot?.delivery_address || '');
    setErrorMsg(null);
    setSubmitting(false);
  }, [call?.id, activeConceptId]);

  useEffect(() => {
    if (!call) return;
    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((new Date(call.expires_at).getTime() - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };
    updateCountdown();
    const id = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(id);
  }, [call?.id, call?.expires_at]);

  if (!call) return null;
  if (
    Array.isArray(call.allowed_concept_ids) &&
    call.allowed_concept_ids.length > 0 &&
    !call.allowed_concept_ids.includes(activeConceptId)
  ) {
    return null;
  }

  const customer = call.customer_snapshot;
  const isExisting = Boolean(customer?.found);
  const allowedConcepts = call.allowed_concept_ids?.length ? call.allowed_concept_ids : [activeConceptId];
  const isWhatsApp = call.call_source === 'WHATSAPP' || call.call_source === 'WHATSAPP_BUSINESS';
  const sourceLabel =
    call.call_source === 'WHATSAPP_BUSINESS'
      ? 'WhatsApp Business'
      : call.call_source === 'WHATSAPP'
        ? 'WhatsApp Call'
        : 'Phone Call';
  const accentColor = isWhatsApp ? '#16a34a' : '#0284c7';

  const handleExistingSubmit = () => {
    onCreateOrderForExisting({
      callEvent: call,
      conceptId: selectedConceptId,
      customerId: customer?.customer_id || call.matched_customer_id || null,
      customerName: customer?.name || call.caller_name_hint || '',
      customerPhone: call.phone_e164,
      deliveryAddress: customer?.delivery_address || '',
      addressId: customer?.address_id || null,
      callSource: call.call_source,
    });
  };

  const handleNewCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCustomerName.trim();
    if (!trimmed) {
      setErrorMsg('Please enter the customer name before creating the account.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onCreateNewCustomerAndOrder({
        callEvent: call,
        conceptId: selectedConceptId,
        name: trimmed,
        phone: call.phone_e164,
        deliveryAddress: newCustomerAddress.trim(),
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to create customer');
      setSubmitting(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Incoming Call Identification"
      style={{
        position: 'fixed',
        bottom: '20px',
        right: '20px',
        width: '390px',
        maxWidth: 'calc(100vw - 32px)',
        zIndex: 1100,
        background: '#0f172a',
        color: '#f8fafc',
        borderRadius: '14px',
        border: `2px solid ${accentColor}`,
        boxShadow: '0 20px 45px rgba(0, 0, 0, 0.45)',
        overflow: 'hidden',
        fontFamily: 'inherit',
      }}
    >
      {/* Header */}
      <div
        style={{
          background: `${accentColor}22`,
          borderBottom: '1px solid #1e293b',
          padding: '12px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {isWhatsApp ? (
            <MessageCircle size={18} color={accentColor} />
          ) : (
            <PhoneIncoming size={18} color={accentColor} />
          )}
          <div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#f8fafc' }}>
              Incoming {sourceLabel}
              {pendingCount > 1 ? ` (+${pendingCount - 1} waiting)` : ''}
            </div>
            <div style={{ fontSize: '11px', color: '#94a3b8' }}>
              {isExisting ? 'Existing Customer Found' : 'New Customer'} • Expires in {secondsLeft}s
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          title="Dismiss incoming call"
          style={{
            background: 'transparent',
            border: 'none',
            color: '#94a3b8',
            cursor: 'pointer',
            padding: '4px',
            borderRadius: '6px',
          }}
        >
          <X size={18} />
        </button>
      </div>

      {/* Body */}
      <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {hasActiveOrderInCart && (
          <div
            style={{
              padding: '7px 10px',
              borderRadius: '8px',
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1px solid rgba(245, 158, 11, 0.4)',
              color: '#fcd34d',
              fontSize: '11px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <AlertCircle size={14} />
            <span>Active order in progress — non-blocking alert (your current cart is safe).</span>
          </div>
        )}

        {/* Phone Number Display */}
        <div
          style={{
            fontSize: '20px',
            fontWeight: 800,
            fontFamily: 'monospace',
            color: '#38bdf8',
            letterSpacing: '0.5px',
          }}
        >
          {call.phone_e164}
        </div>

        {/* Multi-Concept Selector (if phone serves multiple concepts) */}
        {allowedConcepts.length > 1 && (
          <div>
            <div style={{ fontSize: '11px', color: '#94a3b8', marginBottom: '5px', fontWeight: 600 }}>
              Select Concept for Order
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {allowedConcepts.map((cid) => {
                const meta = CONCEPT_META[cid] || { label: cid.slice(0, 6), color: '#38bdf8' };
                const active = selectedConceptId === cid;
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => setSelectedConceptId(cid)}
                    style={{
                      flex: 1,
                      padding: '6px 10px',
                      borderRadius: '8px',
                      border: `1.5px solid ${active ? meta.color : '#334155'}`,
                      background: active ? `${meta.color}33` : '#1e293b',
                      color: active ? '#ffffff' : '#94a3b8',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {isExisting ? (
          <>
            <div
              role={onOpenCustomer360 ? 'button' : undefined}
              tabIndex={onOpenCustomer360 ? 0 : undefined}
              onClick={() => onOpenCustomer360?.(call)}
              onKeyDown={(e) => {
                if (onOpenCustomer360 && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onOpenCustomer360(call);
                }
              }}
              title={onOpenCustomer360 ? 'Click to open Customer 360° Profile' : undefined}
              style={{
                background: '#1e293b',
                borderRadius: '10px',
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                cursor: onOpenCustomer360 ? 'pointer' : 'default',
                border: onOpenCustomer360 ? '1px solid #334155' : 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#f8fafc' }}>
                  {customer?.name || call.caller_name_hint || 'Registered Customer'}
                </div>
                {onOpenCustomer360 && (
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#38bdf8' }}>
                    Open 360° →
                  </span>
                )}
              </div>

              {customer?.delivery_address && (
                <div style={{ fontSize: '12px', color: '#cbd5e1', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                  <MapPin size={14} color="#38bdf8" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>{customer.delivery_address}</span>
                </div>
              )}

              {customer?.loyalty_active && (
                <div style={{ fontSize: '12px', color: '#fbbf24', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                  <Award size={14} />
                  <span>
                    {customer.loyalty_points} pts ({customer.loyalty_tier || 'Member'})
                  </span>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
              {onOpenCustomer360 && (
                <button
                  type="button"
                  onClick={() => onOpenCustomer360(call)}
                  style={{
                    flex: 1,
                    padding: '10px 10px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '13px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                  }}
                >
                  <User size={15} /> Customer 360°
                </button>
              )}
              <button
                type="button"
                onClick={handleExistingSubmit}
                style={{
                  flex: 1,
                  padding: '10px 10px',
                  borderRadius: '8px',
                  border: 'none',
                  background: accentColor,
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '13px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                }}
              >
                <ShoppingBag size={15} /> Quick Order
              </button>
              <button
                type="button"
                onClick={onDismiss}
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid #334155',
                  background: '#1e293b',
                  color: '#cbd5e1',
                  fontWeight: 600,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Dismiss
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleNewCustomerSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11px', color: '#94a3b8', marginBottom: '4px' }}>
                Customer Name *
              </label>
              <input
                type="text"
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                placeholder="Enter customer full name"
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid #334155',
                  background: '#1e293b',
                  color: '#f8fafc',
                  fontSize: '13px',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', color: '#94a3b8', marginBottom: '4px' }}>
                Delivery Address (optional)
              </label>
              <input
                type="text"
                value={newCustomerAddress}
                onChange={(e) => setNewCustomerAddress(e.target.value)}
                placeholder="Building, street, floor..."
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid #334155',
                  background: '#1e293b',
                  color: '#f8fafc',
                  fontSize: '13px',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            {errorMsg && (
              <div style={{ fontSize: '11px', color: '#f87171', fontWeight: 600 }}>{errorMsg}</div>
            )}

            <div style={{ display: 'flex', gap: '8px', marginTop: '2px' }}>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  flex: 1,
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#0284c7',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '13px',
                  cursor: submitting ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                }}
              >
                <UserPlus size={15} />
                {submitting ? 'Creating...' : 'Create Customer & Order'}
              </button>
              {onOpenCustomer360 && (
                <button
                  type="button"
                  onClick={() => onOpenCustomer360(call)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #38bdf8',
                    background: 'rgba(56,189,248,0.14)',
                    color: '#38bdf8',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  360°
                </button>
              )}
              <button
                type="button"
                onClick={onDismiss}
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid #334155',
                  background: '#1e293b',
                  color: '#cbd5e1',
                  fontWeight: 600,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Dismiss
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
