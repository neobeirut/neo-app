import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Check,
  Clock,
  Edit3,
  Gift,
  History,
  Lock,
  MapPin,
  MessageCircle,
  PhoneIncoming,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShoppingBag,
  Star,
  Truck,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import type { IncomingCallEvent } from '../hooks/useIncomingCallAlert';
import type { PosProduct } from '../services/posCatalogService';
import { resolveEffectivePosImage, resolveEffectivePosPrice } from '../services/posCatalogService';
import {
  type Customer360Address,
  type Customer360Loyalty,
  type Customer360Order,
  type Customer360Period,
  type Customer360ProductInsight,
  type Customer360SummaryResponse,
  type Customer360Tab,
  type PosStaffSessionContext,
  PosStaffAuthRequiredError,
  createCustomer360Profile,
  establishPosStaffSession,
  fetchCustomer360LoyaltyDetails,
  fetchCustomer360Orders,
  fetchCustomer360Summary,
  requestCustomerLoyaltyRedemptionAuth,
  saveCustomer360Address,
  updateCustomer360Profile,
} from '../services/customer360Service';

export interface Customer360OrderStartPayload {
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  addressId: string | null;
  orderType: 'pickup' | 'delivery';
  callEventId?: string | null;
  callSource?: 'PHONE' | 'WHATSAPP' | 'WHATSAPP_BUSINESS' | null;
  conceptId: string;
}

export interface RepeatOrderResult {
  addedCount: number;
  blockedReason?: string | null;
  skippedUnavailable: string[];
  priceChanges: Array<{ productName: string; oldPrice: number; newPrice: number }>;
  removedCustomizations: Array<{ productName: string; removed: string[] }>;
}

export interface ActivePosCartContext {
  itemCount: number;
  customerId?: string | null;
  customerPhone?: string | null;
  customerName?: string | null;
  isDineIn?: boolean;
}

interface Customer360DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  staffContext: PosStaffSessionContext | null;
  activeConceptId: string;
  activeConceptName: string;
  selectedChannel: string;
  callEvent?: IncomingCallEvent | null;
  initialPhone?: string | null;
  initialCustomerId?: string | null;
  hasActiveOrderInCart?: boolean;
  activeCartContext?: ActivePosCartContext | null;
  catalogProducts: PosProduct[];
  isProduct86d: (productId: string | number) => boolean;
  onStartNewOrder: (payload: Customer360OrderStartPayload) => void;
  onSelectDeliveryAddress: (address: Customer360Address, customer: { customerId: string | null; customerName: string; customerPhone: string }) => void;
  onAddProductToCart: (product: PosProduct, customerContext: Customer360OrderStartPayload) => void;
  onRepeatOrder: (order: Customer360Order, customerContext: Customer360OrderStartPayload) => RepeatOrderResult;
  onCreateCustomerExplicit?: (params: {
    restaurantId?: string;
    conceptId: string;
    phone: string;
    name: string;
    deliveryAddress?: string;
  }) => Promise<{ customer_id: string; name: string; phone: string; delivery_address?: string | null; address_id?: string | null }>;
}

const TABS: Array<{ id: Customer360Tab; label: string; icon: React.ReactNode }> = [
  { id: 'favorites', label: 'Favorites', icon: <Star size={15} /> },
  { id: 'recently_ordered', label: 'Recently Ordered', icon: <Clock size={15} /> },
  { id: 'order_history', label: 'Order History', icon: <History size={15} /> },
  { id: 'addresses', label: 'Addresses', icon: <MapPin size={15} /> },
  { id: 'personal_info', label: 'Personal Information', icon: <User size={15} /> },
  { id: 'loyalty', label: 'Loyalty', icon: <Award size={15} /> },
];

function formatDateShort(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCallSource(source?: string | null): { label: string; isWhatsApp: boolean; color: string } {
  if (source === 'WHATSAPP_BUSINESS') {
    return { label: 'WhatsApp Business', isWhatsApp: true, color: '#16a34a' };
  }
  if (source === 'WHATSAPP') {
    return { label: 'WhatsApp Call', isWhatsApp: true, color: '#16a34a' };
  }
  if (source === 'PHONE') {
    return { label: 'Telephone Call', isWhatsApp: false, color: '#0284c7' };
  }
  return { label: 'POS Profile', isWhatsApp: false, color: '#6366f1' };
}

export const Customer360Drawer: React.FC<Customer360DrawerProps> = ({
  isOpen,
  onClose,
  staffContext,
  activeConceptId,
  activeConceptName,
  selectedChannel,
  callEvent,
  initialPhone,
  initialCustomerId,
  hasActiveOrderInCart = false,
  activeCartContext = null,
  catalogProducts,
  isProduct86d,
  onStartNewOrder,
  onSelectDeliveryAddress,
  onAddProductToCart,
  onRepeatOrder,
  onCreateCustomerExplicit,
}) => {
  const [summary, setSummary] = useState<Customer360SummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pinRequired, setPinRequired] = useState(false);
  const [staffPinInput, setStaffPinInput] = useState('');
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [repeatNotice, setRepeatNotice] = useState<RepeatOrderResult | null>(null);
  const [activeTab, setActiveTab] = useState<Customer360Tab>('favorites');
  const [period, setPeriod] = useState<Customer360Period>('all');
  const [orderTypeChoice, setOrderTypeChoice] = useState<'pickup' | 'delivery'>('delivery');
  const [selectedAddrId, setSelectedAddrId] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  // Lazy-loaded Order History state
  const [orders, setOrders] = useState<Customer360Order[]>([]);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersHasMore, setOrdersHasMore] = useState(false);
  const [ordersTotalCount, setOrdersTotalCount] = useState(0);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [conceptScope, setConceptScope] = useState<'active' | 'all'>('active');

  // Lazy-loaded Loyalty details state
  const [loyaltyDetails, setLoyaltyDetails] = useState<Customer360Loyalty | null>(null);
  const [loyaltyLoading, setLoyaltyLoading] = useState(false);
  const [redemptionFeedback, setRedemptionFeedback] = useState<string | null>(null);

  // Unknown caller creation state
  const [newName, setNewName] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newAllergies, setNewAllergies] = useState('');
  const [creatingProfile, setCreatingProfile] = useState(false);

  // Edit Personal Info state
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editForm, setEditForm] = useState({
    full_name: '',
    preferred_channel: 'WHATSAPP',
    customer_notes: '',
    allergies_preferences: '',
    email: '',
    date_of_birth: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Add / Edit Address form state
  const [editingAddressId, setEditingAddressId] = useState<string | 'new' | null>(null);
  const [addrForm, setAddrForm] = useState({
    label: 'Home',
    area: '',
    street: '',
    building: '',
    floor: '',
    apartment: '',
    delivery_instructions: '',
    is_default: false,
  });
  const [savingAddress, setSavingAddress] = useState(false);

  const effectivePhone = callEvent?.phone_e164 || initialPhone || null;
  const effectiveCustomerId = callEvent?.matched_customer_id || initialCustomerId || null;

  const catalogById = useMemo(() => {
    const map = new Map<string, PosProduct>();
    for (const p of catalogProducts) {
      map.set(String(p.id), p);
      if (p.master_product_id != null) {
        map.set(String(p.master_product_id), p);
      }
    }
    return map;
  }, [catalogProducts]);

  const showToast = useCallback((msg: string) => {
    setActionToast(msg);
    window.setTimeout(() => {
      setActionToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadSummary = useCallback(
    async (opts?: { periodOverride?: Customer360Period; customerIdOverride?: string | null; resetTab?: boolean }) => {
      if (!staffContext || (!effectivePhone && !effectiveCustomerId && !opts?.customerIdOverride)) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchCustomer360Summary(staffContext, {
          phone: effectivePhone,
          customerId: opts?.customerIdOverride ?? effectiveCustomerId,
          callEventId: callEvent?.id || null,
          conceptId: activeConceptId,
          period: opts?.periodOverride ?? period,
          conceptScope,
        });
        setSummary(res);
        setLoyaltyDetails(null);
        setOrdersLoaded(false);
        setOrders([]);
        setOrdersPage(1);

        if (opts?.resetTab) {
          setActiveTab(res.profile.found ? 'favorites' : 'personal_info');
        }

        const defAddr = res.addresses.find((a) => a.is_default) || res.addresses[0] || null;
        setSelectedAddrId(defAddr?.id || null);
        setOrderTypeChoice(defAddr ? 'delivery' : 'pickup');

        setNewName(res.profile.full_name || callEvent?.caller_name_hint || '');
        setEditForm({
          full_name: res.profile.full_name || '',
          preferred_channel: res.profile.preferred_channel || 'WHATSAPP',
          customer_notes: res.profile.customer_notes || '',
          allergies_preferences: res.profile.allergies_preferences || '',
          email: res.profile.email_masked ? '' : res.profile.email || '',
          date_of_birth: res.profile.dob_masked ? '' : res.profile.date_of_birth || '',
        });
        setPinRequired(false);
      } catch (err: any) {
        if (err instanceof PosStaffAuthRequiredError || err?.code === 'POS_STAFF_PIN_REQUIRED') {
          setPinRequired(true);
          setErrorMsg(null);
        } else {
          setErrorMsg(err?.message || 'Unable to load Customer 360° profile');
        }
      } finally {
        setLoading(false);
      }
    },
    [staffContext, effectivePhone, effectiveCustomerId, callEvent?.id, callEvent?.caller_name_hint, activeConceptId, period, conceptScope]
  );

  // Load summary whenever drawer opens or target caller changes
  useEffect(() => {
    if (!isOpen) return;
    setPeriod('all');
    setConceptScope('active');
    setIsEditingProfile(false);
    setEditingAddressId(null);
    setRedemptionFeedback(null);
    void loadSummary({ periodOverride: 'all', resetTab: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, effectivePhone, effectiveCustomerId, callEvent?.id, activeConceptId]);

  // Lazy-load paginated Order History on tab activation
  const loadOrdersPage = useCallback(
    async (pageNum: number, scopeOverride?: 'active' | 'all') => {
      if (!staffContext || !summary) return;
      setOrdersLoading(true);
      try {
        const res = await fetchCustomer360Orders(staffContext, {
          customerId: summary.profile.customer_id,
          phone: summary.profile.phone_e164,
          conceptId: activeConceptId,
          conceptScope: scopeOverride ?? conceptScope,
          page: pageNum,
          pageSize: 10,
        });
        setOrders((prev) => (pageNum === 1 ? res.orders : [...prev, ...res.orders]));
        setOrdersPage(res.pagination.page);
        setOrdersHasMore(res.pagination.has_more);
        setOrdersTotalCount(res.pagination.total_count);
        setOrdersLoaded(true);
      } catch (err: any) {
        showToast(err?.message || 'Unable to load order history');
      } finally {
        setOrdersLoading(false);
      }
    },
    [staffContext, summary, activeConceptId, conceptScope, showToast]
  );

  useEffect(() => {
    if (isOpen && activeTab === 'order_history' && summary && !ordersLoaded && !ordersLoading) {
      void loadOrdersPage(1);
    }
  }, [isOpen, activeTab, summary, ordersLoaded, ordersLoading, loadOrdersPage]);

  // Lazy-load authoritative Loyalty details on tab activation
  useEffect(() => {
    if (!isOpen || activeTab !== 'loyalty' || !summary || !staffContext || loyaltyDetails || loyaltyLoading) {
      return;
    }
    setLoyaltyLoading(true);
    fetchCustomer360LoyaltyDetails(staffContext, {
      customerId: summary.profile.customer_id,
      conceptId: activeConceptId,
    })
      .then((res) => setLoyaltyDetails(res.loyalty))
      .catch(() => {
        // Keep graceful summary loyalty fallback
      })
      .finally(() => setLoyaltyLoading(false));
  }, [isOpen, activeTab, summary, staffContext, activeConceptId, loyaltyDetails, loyaltyLoading]);

  if (!isOpen) return null;

  const normalizeDigits = (p?: string | null) => String(p || '').replace(/\D/g, '').replace(/^9610?/, '').replace(/^0/, '');
  const targetCustomerId = summary?.profile.customer_id || effectiveCustomerId || null;
  const targetPhoneNorm = normalizeDigits(summary?.profile.phone_e164 || effectivePhone);
  const activeCartPhoneNorm = normalizeDigits(activeCartContext?.customerPhone);
  const activeCartHasItems = Boolean(hasActiveOrderInCart || (activeCartContext && activeCartContext.itemCount > 0));
  const isSameCustomerCart =
    activeCartHasItems &&
    !activeCartContext?.isDineIn &&
    ((Boolean(targetCustomerId && activeCartContext?.customerId && targetCustomerId === activeCartContext.customerId)) ||
      (Boolean(targetPhoneNorm && activeCartPhoneNorm && targetPhoneNorm === activeCartPhoneNorm)));

  // Active cart protection + ambiguous identity lock
  const isAmbiguousIdentity = Boolean(summary?.profile.ambiguous_identity);
  const cartProtectionLocked = (activeCartHasItems && !isSameCustomerCart) || isAmbiguousIdentity;
  const newOrderLocked = activeCartHasItems || isAmbiguousIdentity;

  const handleVerifyStaffPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffContext || !staffPinInput.trim()) return;
    setVerifyingPin(true);
    setErrorMsg(null);
    try {
      await establishPosStaffSession({
        ...staffContext,
        pin: staffPinInput.trim(),
      });
      setStaffPinInput('');
      setPinRequired(false);
      await loadSummary({ resetTab: true });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid employee PIN');
    } finally {
      setVerifyingPin(false);
    }
  };

  const selectedAddressObj =
    summary?.addresses.find((a) => a.id === selectedAddrId) ||
    summary?.addresses.find((a) => a.is_default) ||
    summary?.addresses[0] ||
    null;

  const buildOrderContext = (overrideType?: 'pickup' | 'delivery', overrideAddr?: Customer360Address | null): Customer360OrderStartPayload => {
    const addr = overrideAddr !== undefined ? overrideAddr : selectedAddressObj;
    const type = overrideType || orderTypeChoice;
    return {
      customerId: summary?.profile.customer_id || effectiveCustomerId || null,
      customerName: summary?.profile.full_name || newName.trim() || callEvent?.caller_name_hint || '',
      customerPhone: summary?.profile.phone_e164 || effectivePhone || '',
      deliveryAddress: type === 'delivery' ? addr?.display_address || '' : '',
      addressId: type === 'delivery' ? addr?.id || null : null,
      orderType: type,
      callEventId: callEvent?.id || null,
      callSource: callEvent?.call_source || null,
      conceptId: activeConceptId,
    };
  };

  const handlePeriodChange = (next: Customer360Period) => {
    setPeriod(next);
    void loadSummary({ periodOverride: next, resetTab: false });
  };

  const handleQuickAddInsightProduct = (item: Customer360ProductInsight) => {
    if (cartProtectionLocked) {
      showToast('Active cart belongs to another order. Hold, settle, or clear the current cart first.');
      return;
    }
    const liveProduct = catalogById.get(String(item.product_id));
    if (!liveProduct) {
      showToast(`"${item.product_name}" is not available in ${activeConceptName} catalog.`);
      return;
    }
    if (isProduct86d(liveProduct.id)) {
      showToast(`"${liveProduct.name}" is currently 86'd (unavailable).`);
      return;
    }
    onAddProductToCart(liveProduct, buildOrderContext());
    showToast(`Added "${liveProduct.name}" to current cart`);
  };

  const handleRepeatHistoricalOrder = (order: Customer360Order) => {
    if (cartProtectionLocked) {
      showToast('Active cart belongs to another order. Hold, settle, or clear the current cart first.');
      return;
    }
    const result = onRepeatOrder(order, buildOrderContext());
    if (result.blockedReason) {
      showToast(result.blockedReason);
      return;
    }
    const hasWarnings =
      result.skippedUnavailable.length > 0 ||
      result.priceChanges.length > 0 ||
      result.removedCustomizations.length > 0;

    if (hasWarnings) {
      setRepeatNotice(result);
    } else if (result.addedCount > 0) {
      showToast(`Repeated ${result.addedCount} item(s) using current prices`);
      onClose();
    } else {
      showToast(`No items from ${order.invoice_reference} are currently available in ${activeConceptName}.`);
    }
  };

  const handleCreateUnknownCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || !effectivePhone) {
      setErrorMsg('Customer full name is required.');
      return;
    }
    setCreatingProfile(true);
    setErrorMsg(null);
    try {
      const created = staffContext
        ? (
            await createCustomer360Profile(staffContext, {
              conceptId: activeConceptId,
              phone: effectivePhone,
              name: trimmed,
              deliveryAddress: newAddress.trim() || undefined,
            })
          ).customer
        : await onCreateCustomerExplicit!({
            restaurantId: staffContext?.restaurantId,
            conceptId: activeConceptId,
            phone: effectivePhone,
            name: trimmed,
            deliveryAddress: newAddress.trim() || undefined,
          });
      // Save optional notes/allergies if cashier entered them
      if (staffContext && created.customer_id && (newNotes.trim() || newAllergies.trim())) {
        await updateCustomer360Profile(staffContext, created.customer_id, {
          customer_notes: newNotes.trim(),
          allergies_preferences: newAllergies.trim(),
        }).catch(() => {});
      }
      showToast(`Customer profile created for ${created.name}`);
      await loadSummary({ customerIdOverride: created.customer_id, resetTab: true });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to create customer profile');
    } finally {
      setCreatingProfile(false);
    }
  };

  const handleSaveProfileEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffContext || !summary?.profile.customer_id) return;
    setSavingProfile(true);
    try {
      const patch: any = {
        full_name: editForm.full_name.trim(),
        preferred_channel: editForm.preferred_channel,
        customer_notes: editForm.customer_notes,
        allergies_preferences: editForm.allergies_preferences,
      };
      if (summary.permissions.can_edit_sensitive_profile) {
        if (editForm.email.trim()) patch.email = editForm.email.trim();
        if (editForm.date_of_birth.trim()) patch.date_of_birth = editForm.date_of_birth.trim();
      }
      await updateCustomer360Profile(staffContext, summary.profile.customer_id, patch);
      setIsEditingProfile(false);
      showToast('Customer profile updated');
      await loadSummary({ resetTab: false });
    } catch (err: any) {
      showToast(err?.message || 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const openAddressForm = (existing?: Customer360Address) => {
    if (existing) {
      setEditingAddressId(existing.id);
      setAddrForm({
        label: existing.label || 'Home',
        area: existing.area || '',
        street: existing.street || '',
        building: existing.building || '',
        floor: existing.floor || '',
        apartment: existing.apartment || '',
        delivery_instructions: existing.delivery_instructions || '',
        is_default: existing.is_default,
      });
    } else {
      setEditingAddressId('new');
      setAddrForm({
        label: 'Home',
        area: '',
        street: '',
        building: '',
        floor: '',
        apartment: '',
        delivery_instructions: '',
        is_default: (summary?.addresses.length || 0) === 0,
      });
    }
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffContext || !summary?.profile.customer_id) return;
    setSavingAddress(true);
    try {
      const res = await saveCustomer360Address(staffContext, summary.profile.customer_id, {
        id: editingAddressId && editingAddressId !== 'new' ? editingAddressId : null,
        ...addrForm,
      });
      setEditingAddressId(null);
      showToast(res.duplicate_prevented ? 'Existing matching address updated (duplicate prevented)' : 'Delivery address saved');
      await loadSummary({ resetTab: false });
    } catch (err: any) {
      showToast(err?.message || 'Failed to save address');
    } finally {
      setSavingAddress(false);
    }
  };

  const handleInitiateLoyaltyRedemption = async (
    type: 'MONETARY' | 'PRODUCT',
    rewardId?: string
  ) => {
    if (!staffContext || !summary?.profile.customer_id) return;
    setRedemptionFeedback(null);
    try {
      const res = await requestCustomerLoyaltyRedemptionAuth(staffContext, summary.profile.customer_id, {
        concept_id: activeConceptId,
        redemption_type: type,
        reward_id: rewardId,
      });
      setRedemptionFeedback(res.message);
    } catch (err: any) {
      setRedemptionFeedback(err?.message || 'Unable to initiate redemption authorization');
    }
  };

  const callMeta = formatCallSource(callEvent?.call_source || summary?.call_context?.call_source);
  const activeLoyalty = loyaltyDetails || summary?.loyalty || null;
  const isKnownCustomer = Boolean(summary?.profile.found);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Customer 360 Profile"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        background: 'rgba(2, 6, 23, 0.72)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: 'min(920px, 96vw)',
          height: '100%',
          background: '#0f172a',
          color: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
          borderLeft: '1px solid #1e293b',
          boxShadow: '-20px 0 60px rgba(0,0,0,0.55)',
          overflow: 'hidden',
        }}
      >
        {/* ── PROMINENT HEADER ── */}
        <div
          style={{
            padding: '18px 22px',
            background: 'linear-gradient(135deg, #0f172a 0%, #172554 100%)',
            borderBottom: '1px solid #1e293b',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '4px 10px',
                    borderRadius: '999px',
                    fontSize: '12px',
                    fontWeight: 700,
                    background: `${callMeta.color}26`,
                    color: callMeta.color === '#16a34a' ? '#4ade80' : '#38bdf8',
                    border: `1px solid ${callMeta.color}66`,
                  }}
                >
                  {callMeta.isWhatsApp ? <MessageCircle size={13} /> : <PhoneIncoming size={13} />}
                  {callMeta.label}
                </span>

                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: 700,
                    background: '#1e293b',
                    color: '#cbd5e1',
                    border: '1px solid #334155',
                  }}
                >
                  Concept: {activeConceptName}
                </span>

                {summary?.profile.allergies_preferences && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '4px 10px',
                      borderRadius: '999px',
                      fontSize: '11px',
                      fontWeight: 700,
                      background: 'rgba(239, 68, 68, 0.2)',
                      color: '#fca5a5',
                      border: '1px solid rgba(239, 68, 68, 0.45)',
                    }}
                  >
                    <AlertTriangle size={12} /> Allergies / Prefs
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: '24px', fontWeight: 800, color: '#ffffff' }}>
                  {summary?.profile.full_name || (loading ? 'Loading customer...' : 'Unknown Caller')}
                </h2>
                <span style={{ fontFamily: 'monospace', fontSize: '16px', fontWeight: 700, color: '#38bdf8' }}>
                  {summary?.profile.phone_e164 || effectivePhone || '—'}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => void loadSummary({ resetTab: false })}
                title="Refresh Customer 360°"
                style={{
                  background: '#1e293b',
                  border: '1px solid #334155',
                  color: '#cbd5e1',
                  borderRadius: '10px',
                  padding: '8px',
                  cursor: 'pointer',
                }}
              >
                <RefreshCw size={16} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Customer 360 Profile"
                style={{
                  background: '#1e293b',
                  border: '1px solid #334155',
                  color: '#f8fafc',
                  borderRadius: '10px',
                  padding: '8px',
                  cursor: 'pointer',
                }}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Header KPI Strip + Quick Order Bar */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
              gap: '10px',
            }}
          >
            <div style={{ background: 'rgba(15,23,42,0.75)', border: '1px solid #1e293b', borderRadius: '10px', padding: '10px 12px' }}>
              <div style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>Last Order</div>
              <div style={{ fontSize: '14px', fontWeight: 700, marginTop: '2px' }}>
                {formatDateShort(summary?.statistics.last_order_date)}
              </div>
            </div>
            <div style={{ background: 'rgba(15,23,42,0.75)', border: '1px solid #1e293b', borderRadius: '10px', padding: '10px 12px' }}>
              <div style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>Total Orders</div>
              <div style={{ fontSize: '14px', fontWeight: 700, marginTop: '2px' }}>
                {summary?.statistics.total_completed_orders ?? 0}
              </div>
            </div>
            <div style={{ background: 'rgba(15,23,42,0.75)', border: '1px solid #1e293b', borderRadius: '10px', padding: '10px 12px' }}>
              <div style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>Loyalty Points</div>
              <div style={{ fontSize: '14px', fontWeight: 800, color: '#fbbf24', marginTop: '2px' }}>
                {activeLoyalty?.available === false
                  ? 'Unavailable'
                  : activeLoyalty?.is_neo_only_restriction
                    ? 'NÉO Only'
                    : `${(activeLoyalty?.available_points ?? 0).toLocaleString()} pts`}
              </div>
            </div>
            <div style={{ background: 'rgba(15,23,42,0.75)', border: '1px solid #1e293b', borderRadius: '10px', padding: '10px 12px' }}>
              <div style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>Reward Value</div>
              <div style={{ fontSize: '14px', fontWeight: 800, color: '#34d399', marginTop: '2px' }}>
                {activeLoyalty?.available === false
                  ? '—'
                  : activeLoyalty?.is_neo_only_restriction
                    ? '—'
                    : `$${Number(activeLoyalty?.monetary_equivalent_usd ?? 0).toFixed(2)}`}
              </div>
            </div>
          </div>

          {/* Quick Order Creation Action Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
              paddingTop: '4px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', background: '#1e293b', borderRadius: '10px', padding: '3px', border: '1px solid #334155' }}>
                <button
                  type="button"
                  onClick={() => setOrderTypeChoice('delivery')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: 'none',
                    background: orderTypeChoice === 'delivery' ? '#0284c7' : 'transparent',
                    color: orderTypeChoice === 'delivery' ? '#fff' : '#94a3b8',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Truck size={14} /> Delivery
                </button>
                <button
                  type="button"
                  onClick={() => setOrderTypeChoice('pickup')}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: 'none',
                    background: orderTypeChoice === 'pickup' ? '#0284c7' : 'transparent',
                    color: orderTypeChoice === 'pickup' ? '#fff' : '#94a3b8',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <ShoppingBag size={14} /> Pickup
                </button>
              </div>

              {orderTypeChoice === 'delivery' && summary && summary.addresses.length > 0 && (
                <select
                  value={selectedAddrId || ''}
                  onChange={(e) => setSelectedAddrId(e.target.value)}
                  style={{
                    background: '#1e293b',
                    color: '#f8fafc',
                    border: '1px solid #334155',
                    borderRadius: '10px',
                    padding: '7px 10px',
                    fontSize: '12px',
                    maxWidth: '280px',
                  }}
                >
                  {summary.addresses.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}: {a.display_address}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              disabled={newOrderLocked}
              title={
                newOrderLocked
                  ? 'Active order in cart — hold, settle, or clear the current cart before starting a new order'
                  : 'Start a new order for this customer'
              }
              onClick={() => {
                if (newOrderLocked) {
                  showToast('Active order in cart — hold, settle, or clear the current cart first.');
                  return;
                }
                onStartNewOrder(buildOrderContext());
                onClose();
              }}
              style={{
                padding: '10px 18px',
                borderRadius: '10px',
                border: 'none',
                background: newOrderLocked ? '#334155' : 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                color: newOrderLocked ? '#94a3b8' : '#ffffff',
                fontWeight: 800,
                fontSize: '14px',
                cursor: newOrderLocked ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: newOrderLocked ? 'none' : '0 6px 20px rgba(16, 185, 129, 0.35)',
              }}
            >
              <ShoppingBag size={16} /> {newOrderLocked ? 'Cart Active (Protected)' : 'New Order'}
            </button>
          </div>
        </div>

        {/* ── TABS BAR ── */}
        <div
          style={{
            display: 'flex',
            gap: '4px',
            padding: '10px 16px 0',
            background: '#0b1220',
            borderBottom: '1px solid #1e293b',
            overflowX: 'auto',
            flexShrink: 0,
          }}
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                style={{
                  padding: '10px 14px',
                  border: 'none',
                  borderBottom: active ? '2.5px solid #38bdf8' : '2.5px solid transparent',
                  background: active ? '#1e293b' : 'transparent',
                  color: active ? '#ffffff' : '#94a3b8',
                  borderRadius: '8px 8px 0 0',
                  fontWeight: 700,
                  fontSize: '13px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap',
                }}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Active Cart Protection Banner */}
        {cartProtectionLocked && (
          <div
            style={{
              margin: '12px 20px 0',
              padding: '10px 14px',
              borderRadius: '10px',
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1px solid rgba(245, 158, 11, 0.45)',
              color: '#fcd34d',
              fontSize: '12px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Lock size={15} style={{ flexShrink: 0 }} />
            <span>
              Active cart/order in progress ({activeCartContext?.isDineIn ? 'Dine-In Table' : activeCartContext?.customerName || 'Current Order'}) — ordering actions are locked so this drawer cannot overwrite another customer&apos;s order. Hold, settle, or clear the current cart first.
            </span>
          </div>
        )}

        {/* Duplicate / Ambiguous Identity Non-Blocking Warning */}
        {summary?.profile.duplicate_identities_detected && summary.profile.identity_warning && (
          <div
            style={{
              margin: '10px 20px 0',
              padding: '10px 14px',
              borderRadius: '10px',
              background: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.4)',
              color: '#fde68a',
              fontSize: '12px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <AlertTriangle size={15} style={{ flexShrink: 0 }} />
            <span>{summary.profile.identity_warning}</span>
          </div>
        )}

        {/* Itemized Repeat Order Notice (Unavailable Products, Price Changes, Invalid Customizations) */}
        {repeatNotice && (
          <div
            style={{
              margin: '12px 20px 0',
              padding: '12px 14px',
              borderRadius: '10px',
              background: 'rgba(56, 189, 248, 0.12)',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              color: '#e0f2fe',
              fontSize: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>Repeat Order Summary ({repeatNotice.addedCount} item(s) added at current prices)</strong>
              <button
                type="button"
                onClick={() => {
                  setRepeatNotice(null);
                  if (repeatNotice.addedCount > 0) onClose();
                }}
                style={{ padding: '5px 10px', borderRadius: '6px', border: 'none', background: '#0284c7', color: '#fff', fontWeight: 700, fontSize: '11px', cursor: 'pointer' }}
              >
                {repeatNotice.addedCount > 0 ? 'Continue to Cart' : 'Dismiss'}
              </button>
            </div>
            {repeatNotice.skippedUnavailable.length > 0 && (
              <div style={{ color: '#fca5a5' }}>
                <strong>Unavailable / 86&apos;d skipped:</strong> {repeatNotice.skippedUnavailable.join(', ')}
              </div>
            )}
            {repeatNotice.priceChanges.length > 0 && (
              <div style={{ color: '#fcd34d' }}>
                <strong>Current price updates:</strong>{' '}
                {repeatNotice.priceChanges
                  .map((pc) => `${pc.productName} ($${pc.oldPrice.toFixed(2)} → $${pc.newPrice.toFixed(2)})`)
                  .join(' • ')}
              </div>
            )}
            {repeatNotice.removedCustomizations.length > 0 && (
              <div style={{ color: '#fde68a' }}>
                <strong>Invalid customizations removed:</strong>{' '}
                {repeatNotice.removedCustomizations
                  .map((rc) => `${rc.productName}: ${rc.removed.join(', ')}`)
                  .join(' • ')}
              </div>
            )}
            <div style={{ color: '#94a3b8', fontSize: '11px' }}>
              Previous discounts, payments, and loyalty authorizations were not reused.
            </div>
          </div>
        )}

        {/* Toast / Error Banners */}
        {actionToast && (
          <div
            style={{
              margin: '12px 20px 0',
              padding: '10px 14px',
              borderRadius: '10px',
              background: 'rgba(16, 185, 129, 0.16)',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              color: '#6ee7b7',
              fontSize: '13px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Check size={15} /> {actionToast}
          </div>
        )}

        {errorMsg && (
          <div
            style={{
              margin: '12px 20px 0',
              padding: '10px 14px',
              borderRadius: '10px',
              background: 'rgba(239, 68, 68, 0.16)',
              border: '1px solid rgba(239, 68, 68, 0.45)',
              color: '#fca5a5',
              fontSize: '13px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <AlertCircle size={15} /> {errorMsg}
          </div>
        )}

        {/* ── TAB CONTENT BODY ── */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '18px 22px' }}>
          {pinRequired ? (
            <form
              onSubmit={handleVerifyStaffPin}
              style={{
                maxWidth: '380px',
                margin: '40px auto',
                background: '#1e293b',
                border: '1px solid #334155',
                borderRadius: '14px',
                padding: '22px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '16px' }}>
                <Lock size={18} color="#38bdf8" /> Employee PIN Verification Required
              </div>
              <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                Enter your POS employee PIN to establish a server-verified session for Customer 360° profile access.
              </div>
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                placeholder="Enter employee PIN"
                value={staffPinInput}
                onChange={(e) => setStaffPinInput(e.target.value)}
                style={inputStyle}
              />
              <button
                type="submit"
                disabled={verifyingPin || !staffPinInput.trim()}
                style={{
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#0284c7',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {verifyingPin ? 'Verifying...' : 'Verify PIN & Open Profile'}
              </button>
            </form>
          ) : isAmbiguousIdentity ? (
            <div
              style={{
                maxWidth: '560px',
                margin: '28px auto',
                background: '#1e293b',
                border: '1.5px solid #f59e0b',
                borderRadius: '14px',
                padding: '22px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#fbbf24', fontWeight: 800, fontSize: '16px' }}>
                <AlertTriangle size={20} /> Ambiguous Customer Identity — Resolution Required
              </div>
              <div style={{ fontSize: '13px', color: '#e2e8f0', lineHeight: 1.5 }}>
                {summary?.profile.identity_warning ||
                  'Multiple customer accounts match this phone number. Account details, loyalty balances, and order linking are withheld until an authorized manager explicitly resolves the account.'}
              </div>
              {summary?.disambiguation_candidates && summary.disambiguation_candidates.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 700 }}>
                    Manager Resolution — Select Account to Inspect:
                  </div>
                  {summary.disambiguation_candidates.map((cand) => (
                    <button
                      key={cand.customer_id}
                      type="button"
                      onClick={() => void loadSummary({ customerIdOverride: cand.customer_id, resetTab: true })}
                      style={{
                        padding: '12px 14px',
                        borderRadius: '10px',
                        border: '1px solid #334155',
                        background: '#0f172a',
                        color: '#f8fafc',
                        cursor: 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        textAlign: 'left',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '14px' }}>{cand.display_name}</div>
                        <div style={{ fontSize: '12px', color: '#94a3b8', fontFamily: 'monospace' }}>
                          {cand.phone_raw} • Registered {formatDateShort(cand.created_at)}
                        </div>
                      </div>
                      <span style={{ color: '#38bdf8', fontWeight: 700, fontSize: '12px' }}>Select →</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: '12px', color: '#94a3b8', background: '#0f172a', padding: '12px', borderRadius: '10px' }}>
                  Please ask a floor supervisor or manager to resolve this duplicate phone number before linking an order or viewing account details.
                </div>
              )}
            </div>
          ) : loading && !summary ? (
            <div style={{ textAlign: 'center', padding: '48px 16px', color: '#94a3b8' }}>
              Loading Customer 360° Profile...
            </div>
          ) : (
            <>
              {/* ── TAB 1: FAVORITES ── */}
              {activeTab === 'favorites' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                        Most Frequently Ordered ({activeConceptName})
                      </h3>
                      <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
                        Sorted by completed order count, then most recent purchase. Live prices & availability applied.
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      {([
                        { id: '30d', label: 'Last 30 days' },
                        { id: '90d', label: 'Last 90 days' },
                        { id: 'all', label: 'All time' },
                      ] as Array<{ id: Customer360Period; label: string }>).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => handlePeriodChange(f.id)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            border: `1px solid ${period === f.id ? '#38bdf8' : '#334155'}`,
                            background: period === f.id ? 'rgba(56,189,248,0.18)' : '#1e293b',
                            color: period === f.id ? '#38bdf8' : '#cbd5e1',
                            fontWeight: 700,
                            fontSize: '12px',
                            cursor: 'pointer',
                          }}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {!summary?.favorites.length ? (
                    <div style={{ background: '#1e293b', borderRadius: '12px', padding: '28px', textAlign: 'center', color: '#94a3b8' }}>
                      No completed {activeConceptName} orders found in this period yet.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '12px' }}>
                      {summary.favorites.map((item) => {
                        const liveProd = catalogById.get(String(item.product_id));
                        const livePrice = liveProd
                          ? resolveEffectivePosPrice(liveProd, selectedChannel)
                          : item.current_price_usd;
                        const rawLiveImg = liveProd
                          ? resolveEffectivePosImage(liveProd, selectedChannel)
                          : item.image_url;
                        const liveImg =
                          rawLiveImg && /^(https?:\/\/|data:image\/)/i.test(String(rawLiveImg).trim())
                            ? String(rawLiveImg).trim()
                            : null;
                        const unavailable = !item.is_available || (liveProd ? isProduct86d(liveProd.id) : !liveProd);

                        return (
                          <div
                            key={item.product_id}
                            style={{
                              background: '#1e293b',
                              border: '1px solid #334155',
                              borderRadius: '12px',
                              padding: '12px',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              gap: '10px',
                              opacity: unavailable ? 0.65 : 1,
                            }}
                          >
                            <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                              {liveImg ? (
                                <img
                                  src={liveImg}
                                  alt=""
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                                  }}
                                  style={{ width: '54px', height: '54px', borderRadius: '10px', objectFit: 'cover', flexShrink: 0 }}
                                />
                              ) : (
                                <div
                                  style={{
                                    width: '54px',
                                    height: '54px',
                                    borderRadius: '10px',
                                    background: '#0f172a',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: '#64748b',
                                    flexShrink: 0,
                                  }}
                                >
                                  <Star size={20} />
                                </div>
                              )}
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontWeight: 700, fontSize: '14px', color: '#f8fafc' }}>
                                  {liveProd?.name || item.product_name}
                                </div>
                                <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
                                  Ordered <strong style={{ color: '#38bdf8' }}>{item.times_ordered}×</strong> ({item.total_quantity} qty)
                                </div>
                                <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                                  Last: {formatDateShort(item.last_purchase_date)}
                                </div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                              <div>
                                <div style={{ fontSize: '15px', fontWeight: 800, color: '#34d399' }}>
                                  ${Number(livePrice || 0).toFixed(2)}
                                </div>
                                <div style={{ fontSize: '11px', fontWeight: 700, color: unavailable ? '#f87171' : '#4ade80' }}>
                                  {unavailable ? 'Unavailable / 86' : 'Available'}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={unavailable}
                                onClick={() => handleQuickAddInsightProduct(item)}
                                style={{
                                  padding: '8px 12px',
                                  borderRadius: '8px',
                                  border: 'none',
                                  background: unavailable ? '#334155' : '#0284c7',
                                  color: '#ffffff',
                                  fontWeight: 700,
                                  fontSize: '12px',
                                  cursor: unavailable ? 'not-allowed' : 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                }}
                              >
                                <Plus size={14} /> Add to Cart
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ── TAB 2: RECENTLY ORDERED ── */}
              {activeTab === 'recently_ordered' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                    Recently Ordered Items ({activeConceptName})
                  </h3>
                  {!summary?.recently_ordered.length ? (
                    <div style={{ background: '#1e293b', borderRadius: '12px', padding: '28px', textAlign: 'center', color: '#94a3b8' }}>
                      No recently ordered items found for {activeConceptName}.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {summary.recently_ordered.map((item) => {
                        const liveProd = catalogById.get(String(item.product_id));
                        const livePrice = liveProd
                          ? resolveEffectivePosPrice(liveProd, selectedChannel)
                          : item.current_price_usd;
                        const unavailable = !item.is_available || (liveProd ? isProduct86d(liveProd.id) : !liveProd);

                        return (
                          <div
                            key={item.product_id}
                            style={{
                              background: '#1e293b',
                              border: '1px solid #334155',
                              borderRadius: '10px',
                              padding: '12px 14px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '12px',
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 700, fontSize: '14px' }}>{liveProd?.name || item.product_name}</div>
                              <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
                                Last ordered {formatDateShort(item.last_purchase_date)} • {item.times_ordered} orders ({item.total_quantity} qty)
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontWeight: 800, color: '#34d399', fontSize: '14px' }}>
                                  ${Number(livePrice || 0).toFixed(2)}
                                </div>
                                <div style={{ fontSize: '11px', color: unavailable ? '#f87171' : '#4ade80' }}>
                                  {unavailable ? 'Unavailable' : 'Available'}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={unavailable}
                                onClick={() => handleQuickAddInsightProduct(item)}
                                style={{
                                  padding: '8px 12px',
                                  borderRadius: '8px',
                                  border: 'none',
                                  background: unavailable ? '#334155' : '#0284c7',
                                  color: '#ffffff',
                                  fontWeight: 700,
                                  fontSize: '12px',
                                  cursor: unavailable ? 'not-allowed' : 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                }}
                              >
                                <Plus size={14} /> Add
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ── TAB 3: ORDER HISTORY ── */}
              {activeTab === 'order_history' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                        Order History ({ordersTotalCount})
                      </h3>
                      <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
                        Repeat Order uses current prices, availability & valid customizations (never old discounts or loyalty auth).
                      </div>
                    </div>
                    {summary?.permissions.can_view_cross_concept && (
                      <div style={{ display: 'inline-flex', background: '#1e293b', borderRadius: '8px', padding: '3px', border: '1px solid #334155' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setConceptScope('active');
                            void loadOrdersPage(1, 'active');
                          }}
                          style={{
                            padding: '5px 10px',
                            borderRadius: '6px',
                            border: 'none',
                            background: conceptScope === 'active' ? '#0284c7' : 'transparent',
                            color: conceptScope === 'active' ? '#fff' : '#94a3b8',
                            fontWeight: 700,
                            fontSize: '12px',
                            cursor: 'pointer',
                          }}
                        >
                          {activeConceptName} Only
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConceptScope('all');
                            void loadOrdersPage(1, 'all');
                          }}
                          style={{
                            padding: '5px 10px',
                            borderRadius: '6px',
                            border: 'none',
                            background: conceptScope === 'all' ? '#0284c7' : 'transparent',
                            color: conceptScope === 'all' ? '#fff' : '#94a3b8',
                            fontWeight: 700,
                            fontSize: '12px',
                            cursor: 'pointer',
                          }}
                        >
                          All Concepts
                        </button>
                      </div>
                    )}
                  </div>

                  {ordersLoading && orders.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '32px', color: '#94a3b8' }}>Loading order history...</div>
                  ) : orders.length === 0 ? (
                    <div style={{ background: '#1e293b', borderRadius: '12px', padding: '28px', textAlign: 'center', color: '#94a3b8' }}>
                      No previous orders found.
                    </div>
                  ) : (
                    <>
                      {orders.map((ord) => (
                        <div
                          key={String(ord.id)}
                          style={{
                            background: '#1e293b',
                            border: '1px solid #334155',
                            borderRadius: '12px',
                            padding: '14px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '10px',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <span style={{ fontWeight: 800, fontSize: '14px', color: '#f8fafc' }}>
                                  {ord.invoice_reference}
                                </span>
                                <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, background: '#0f172a', color: '#38bdf8' }}>
                                  {ord.concept_name}
                                </span>
                                <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, background: '#0f172a', color: '#cbd5e1' }}>
                                  {ord.order_channel}
                                </span>
                                <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, background: 'rgba(16,185,129,0.16)', color: '#6ee7b7' }}>
                                  {ord.status}
                                </span>
                              </div>
                              <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                                {formatDateTime(ord.created_at)}
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontWeight: 800, fontSize: '15px', color: '#f8fafc' }}>
                                  ${ord.total_amount_usd.toFixed(2)}
                                </div>
                                {ord.amount_refunded_usd > 0 && (
                                  <div style={{ fontSize: '11px', color: '#fca5a5' }}>
                                    Refunded: −${ord.amount_refunded_usd.toFixed(2)}
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={!ord.repeatable_in_active_concept}
                                onClick={() => handleRepeatHistoricalOrder(ord)}
                                title={
                                  ord.repeatable_in_active_concept
                                    ? 'Repeat order with current prices & availability'
                                    : `Switch to ${ord.concept_name} to repeat this order`
                                }
                                style={{
                                  padding: '8px 12px',
                                  borderRadius: '8px',
                                  border: 'none',
                                  background: ord.repeatable_in_active_concept ? '#0284c7' : '#334155',
                                  color: '#fff',
                                  fontWeight: 700,
                                  fontSize: '12px',
                                  cursor: ord.repeatable_in_active_concept ? 'pointer' : 'not-allowed',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                }}
                              >
                                <RotateCcw size={13} /> Repeat Order
                              </button>
                            </div>
                          </div>

                          <div style={{ borderTop: '1px solid #334155', paddingTop: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {ord.items.map((it) => (
                              <div key={String(it.id)} style={{ fontSize: '13px', color: '#e2e8f0', display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                                <div>
                                  <strong>{it.quantity}×</strong> {it.product_name}
                                  {it.customizations.length > 0 && (
                                    <span style={{ color: '#94a3b8', fontSize: '12px' }}>
                                      {' '}
                                      ({it.customizations.map((c) => c.name || '').filter(Boolean).join(', ')})
                                    </span>
                                  )}
                                </div>
                                <span style={{ color: '#94a3b8' }}>${it.total_price_usd.toFixed(2)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}

                      {ordersHasMore && (
                        <button
                          type="button"
                          disabled={ordersLoading}
                          onClick={() => void loadOrdersPage(ordersPage + 1)}
                          style={{
                            padding: '10px',
                            borderRadius: '10px',
                            border: '1px solid #334155',
                            background: '#1e293b',
                            color: '#38bdf8',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {ordersLoading ? 'Loading...' : 'Load More Orders'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* ── TAB 4: ADDRESSES ── */}
              {activeTab === 'addresses' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>Saved Delivery Addresses</h3>
                    {summary?.profile.customer_id && summary.permissions.can_manage_addresses && (
                      <button
                        type="button"
                        onClick={() => openAddressForm()}
                        style={{
                          padding: '8px 12px',
                          borderRadius: '8px',
                          border: 'none',
                          background: '#0284c7',
                          color: '#fff',
                          fontWeight: 700,
                          fontSize: '12px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}
                      >
                        <Plus size={14} /> Add Address
                      </button>
                    )}
                  </div>

                  {editingAddressId && (
                    <form
                      onSubmit={handleSaveAddress}
                      style={{
                        background: '#1e293b',
                        border: '1px solid #38bdf8',
                        borderRadius: '12px',
                        padding: '14px',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                        gap: '10px',
                      }}
                    >
                      <input
                        placeholder="Label (Home, Work...)"
                        value={addrForm.label}
                        onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })}
                        style={inputStyle}
                      />
                      <input
                        placeholder="Area (e.g. Badaro, Achrafieh)"
                        value={addrForm.area}
                        onChange={(e) => setAddrForm({ ...addrForm, area: e.target.value })}
                        style={inputStyle}
                      />
                      <input
                        placeholder="Street"
                        value={addrForm.street}
                        onChange={(e) => setAddrForm({ ...addrForm, street: e.target.value })}
                        style={inputStyle}
                      />
                      <input
                        placeholder="Building"
                        value={addrForm.building}
                        onChange={(e) => setAddrForm({ ...addrForm, building: e.target.value })}
                        style={inputStyle}
                      />
                      <input
                        placeholder="Floor"
                        value={addrForm.floor}
                        onChange={(e) => setAddrForm({ ...addrForm, floor: e.target.value })}
                        style={inputStyle}
                      />
                      <input
                        placeholder="Apartment"
                        value={addrForm.apartment}
                        onChange={(e) => setAddrForm({ ...addrForm, apartment: e.target.value })}
                        style={inputStyle}
                      />
                      <input
                        placeholder="Delivery Instructions (intercom, landmark...)"
                        value={addrForm.delivery_instructions}
                        onChange={(e) => setAddrForm({ ...addrForm, delivery_instructions: e.target.value })}
                        style={{ ...inputStyle, gridColumn: '1 / -1' }}
                      />
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', gridColumn: '1 / -1' }}>
                        <input
                          type="checkbox"
                          checked={addrForm.is_default}
                          onChange={(e) => setAddrForm({ ...addrForm, is_default: e.target.checked })}
                        />
                        Set as default delivery address
                      </label>
                      <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          onClick={() => setEditingAddressId(null)}
                          style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #475569', background: 'transparent', color: '#cbd5e1', cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingAddress}
                          style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#10b981', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                        >
                          {savingAddress ? 'Saving...' : 'Save Address'}
                        </button>
                      </div>
                    </form>
                  )}

                  {!summary?.addresses.length ? (
                    <div style={{ background: '#1e293b', borderRadius: '12px', padding: '28px', textAlign: 'center', color: '#94a3b8' }}>
                      No saved delivery addresses yet.
                    </div>
                  ) : (
                    summary.addresses.map((addr) => (
                      <div
                        key={addr.id}
                        style={{
                          background: '#1e293b',
                          border: `1.5px solid ${selectedAddrId === addr.id ? '#38bdf8' : '#334155'}`,
                          borderRadius: '12px',
                          padding: '14px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '12px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <strong style={{ fontSize: '14px' }}>{addr.label}</strong>
                            {addr.is_default && (
                              <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, background: 'rgba(16,185,129,0.18)', color: '#34d399' }}>
                                Default
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '13px', color: '#e2e8f0' }}>{addr.display_address}</div>
                          <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                            {[
                              addr.area && `Area: ${addr.area}`,
                              addr.street && `Street: ${addr.street}`,
                              addr.building && `Bldg: ${addr.building}`,
                              addr.floor && `Floor: ${addr.floor}`,
                              addr.apartment && `Apt: ${addr.apartment}`,
                            ]
                              .filter(Boolean)
                              .join(' • ')}
                          </div>
                          {addr.delivery_instructions && (
                            <div style={{ fontSize: '12px', color: '#fcd34d', marginTop: '2px' }}>
                              Instructions: {addr.delivery_instructions}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '8px' }}>
                          {summary.permissions.can_manage_addresses && (
                            <button
                              type="button"
                              onClick={() => openAddressForm(addr)}
                              style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #475569', background: '#0f172a', color: '#cbd5e1', fontSize: '12px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            >
                              <Edit3 size={13} /> Edit
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={cartProtectionLocked}
                            onClick={() => {
                              if (cartProtectionLocked) {
                                showToast('Active cart belongs to another order. Hold, settle, or clear the current cart first.');
                                return;
                              }
                              setSelectedAddrId(addr.id);
                              setOrderTypeChoice('delivery');
                              onSelectDeliveryAddress(addr, {
                                customerId: summary.profile.customer_id,
                                customerName: summary.profile.full_name || '',
                                customerPhone: summary.profile.phone_e164,
                              });
                              showToast(`Selected "${addr.label}" for delivery order`);
                            }}
                            style={{ padding: '7px 12px', borderRadius: '8px', border: 'none', background: cartProtectionLocked ? '#334155' : '#0284c7', color: '#fff', fontWeight: 700, fontSize: '12px', cursor: cartProtectionLocked ? 'not-allowed' : 'pointer' }}
                          >
                            Select for Delivery
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* ── TAB 5: PERSONAL INFORMATION & CUSTOMER STATS ── */}
              {activeTab === 'personal_info' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {!isKnownCustomer || !summary?.profile.customer_id ? (
                    <form
                      onSubmit={handleCreateUnknownCustomer}
                      style={{
                        background: '#1e293b',
                        border: '1.5px solid #0284c7',
                        borderRadius: '12px',
                        padding: '16px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#38bdf8', fontWeight: 800, fontSize: '15px' }}>
                        <UserPlus size={18} /> Create Customer Profile ({summary?.profile.phone_e164 || effectivePhone})
                      </div>
                      <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                        This phone number is not yet registered in canonical FLOW customer records. Create a profile below (never auto-created on ring).
                      </div>
                      <input
                        required
                        placeholder="Full Name *"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        style={inputStyle}
                      />
                      <input
                        placeholder="Delivery Address (Area, Street, Building, Floor...)"
                        value={newAddress}
                        onChange={(e) => setNewAddress(e.target.value)}
                        style={inputStyle}
                      />
                      <input
                        placeholder="Allergies / Dietary Preferences (optional)"
                        value={newAllergies}
                        onChange={(e) => setNewAllergies(e.target.value)}
                        style={inputStyle}
                      />
                      <textarea
                        placeholder="Customer Notes (optional)"
                        rows={2}
                        value={newNotes}
                        onChange={(e) => setNewNotes(e.target.value)}
                        style={inputStyle}
                      />
                      <button
                        type="submit"
                        disabled={creatingProfile}
                        style={{
                          alignSelf: 'flex-start',
                          padding: '10px 18px',
                          borderRadius: '10px',
                          border: 'none',
                          background: '#0284c7',
                          color: '#fff',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {creatingProfile ? 'Creating...' : 'Create Customer Profile'}
                      </button>
                    </form>
                  ) : (
                    <>
                      {/* Customer Statistics Section */}
                      <div>
                        <h3 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: 800 }}>Customer Statistics</h3>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px' }}>
                          <StatCard label="Completed Orders" value={String(summary.statistics.total_completed_orders)} />
                          <StatCard label="Total Net Spend" value={`$${summary.statistics.total_net_spending_usd.toFixed(2)}`} accent="#34d399" />
                          <StatCard label="Avg Order Value" value={`$${summary.statistics.average_order_value_usd.toFixed(2)}`} />
                          <StatCard label="Last 30 Days" value={`${summary.statistics.orders_last_30_days} orders`} />
                          <StatCard label="Last 90 Days" value={`${summary.statistics.orders_last_90_days} orders`} />
                          <StatCard label="Top Channel" value={summary.statistics.most_frequent_channel || '—'} />
                        </div>
                      </div>

                      {/* Personal Details Card */}
                      <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '12px', padding: '16px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800 }}>Profile Details</h3>
                          {summary.permissions.can_edit_basic_profile && !isEditingProfile && (
                            <button
                              type="button"
                              onClick={() => setIsEditingProfile(true)}
                              style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid #475569', background: '#0f172a', color: '#38bdf8', fontWeight: 700, fontSize: '12px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                            >
                              <Edit3 size={13} /> Edit Profile
                            </button>
                          )}
                        </div>

                        {isEditingProfile ? (
                          <form onSubmit={handleSaveProfileEdits} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                            <div>
                              <label style={labelStyle}>Full Name</label>
                              <input value={editForm.full_name} onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })} style={inputStyle} />
                            </div>
                            <div>
                              <label style={labelStyle}>Preferred Channel</label>
                              <select value={editForm.preferred_channel} onChange={(e) => setEditForm({ ...editForm, preferred_channel: e.target.value })} style={inputStyle}>
                                <option value="WHATSAPP">WhatsApp</option>
                                <option value="PHONE">Phone</option>
                                <option value="APP">NÉO App</option>
                                <option value="SMS">SMS</option>
                                <option value="EMAIL">Email</option>
                              </select>
                            </div>
                            {summary.permissions.can_edit_sensitive_profile && (
                              <>
                                <div>
                                  <label style={labelStyle}>Email (Manager Only)</label>
                                  <input type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} style={inputStyle} />
                                </div>
                                <div>
                                  <label style={labelStyle}>Date of Birth (Manager Only)</label>
                                  <input type="date" value={editForm.date_of_birth} onChange={(e) => setEditForm({ ...editForm, date_of_birth: e.target.value })} style={inputStyle} />
                                </div>
                              </>
                            )}
                            <div style={{ gridColumn: '1 / -1' }}>
                              <label style={labelStyle}>Explicitly Declared Allergies / Preferences</label>
                              <input value={editForm.allergies_preferences} onChange={(e) => setEditForm({ ...editForm, allergies_preferences: e.target.value })} style={inputStyle} placeholder="e.g. No peanuts, gluten-free dressing" />
                            </div>
                            <div style={{ gridColumn: '1 / -1' }}>
                              <label style={labelStyle}>Customer Notes</label>
                              <textarea rows={2} value={editForm.customer_notes} onChange={(e) => setEditForm({ ...editForm, customer_notes: e.target.value })} style={inputStyle} />
                            </div>
                            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                              <button type="button" onClick={() => setIsEditingProfile(false)} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #475569', background: 'transparent', color: '#cbd5e1', cursor: 'pointer' }}>
                                Cancel
                              </button>
                              <button type="submit" disabled={savingProfile} style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#10b981', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                                {savingProfile ? 'Saving...' : 'Save Changes'}
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px', fontSize: '13px' }}>
                            <InfoField label="Full Name" value={summary.profile.full_name || '—'} />
                            <InfoField label="Phone (E.164)" value={summary.profile.phone_e164} mono />
                            <InfoField label="Email" value={summary.profile.email || 'Not provided'} />
                            <InfoField label="Date of Birth" value={summary.profile.date_of_birth || 'Not provided'} />
                            <InfoField label="Registration Date" value={formatDateShort(summary.profile.registration_date)} />
                            <InfoField label="NÉO App Status" value={summary.profile.neo_app_registered ? 'Registered (App User)' : 'Not Registered on App'} />
                            <InfoField label="Loyalty Membership" value={summary.profile.loyalty_member ? `Member (${summary.profile.loyalty_status})` : 'Not Enrolled'} />
                            <InfoField label="Preferred Channel" value={summary.profile.preferred_channel} />
                            <div style={{ gridColumn: '1 / -1' }}>
                              <InfoField label="Allergies & Preferences" value={summary.profile.allergies_preferences || 'None declared'} />
                            </div>
                            <div style={{ gridColumn: '1 / -1' }}>
                              <InfoField label="Customer Notes" value={summary.profile.customer_notes || 'No notes'} />
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ── TAB 6: LOYALTY ── */}
              {activeTab === 'loyalty' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {/* Security Policy Banner */}
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: '10px',
                      background: 'rgba(245, 158, 11, 0.12)',
                      border: '1px solid rgba(245, 158, 11, 0.4)',
                      color: '#fcd34d',
                      fontSize: '12px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <Lock size={15} style={{ flexShrink: 0 }} />
                    <span>
                      <strong>Security Policy:</strong> Caller ID recognition alone never authorizes spending points. Customer must explicitly approve redemptions via NÉO App or WhatsApp OTP.
                    </span>
                  </div>

                  {activeLoyalty?.available === false ? (
                    <div style={{ background: '#1e293b', borderRadius: '12px', padding: '24px', color: '#fca5a5', display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <ShieldAlert size={20} />
                      <span>{activeLoyalty.unavailable_reason || 'FLOW Loyalty is temporarily unavailable. POS ordering remains unaffected.'}</span>
                    </div>
                  ) : activeLoyalty?.is_neo_only_restriction ? (
                    <div style={{ background: '#1e293b', borderRadius: '12px', padding: '24px', color: '#cbd5e1' }}>
                      FLOW Loyalty is currently exclusive to <strong>NÉO</strong>. Switch POS concept to NÉO to view or initiate loyalty redemptions.
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
                        <StatCard label="Available Points" value={`${(activeLoyalty?.available_points ?? 0).toLocaleString()} pts`} accent="#fbbf24" />
                        <StatCard label="Monetary Value" value={`$${Number(activeLoyalty?.monetary_equivalent_usd ?? 0).toFixed(2)}`} accent="#34d399" />
                        <StatCard label="Reserved Points" value={`${(activeLoyalty?.reserved_points ?? 0).toLocaleString()} pts`} />
                        <StatCard
                          label="Points Expiry"
                          value={
                            activeLoyalty?.expires_at
                              ? formatDateShort(activeLoyalty.expires_at)
                              : `${activeLoyalty?.inactivity_expiration_months ?? 12} mo inactivity`
                          }
                        />
                      </div>

                      {redemptionFeedback && (
                        <div style={{ padding: '12px', borderRadius: '10px', background: 'rgba(56,189,248,0.14)', border: '1px solid #38bdf8', color: '#e0f2fe', fontSize: '13px' }}>
                          {redemptionFeedback}
                        </div>
                      )}

                      {summary?.profile.customer_id && activeLoyalty?.monetary_redemption_enabled && (
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => void handleInitiateLoyaltyRedemption('MONETARY')}
                            style={{
                              padding: '10px 14px',
                              borderRadius: '10px',
                              border: 'none',
                              background: '#1e5c4f',
                              color: '#fff',
                              fontWeight: 700,
                              fontSize: '13px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                            }}
                          >
                            <Award size={15} /> Initiate Monetary Redemption (Requires Customer Auth)
                          </button>
                        </div>
                      )}

                      {/* Redeemable Rewards */}
                      <div>
                        <h4 style={{ margin: '6px 0 8px', fontSize: '14px', fontWeight: 800 }}>Redeemable Rewards</h4>
                        {loyaltyLoading ? (
                          <div style={{ color: '#94a3b8', fontSize: '13px' }}>Loading rewards & transactions...</div>
                        ) : !activeLoyalty?.rewards?.length ? (
                          <div style={{ background: '#1e293b', borderRadius: '10px', padding: '14px', color: '#94a3b8', fontSize: '13px' }}>
                            No active product rewards available for this concept.
                          </div>
                        ) : (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '10px' }}>
                            {activeLoyalty.rewards.map((rw) => (
                              <div key={rw.id} style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '10px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <strong style={{ fontSize: '13px' }}>{rw.display_name}</strong>
                                  <span style={{ color: '#fbbf24', fontWeight: 800, fontSize: '12px' }}>{rw.points_required} pts</span>
                                </div>
                                {rw.copay_usd > 0 && (
                                  <div style={{ fontSize: '11px', color: '#94a3b8' }}>Co-pay: ${rw.copay_usd.toFixed(2)}</div>
                                )}
                                <button
                                  type="button"
                                  disabled={!rw.can_afford || !activeLoyalty.product_redemption_enabled || !summary?.profile.customer_id}
                                  onClick={() => void handleInitiateLoyaltyRedemption('PRODUCT', rw.id)}
                                  style={{
                                    padding: '7px 10px',
                                    borderRadius: '8px',
                                    border: 'none',
                                    background: rw.can_afford && activeLoyalty.product_redemption_enabled ? '#0284c7' : '#334155',
                                    color: '#fff',
                                    fontWeight: 700,
                                    fontSize: '12px',
                                    cursor: rw.can_afford && activeLoyalty.product_redemption_enabled ? 'pointer' : 'not-allowed',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '5px',
                                  }}
                                >
                                  <Gift size={13} /> {rw.can_afford ? 'Request Reward Auth' : 'Insufficient Points'}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Recent Loyalty Transactions */}
                      <div>
                        <h4 style={{ margin: '6px 0 8px', fontSize: '14px', fontWeight: 800 }}>Recent Loyalty Transactions</h4>
                        {!activeLoyalty?.recent_transactions?.length ? (
                          <div style={{ background: '#1e293b', borderRadius: '10px', padding: '14px', color: '#94a3b8', fontSize: '13px' }}>
                            No loyalty ledger transactions recorded yet.
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            {activeLoyalty.recent_transactions.map((tx) => (
                              <div
                                key={tx.id}
                                style={{
                                  background: '#1e293b',
                                  border: '1px solid #334155',
                                  borderRadius: '8px',
                                  padding: '10px 12px',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  fontSize: '12px',
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 700, color: '#f8fafc' }}>
                                    {tx.transaction_type.replace(/_/g, ' ')} {tx.pos_order_id ? `(#${tx.pos_order_id})` : ''}
                                  </div>
                                  <div style={{ color: '#94a3b8' }}>
                                    {formatDateTime(tx.created_at)} • {tx.concept_name} ({tx.sales_channel})
                                  </div>
                                </div>
                                <div style={{ fontWeight: 800, fontSize: '14px', color: tx.points_delta >= 0 ? '#4ade80' : '#f87171' }}>
                                  {tx.points_delta >= 0 ? `+${tx.points_delta}` : tx.points_delta} pts
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 11px',
  borderRadius: '8px',
  border: '1px solid #334155',
  background: '#0f172a',
  color: '#f8fafc',
  fontSize: '13px',
  boxSizing: 'border-box',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '11px',
  color: '#94a3b8',
  marginBottom: '4px',
  fontWeight: 600,
};

const StatCard: React.FC<{ label: string; value: string; accent?: string }> = ({ label, value, accent }) => (
  <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '10px', padding: '12px' }}>
    <div style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: '16px', fontWeight: 800, color: accent || '#f8fafc', marginTop: '4px' }}>{value}</div>
  </div>
);

const InfoField: React.FC<{ label: string; value: string; mono?: boolean }> = ({ label, value, mono }) => (
  <div>
    <div style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc', marginTop: '2px', fontFamily: mono ? 'monospace' : 'inherit' }}>
      {value}
    </div>
  </div>
);
