import React, { useState, useEffect, useRef } from 'react';
import { Search, Phone, User, X, Check, Delete, ArrowRight, Plus, Pencil, Save, Mail, Tag, FileText, ArrowLeft, Building2, MapPin, Hash } from 'lucide-react';
import { supabase } from '../../api/supabase';

export interface CustomerData {
  id?: string | number;
  customer_name: string;
  customer_phone: string;
  email?: string;
  notes?: string;
  delivery_address?: string;
  category?: string;
  company_name?: string;
  company_mof?: string;
  company_address?: string;
  billing_type?: 'personal' | 'company';
}

interface CustomerSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCustomer: (customer: CustomerData) => void;
  onOpenCustomer360?: (customer: CustomerData) => void;
  initialPhone?: string;
  initialName?: string;
  initialTab?: 'phone' | 'name';
  restaurantId?: string;
}

// Phone Normalization for Lebanese & International Formats
// Treats 9613123456, 96103123456, 03123456, and 3123456 as the exact same phone number
export function extractCorePhone(phone: string): { core: string; rawDigits: string; isLebanese: boolean } {
  const rawDigits = (phone || '').replace(/\D/g, '');
  if (!rawDigits) return { core: '', rawDigits: '', isLebanese: false };

  let core = rawDigits;
  let isLebanese = false;

  if (rawDigits.startsWith('9610')) {
    core = rawDigits.slice(4);
    isLebanese = true;
  } else if (rawDigits.startsWith('961')) {
    core = rawDigits.slice(3);
    isLebanese = true;
  } else if (rawDigits.startsWith('0')) {
    // Domestic Lebanese trunk 0 (e.g. 03, 01, 70, 71, etc.)
    core = rawDigits.slice(1);
    isLebanese = true;
  } else if (
    rawDigits.startsWith('3') ||
    rawDigits.startsWith('7') ||
    rawDigits.startsWith('8') ||
    rawDigits.startsWith('1') ||
    rawDigits.startsWith('4') ||
    rawDigits.startsWith('5') ||
    rawDigits.startsWith('6') ||
    rawDigits.startsWith('9')
  ) {
    core = rawDigits;
    isLebanese = true;
  } else if (rawDigits.length >= 7 && rawDigits.length <= 8) {
    core = rawDigits;
    isLebanese = true;
  }

  return { core, rawDigits, isLebanese };
}

export function getPhoneSearchVariants(phone: string): string[] {
  const { core, rawDigits } = extractCorePhone(phone);
  const variants = new Set<string>();

  if (rawDigits.length >= 2) {
    variants.add(rawDigits);
  }

  if (core && core.length >= 2) {
    variants.add(core);              // e.g. 3361515
    variants.add('0' + core);         // e.g. 03361515
    variants.add('961' + core);       // e.g. 9613361515
    variants.add('+961' + core);      // e.g. +9613361515
    variants.add('9610' + core);      // e.g. 96103361515
    variants.add('+9610' + core);     // e.g. +96103361515
  }

  return Array.from(variants);
}

export function normalizePhoneE164(phone: string): string {
  const trimmed = (phone || '').trim();
  if (!trimmed) return '';
  const { core, rawDigits, isLebanese } = extractCorePhone(trimmed);
  if (!rawDigits) return '';
  if (trimmed.startsWith('+')) {
    if (rawDigits.startsWith('9610')) return `+961${rawDigits.slice(4)}`;
    return `+${rawDigits}`;
  }
  if (rawDigits.startsWith('9610')) return `+961${rawDigits.slice(4)}`;
  if (rawDigits.startsWith('961')) return `+${rawDigits}`;
  if (isLebanese && core) return `+961${core}`;
  return `+${rawDigits}`;
}

const CUSTOMER_CATEGORIES = ['General', 'Regular', 'VIP', 'Corporate', 'Staff'];

export const CustomerSearchModal: React.FC<CustomerSearchModalProps> = ({
  isOpen,
  onClose,
  onSelectCustomer,
  onOpenCustomer360,
  initialPhone = '',
  initialName = '',
  initialTab = 'phone',
  restaurantId,
}) => {
  const [activeTab, setActiveTab] = useState<'phone' | 'name'>(initialTab);
  const [phoneQuery, setPhoneQuery] = useState(initialPhone);
  const [nameQuery, setNameQuery] = useState(initialName);
  const [searchResults, setSearchResults] = useState<CustomerData[]>([]);
  const searchRequest = useRef(0);
  const [isSearching, setIsSearching] = useState(false);

  // Add / Edit Customer Form State
  const [editorMode, setEditorMode] = useState<'none' | 'create' | 'edit'>('none');
  const [editingCustomerId, setEditingCustomerId] = useState<string | number | null>(null);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formCategory, setFormCategory] = useState('General');
  const [formNotes, setFormNotes] = useState('');
  const [formCompanyName, setFormCompanyName] = useState('');
  const [formCompanyMof, setFormCompanyMof] = useState('');
  const [formCompanyAddress, setFormCompanyAddress] = useState('');
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  const CONTACT_SELECT_FULL = 'id, name, phone_e164, email, category, notes, company_name, company_mof, company_address';
  const CONTACT_SELECT_LEGACY = 'id, name, phone_e164, email, category, notes';

  const mapContactRow = (d: any): CustomerData => ({
    id: d.id,
    customer_name: d.name || 'Unnamed Client',
    customer_phone: d.phone_e164 || '',
    email: d.email || undefined,
    notes: d.notes || undefined,
    category: d.category || undefined,
    company_name: d.company_name || undefined,
    company_mof: d.company_mof || undefined,
    company_address: d.company_address || undefined,
  });

  // Sync initial inputs if modal opens
  useEffect(() => {
    if (isOpen) {
      setPhoneQuery(initialPhone);
      setNameQuery(initialName);
      setActiveTab(initialTab);
      setEditorMode('none');
      setEditingCustomerId(null);
      setFormError(null);
      setSaveSuccessMsg(null);
      if (initialTab === 'name') searchByName(initialName);
      else searchByPhone(initialPhone);
    }
    return () => { searchRequest.current++; };
  }, [isOpen, initialPhone, initialName, initialTab]);

  // Search by Phone (considers 961..., 9610..., 03..., and 3... the same)
  const searchByPhone = async (phone: string) => {
    const request = ++searchRequest.current;
    setIsSearching(true);
    try {
      const { core, rawDigits } = extractCorePhone(phone);
      const variants = getPhoneSearchVariants(phone);

      const buildPhoneQuery = (selectCols: string) => {
        let q = supabase
          .from('whatsapp_contacts')
          .select(selectCols)
          .order('name', { ascending: true })
          .limit(30);
        if (variants.length > 0 && rawDigits.length >= 2) {
          const orClause = variants.map(v => `phone_e164.ilike.%${v}%`).join(',');
          q = q.or(orClause);
        }
        return q;
      };

      let { data, error } = await buildPhoneQuery(CONTACT_SELECT_FULL);
      if (error && String(error.message || '').toLowerCase().includes('company_')) {
        ({ data, error } = await buildPhoneQuery(CONTACT_SELECT_LEGACY));
      }

      if (request !== searchRequest.current) return;
      if (!error && data) {
        const mapped: CustomerData[] = data.map(mapContactRow);

        // Sort exact core matches to the top
        if (core.length >= 3) {
          mapped.sort((a, b) => {
            const aCore = extractCorePhone(a.customer_phone).core;
            const bCore = extractCorePhone(b.customer_phone).core;
            const aExact = aCore === core;
            const bExact = bCore === core;
            if (aExact && !bExact) return -1;
            if (!aExact && bExact) return 1;
            return (a.customer_name || '').localeCompare(b.customer_name || '');
          });
        }

        setSearchResults(mapped);
      }
    } catch (err) {
      console.warn('Phone search error:', err);
    } finally {
      if (request === searchRequest.current) setIsSearching(false);
    }
  };

  // Search by Name or Company Name
  const searchByName = async (name: string) => {
    const request = ++searchRequest.current;
    setIsSearching(true);
    try {
      const clean = name.trim();
      const buildNameQuery = (selectCols: string, includeCompanyFilter: boolean) => {
        let q = supabase
          .from('whatsapp_contacts')
          .select(selectCols)
          .order('name', { ascending: true })
          .limit(25);
        if (clean.length >= 1) {
          if (includeCompanyFilter) {
            q = q.or(`name.ilike.%${clean}%,company_name.ilike.%${clean}%`);
          } else {
            q = q.ilike('name', `%${clean}%`);
          }
        }
        return q;
      };

      let { data, error } = await buildNameQuery(CONTACT_SELECT_FULL, true);
      if (error && String(error.message || '').toLowerCase().includes('company_')) {
        ({ data, error } = await buildNameQuery(CONTACT_SELECT_LEGACY, false));
      }

      if (request !== searchRequest.current) return;
      if (!error && data) {
        setSearchResults(data.map(mapContactRow));
      }
    } catch (err) {
      console.warn('Name search error:', err);
    } finally {
      if (request === searchRequest.current) setIsSearching(false);
    }
  };

  const openCreateCustomerForm = () => {
    setEditorMode('create');
    setEditingCustomerId(null);
    setFormName(nameQuery.trim());
    setFormPhone(phoneQuery.trim());
    setFormEmail('');
    setFormCategory('General');
    setFormNotes('');
    setFormCompanyName('');
    setFormCompanyMof('');
    setFormCompanyAddress('');
    setFormError(null);
    setSaveSuccessMsg(null);
  };

  const openEditCustomerForm = (customer: CustomerData) => {
    setEditorMode('edit');
    setEditingCustomerId(customer.id ?? null);
    setFormName(customer.customer_name === 'Unnamed Client' ? '' : (customer.customer_name || ''));
    setFormPhone(customer.customer_phone || '');
    setFormEmail(customer.email || '');
    setFormCategory(customer.category || 'General');
    setFormNotes(customer.notes || '');
    setFormCompanyName(customer.company_name || '');
    setFormCompanyMof(customer.company_mof || '');
    setFormCompanyAddress(customer.company_address || '');
    setFormError(null);
    setSaveSuccessMsg(null);
  };

  const handleSaveCustomer = async (selectAfterSave: boolean, billingType: 'personal' | 'company' = 'personal') => {
    const cleanName = formName.trim();
    const rawPhone = formPhone.trim();
    const cleanCompanyName = formCompanyName.trim();
    const cleanCompanyMof = formCompanyMof.trim();
    const cleanCompanyAddress = formCompanyAddress.trim();
    if (!cleanName) {
      setFormError('Customer name is required.');
      return;
    }
    if (!rawPhone || rawPhone.replace(/\D/g, '').length < 6) {
      setFormError('A valid phone number (at least 6 digits) is required.');
      return;
    }
    if (billingType === 'company' && !cleanCompanyName) {
      setFormError('Company name is required to select Company receipt.');
      return;
    }

    const normalizedPhone = normalizePhoneE164(rawPhone);
    setIsSavingCustomer(true);
    setFormError(null);
    setSaveSuccessMsg(null);

    try {
      const nowIso = new Date().toISOString();
      let savedRecord: any = null;

      if (editorMode === 'edit' && editingCustomerId !== null) {
        const updatePayload: Record<string, any> = {
          name: cleanName,
          phone_e164: normalizedPhone,
          email: formEmail.trim() || null,
          category: formCategory.trim() || 'General',
          notes: formNotes.trim() || null,
          company_name: cleanCompanyName || null,
          company_mof: cleanCompanyMof || null,
          company_address: cleanCompanyAddress || null,
          updated_at: nowIso,
        };
        let updateRes = await supabase
          .from('whatsapp_contacts')
          .update(updatePayload)
          .eq('id', editingCustomerId)
          .select(CONTACT_SELECT_FULL)
          .single();

        if (updateRes.error && String(updateRes.error.message || '').toLowerCase().includes('company_')) {
          const { company_name: _cn, company_mof: _cm, company_address: _ca, ...legacyUpdate } = updatePayload;
          updateRes = await supabase
            .from('whatsapp_contacts')
            .update(legacyUpdate)
            .eq('id', editingCustomerId)
            .select(CONTACT_SELECT_LEGACY)
            .single();
        }

        if (updateRes.error) throw updateRes.error;
        savedRecord = updateRes.data;
      } else {
        // Check if phone already exists to avoid duplicate unique constraint errors
        const variants = getPhoneSearchVariants(normalizedPhone);
        if (variants.length > 0) {
          const { data: existingList } = await supabase
            .from('whatsapp_contacts')
            .select(CONTACT_SELECT_LEGACY)
            .or(variants.map(v => `phone_e164.ilike.%${v}%`).join(','))
            .limit(5);
          const { core } = extractCorePhone(normalizedPhone);
          const duplicate = (existingList || []).find(
            (row: any) => extractCorePhone(row.phone_e164 || '').core === core
          );
          if (duplicate) {
            setFormError(`A customer with phone ${duplicate.phone_e164} already exists (${duplicate.name || 'Unnamed'}). Click Edit on that customer to update their info.`);
            setIsSavingCustomer(false);
            return;
          }
        }

        const insertPayload: Record<string, any> = {
          name: cleanName,
          phone_e164: normalizedPhone,
          email: formEmail.trim() || null,
          category: formCategory.trim() || 'General',
          notes: formNotes.trim() || null,
          company_name: cleanCompanyName || null,
          company_mof: cleanCompanyMof || null,
          company_address: cleanCompanyAddress || null,
          whatsapp_opt_in: false,
          whatsapp_opt_in_source: 'pos_manual',
          created_at: nowIso,
          updated_at: nowIso,
        };
        if (restaurantId) {
          insertPayload.restaurant_id = restaurantId;
        }

        let insertRes = await supabase
          .from('whatsapp_contacts')
          .insert(insertPayload)
          .select(CONTACT_SELECT_FULL)
          .single();

        // Graceful fallback if whatsapp_contacts does not have restaurant_id or company_* columns yet
        if (insertRes.error) {
          const msg = String(insertRes.error.message || '').toLowerCase();
          if (msg.includes('restaurant_id') || msg.includes('company_')) {
            const fallbackPayload: Record<string, any> = { ...insertPayload };
            if (msg.includes('restaurant_id')) delete fallbackPayload.restaurant_id;
            const useLegacySelect = msg.includes('company_');
            if (useLegacySelect) {
              delete fallbackPayload.company_name;
              delete fallbackPayload.company_mof;
              delete fallbackPayload.company_address;
            }
            insertRes = await supabase
              .from('whatsapp_contacts')
              .insert(fallbackPayload)
              .select(useLegacySelect ? CONTACT_SELECT_LEGACY : CONTACT_SELECT_FULL)
              .single();
          }
        }

        if (insertRes.error) throw insertRes.error;
        savedRecord = insertRes.data;
      }

      const savedCustomer: CustomerData = {
        id: savedRecord?.id ?? editingCustomerId ?? undefined,
        customer_name: savedRecord?.name || cleanName,
        customer_phone: savedRecord?.phone_e164 || normalizedPhone,
        email: savedRecord?.email || undefined,
        notes: savedRecord?.notes || undefined,
        category: savedRecord?.category || undefined,
        company_name: savedRecord?.company_name ?? (cleanCompanyName || undefined),
        company_mof: savedRecord?.company_mof ?? (cleanCompanyMof || undefined),
        company_address: savedRecord?.company_address ?? (cleanCompanyAddress || undefined),
        billing_type: billingType === 'company' && (savedRecord?.company_name || cleanCompanyName) ? 'company' : 'personal',
      };

      // Refresh search results
      if (activeTab === 'name') {
        setNameQuery(savedCustomer.customer_name);
        await searchByName(savedCustomer.customer_name);
      } else {
        setPhoneQuery(savedCustomer.customer_phone);
        await searchByPhone(savedCustomer.customer_phone);
      }

      if (selectAfterSave) {
        onSelectCustomer(savedCustomer);
        onClose();
      } else {
        setEditorMode('none');
        setEditingCustomerId(null);
        setSaveSuccessMsg(editorMode === 'edit' ? `Updated ${savedCustomer.customer_name}` : `Added ${savedCustomer.customer_name}`);
      }
    } catch (err: any) {
      console.error('Save customer error:', err);
      setFormError(err?.message || 'Failed to save customer information.');
    } finally {
      setIsSavingCustomer(false);
    }
  };

  // Keyboard Handlers for Phone
  const handlePhoneDigit = (digit: string) => {
    const next = phoneQuery + digit;
    setPhoneQuery(next);
    searchByPhone(next);
  };

  const handlePhoneBackspace = () => {
    const next = phoneQuery.slice(0, -1);
    setPhoneQuery(next);
    searchByPhone(next);
  };

  const handlePhoneClear = () => {
    setPhoneQuery('');
    searchByPhone('');
  };

  // Keyboard Handlers for Name
  const handleNameLetter = (letter: string) => {
    const next = nameQuery + letter;
    setNameQuery(next);
    searchByName(next);
  };

  const handleNameBackspace = () => {
    const next = nameQuery.slice(0, -1);
    setNameQuery(next);
    searchByName(next);
  };

  const handleNameClear = () => {
    setNameQuery('');
    searchByName('');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-6xl h-[90vh] max-h-[780px] flex flex-col overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-150">
        {/* HEADER */}
        <div className="h-14 bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-xl p-2 bg-emerald-50 rounded-2xl border border-emerald-200 text-[#1e5c4f]">👥</span>
            <div className="min-w-0">
              <h2 className="text-base font-black text-slate-900 tracking-wide">Customers</h2>
              <p className="text-[11px] text-slate-500 font-medium truncate">Search, add, or edit customer information</p>
            </div>
          </div>

          {/* TAB SELECTOR & NEW CUSTOMER BUTTON */}
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setEditorMode('none');
                  setActiveTab('phone');
                  searchByPhone(phoneQuery);
                }}
                className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                  editorMode === 'none' && activeTab === 'phone'
                    ? 'bg-[#1e5c4f] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Phone</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditorMode('none');
                  setActiveTab('name');
                  searchByName(nameQuery);
                }}
                className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                  editorMode === 'none' && activeTab === 'name'
                    ? 'bg-[#1e5c4f] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Name</span>
              </button>
            </div>

            <button
              type="button"
              onClick={openCreateCustomerForm}
              className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs ${
                editorMode === 'create'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300'
              }`}
              title="Add a new customer to the database"
            >
              <Plus className="w-4 h-4" />
              <span>New Customer</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 flex items-center justify-center transition cursor-pointer shadow-xs"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {saveSuccessMsg && (
          <div className="px-5 py-2 bg-emerald-50 border-b border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-between">
            <span>✓ {saveSuccessMsg}</span>
            <button type="button" onClick={() => setSaveSuccessMsg(null)} className="text-emerald-700 hover:text-emerald-900 font-black cursor-pointer">✕</button>
          </div>
        )}

        {/* BODY SPLIT: KEYBOARD OR EDITOR ON LEFT, RESULTS ON RIGHT */}
        <div className="flex-1 flex overflow-hidden min-h-0">
          {/* LEFT: ADD/EDIT FORM OR TOUCH KEYBOARD (65% Width) */}
          <div className="w-[65%] p-4 bg-slate-50 border-r border-slate-200 flex flex-col justify-between overflow-y-auto">
            {editorMode !== 'none' ? (
              <div className="flex flex-col h-full justify-between gap-4">
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditorMode('none');
                          setFormError(null);
                        }}
                        className="p-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 cursor-pointer"
                        title="Back to search keypad"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <div>
                        <h3 className="text-sm font-black text-slate-900">
                          {editorMode === 'edit' ? 'Edit Customer Information' : 'Add New Customer'}
                        </h3>
                        <p className="text-[11px] text-slate-500 font-medium">
                          {editorMode === 'edit'
                            ? 'Update client details in the customer database'
                            : 'Create a new client profile in the customer database'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {formError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                      ⚠️ {formError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5 mb-1">
                        <User className="w-3.5 h-3.5 text-[#1e5c4f]" />
                        <span>Customer Name *</span>
                      </label>
                      <input
                        type="text"
                        value={formName}
                        onChange={(e) => { setFormName(e.target.value); setFormError(null); }}
                        placeholder="e.g. Karim Haddad"
                        autoFocus
                        className="w-full bg-white border-2 border-slate-200 focus:border-[#1e5c4f] rounded-xl px-3 py-2.5 text-sm font-bold text-slate-900 placeholder-slate-400 focus:outline-none shadow-xs"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5 mb-1">
                        <Phone className="w-3.5 h-3.5 text-[#1e5c4f]" />
                        <span>Phone Number *</span>
                      </label>
                      <input
                        type="tel"
                        value={formPhone}
                        onChange={(e) => { setFormPhone(e.target.value); setFormError(null); }}
                        placeholder="e.g. 03 123 456 or +961..."
                        className="w-full bg-white border-2 border-slate-200 focus:border-[#1e5c4f] rounded-xl px-3 py-2.5 text-sm font-bold font-mono text-slate-900 placeholder-slate-400 focus:outline-none shadow-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5 mb-1">
                        <Mail className="w-3.5 h-3.5 text-slate-500" />
                        <span>Email (optional)</span>
                      </label>
                      <input
                        type="email"
                        value={formEmail}
                        onChange={(e) => setFormEmail(e.target.value)}
                        placeholder="client@example.com"
                        className="w-full bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-2.5 text-sm font-medium text-slate-900 placeholder-slate-400 focus:outline-none shadow-xs"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5 mb-1">
                        <Tag className="w-3.5 h-3.5 text-slate-500" />
                        <span>Category</span>
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {CUSTOMER_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setFormCategory(cat)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-black border transition cursor-pointer ${
                              formCategory === cat
                                ? 'bg-[#1e5c4f] text-white border-[#1e5c4f]'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Company Info Section for Corporate Receipts */}
                  <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-indigo-700" />
                        <span>Company Info (For Corporate Receipts — Optional)</span>
                      </span>
                      {formCompanyName.trim() && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
                          Corporate Enabled
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1 mb-1">
                          <Building2 className="w-3 h-3 text-indigo-600" />
                          <span>Company Name</span>
                        </label>
                        <input
                          type="text"
                          value={formCompanyName}
                          onChange={(e) => { setFormCompanyName(e.target.value); setFormError(null); }}
                          placeholder="e.g. ABC Holding S.A.L."
                          className="w-full bg-white border border-indigo-200 focus:border-indigo-500 rounded-xl px-3 py-2 text-sm font-bold text-slate-900 placeholder-slate-400 focus:outline-none shadow-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1 mb-1">
                          <Hash className="w-3 h-3 text-indigo-600" />
                          <span>MOF / Tax Number</span>
                        </label>
                        <input
                          type="text"
                          value={formCompanyMof}
                          onChange={(e) => setFormCompanyMof(e.target.value)}
                          placeholder="e.g. 123456-601"
                          className="w-full bg-white border border-indigo-200 focus:border-indigo-500 rounded-xl px-3 py-2 text-sm font-mono font-bold text-slate-900 placeholder-slate-400 focus:outline-none shadow-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1 mb-1">
                        <MapPin className="w-3 h-3 text-indigo-600" />
                        <span>Company Address</span>
                      </label>
                      <input
                        type="text"
                        value={formCompanyAddress}
                        onChange={(e) => setFormCompanyAddress(e.target.value)}
                        placeholder="e.g. Downtown Beirut, Building 4, Floor 3"
                        className="w-full bg-white border border-indigo-200 focus:border-indigo-500 rounded-xl px-3 py-2 text-sm font-medium text-slate-900 placeholder-slate-400 focus:outline-none shadow-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5 mb-1">
                      <FileText className="w-3.5 h-3.5 text-slate-500" />
                      <span>Notes / Delivery Info (optional)</span>
                    </label>
                    <textarea
                      rows={2}
                      value={formNotes}
                      onChange={(e) => setFormNotes(e.target.value)}
                      placeholder="Address details, preferences, allergies, VIP notes..."
                      className="w-full bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-2 text-sm font-medium text-slate-900 placeholder-slate-400 focus:outline-none shadow-xs resize-none"
                    />
                  </div>
                </div>

                {/* Form Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    disabled={isSavingCustomer}
                    onClick={() => {
                      setEditorMode('none');
                      setFormError(null);
                    }}
                    className="px-3.5 h-11 rounded-xl bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs border border-slate-300 transition cursor-pointer shadow-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSavingCustomer}
                    onClick={() => void handleSaveCustomer(false)}
                    className="px-3.5 h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSavingCustomer ? 'Saving...' : 'Save Info'}</span>
                  </button>
                  {formCompanyName.trim() ? (
                    <>
                      <button
                        type="button"
                        disabled={isSavingCustomer}
                        onClick={() => void handleSaveCustomer(true, 'personal')}
                        className="flex-1 h-11 px-3 rounded-xl bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-xs flex items-center justify-center gap-1.5 uppercase tracking-wide transition active:scale-95 shadow-xs cursor-pointer disabled:opacity-50"
                      >
                        <User className="w-4 h-4" />
                        <span>{isSavingCustomer ? 'Saving...' : 'Save & Personal'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSavingCustomer}
                        onClick={() => void handleSaveCustomer(true, 'company')}
                        className="flex-1 h-11 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs flex items-center justify-center gap-1.5 uppercase tracking-wide transition active:scale-95 shadow-xs cursor-pointer disabled:opacity-50"
                      >
                        <Building2 className="w-4 h-4" />
                        <span>{isSavingCustomer ? 'Saving...' : 'Save & Company'}</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isSavingCustomer}
                      onClick={() => void handleSaveCustomer(true, 'personal')}
                      className="flex-1 h-11 px-4 rounded-xl bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-xs flex items-center justify-center gap-2 uppercase tracking-wider transition active:scale-95 shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                      <span>{isSavingCustomer ? 'Saving...' : 'Save & Select for Order'}</span>
                    </button>
                  )}
                </div>
              </div>
            ) : activeTab === 'phone' ? (
              /* --- PHONE TAB CONTENT --- */
              <div className="flex flex-col h-full justify-between gap-3">
                {/* Phone Display Box */}
                <div>
                  <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider block mb-1">
                    Customer Phone Number
                  </label>
                  <div className="flex items-center gap-2 bg-white border-2 border-slate-200 focus-within:border-[#1e5c4f] rounded-2xl px-3 py-2 shadow-xs">
                    <Phone className="w-5 h-5 text-[#1e5c4f] flex-shrink-0" />
                    <input
                      type="text"
                      value={phoneQuery}
                      onChange={e => {
                        setPhoneQuery(e.target.value);
                        searchByPhone(e.target.value);
                      }}
                      placeholder="Type phone digits..."
                      className="flex-1 bg-transparent text-slate-900 font-black text-xl placeholder-slate-400 focus:outline-none tracking-wider font-mono"
                      autoFocus
                    />
                    {phoneQuery && (
                      <button
                        type="button"
                        onClick={handlePhoneClear}
                        className="text-slate-400 hover:text-slate-700 text-xs px-2 py-1 cursor-pointer font-bold"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {/* Numeric Touch Keypad */}
                <div className="grid grid-cols-3 gap-2 flex-1 my-1">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '0'].map(d => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handlePhoneDigit(d)}
                      className="rounded-2xl bg-white hover:bg-slate-100 active:scale-95 text-slate-900 font-black text-2xl border border-slate-200 flex items-center justify-center transition shadow-xs cursor-pointer"
                    >
                      {d}
                    </button>
                  ))}
                  {/* Backspace Button */}
                  <button
                    type="button"
                    onClick={handlePhoneBackspace}
                    className="rounded-2xl bg-slate-100 hover:bg-rose-50 active:scale-95 text-slate-700 hover:text-rose-600 font-black text-lg border border-slate-200 flex items-center justify-center transition shadow-xs cursor-pointer"
                    title="Backspace"
                  >
                    <Delete className="w-6 h-6" />
                  </button>
                </div>

                {/* Bottom Clear & Custom Phone Action */}
                <div className="flex items-center gap-2 pt-1 flex-shrink-0">
                  <button
                    type="button"
                    onClick={handlePhoneClear}
                    className="h-11 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs border border-slate-300 uppercase transition cursor-pointer shadow-xs"
                  >
                    Clear
                  </button>
                  {phoneQuery.trim().length >= 3 && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCustomer({
                          customer_name: nameQuery.trim(),
                          customer_phone: phoneQuery.trim()
                        });
                        onClose();
                      }}
                      className="flex-1 h-11 px-4 rounded-xl bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-xs flex items-center justify-center gap-2 uppercase tracking-wider transition active:scale-95 shadow-xs cursor-pointer"
                    >
                      <span>Use Phone: {phoneQuery.trim()}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* --- NAME TAB CONTENT --- */
              <div className="flex flex-col h-full justify-between gap-3">
                {/* Name Display Box */}
                <div>
                  <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider block mb-1">
                    Customer Name
                  </label>
                  <div className="flex items-center gap-2 bg-white border-2 border-slate-200 focus-within:border-[#1e5c4f] rounded-2xl px-3 py-2 shadow-xs">
                    <User className="w-5 h-5 text-[#1e5c4f] flex-shrink-0" />
                    <input
                      type="text"
                      value={nameQuery}
                      onChange={e => {
                        setNameQuery(e.target.value);
                        searchByName(e.target.value);
                      }}
                      placeholder="Type client or company name..."
                      className="flex-1 bg-transparent text-slate-900 font-black text-lg placeholder-slate-400 focus:outline-none tracking-wide"
                      autoFocus
                    />
                    {nameQuery && (
                      <button
                        type="button"
                        onClick={handleNameClear}
                        className="text-slate-400 hover:text-slate-700 text-xs px-2 py-1 cursor-pointer font-bold"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {/* Touch QWERTY Keyboard */}
                <div className="flex flex-col gap-1.5 flex-1 justify-center my-1">
                  {/* Row 1: Q - P */}
                  <div className="grid grid-cols-10 gap-1">
                    {'QWERTYUIOP'.split('').map(letter => (
                      <button
                        key={letter}
                        type="button"
                        onClick={() => handleNameLetter(letter)}
                        className="h-12 rounded-xl bg-white hover:bg-slate-100 active:scale-95 text-slate-900 font-black text-base border border-slate-200 flex items-center justify-center transition cursor-pointer shadow-xs"
                      >
                        {letter}
                      </button>
                    ))}
                  </div>

                  {/* Row 2: A - L */}
                  <div className="grid grid-cols-9 gap-1 px-3">
                    {'ASDFGHJKL'.split('').map(letter => (
                      <button
                        key={letter}
                        type="button"
                        onClick={() => handleNameLetter(letter)}
                        className="h-12 rounded-xl bg-white hover:bg-slate-100 active:scale-95 text-slate-900 font-black text-base border border-slate-200 flex items-center justify-center transition cursor-pointer shadow-xs"
                      >
                        {letter}
                      </button>
                    ))}
                  </div>

                  {/* Row 3: Z - M */}
                  <div className="grid grid-cols-7 gap-1 px-8">
                    {'ZXCVBNM'.split('').map(letter => (
                      <button
                        key={letter}
                        type="button"
                        onClick={() => handleNameLetter(letter)}
                        className="h-12 rounded-xl bg-white hover:bg-slate-100 active:scale-95 text-slate-900 font-black text-base border border-slate-200 flex items-center justify-center transition cursor-pointer shadow-xs"
                      >
                        {letter}
                      </button>
                    ))}
                  </div>

                  {/* Row 4: Space, Backspace, Clear */}
                  <div className="flex items-center gap-1.5 mt-1">
                    <button
                      type="button"
                      onClick={handleNameClear}
                      className="w-20 h-12 rounded-xl bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs border border-slate-300 transition cursor-pointer uppercase shadow-xs"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNameLetter(' ')}
                      className="flex-1 h-12 rounded-xl bg-white hover:bg-slate-100 active:scale-95 text-slate-800 font-bold text-xs border border-slate-200 transition cursor-pointer uppercase tracking-widest shadow-xs"
                    >
                      SPACE
                    </button>
                    <button
                      type="button"
                      onClick={handleNameBackspace}
                      className="w-20 h-12 rounded-xl bg-slate-100 hover:bg-rose-50 active:scale-95 text-slate-700 hover:text-rose-600 font-black text-xs border border-slate-200 flex items-center justify-center transition cursor-pointer shadow-xs"
                      title="Backspace"
                    >
                      <Delete className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* Bottom Custom Name Action */}
                {nameQuery.trim().length >= 2 && (
                  <div className="pt-1 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCustomer({
                          customer_name: nameQuery.trim(),
                          customer_phone: phoneQuery.trim()
                        });
                        onClose();
                      }}
                      className="w-full h-11 px-4 rounded-xl bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-xs flex items-center justify-center gap-2 uppercase tracking-wider transition active:scale-95 shadow-xs cursor-pointer"
                    >
                      <span>Use Name: {nameQuery.trim()}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT: REAL-TIME MATCHES LIST (35% Width) */}
          <div className="w-[35%] flex flex-col bg-slate-100 overflow-hidden">
            {/* Results Header */}
            <div className="p-3 bg-white border-b border-slate-200 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-[#1e5c4f]" />
                <span className="text-xs font-black text-slate-900 uppercase tracking-wider">
                  Matching Clients ({searchResults.length})
                </span>
              </div>
              {isSearching && (
                <span className="text-[10px] text-emerald-800 font-bold animate-pulse">
                  Searching...
                </span>
              )}
            </div>

            {/* Results Cards List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {searchResults.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-500">
                  <User className="w-10 h-10 mb-2 stroke-[1.5] text-slate-400" />
                  <p className="font-bold text-xs text-slate-600">
                    {activeTab === 'phone'
                      ? phoneQuery
                        ? 'No client matching this phone'
                        : 'Type phone digits on keypad'
                      : nameQuery
                      ? 'No client matching this name'
                      : 'Type client name on keyboard'}
                  </p>
                  {(phoneQuery || nameQuery) && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Tap below to save this client to the database or use as a guest.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={openCreateCustomerForm}
                    className="mt-3 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add New Customer</span>
                  </button>
                </div>
              ) : (
                searchResults.map(c => {
                  const hasCompany = Boolean(c.company_name && c.company_name.trim());
                  return (
                  <div
                    key={c.id || c.customer_phone}
                    onClick={() => {
                      if (!hasCompany) {
                        onSelectCustomer({ ...c, billing_type: 'personal' });
                        onClose();
                      }
                    }}
                    className={`p-3 rounded-2xl bg-white hover:bg-slate-50 border transition flex flex-col gap-2 group shadow-xs ${
                      !hasCompany ? 'cursor-pointer active:scale-98' : ''
                    } ${
                      editorMode === 'edit' && editingCustomerId === c.id
                        ? 'border-amber-400 ring-2 ring-amber-200'
                        : hasCompany
                        ? 'border-indigo-200 hover:border-indigo-400'
                        : 'border-slate-200 hover:border-[#1e5c4f]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-black text-slate-900 text-sm truncate group-hover:text-[#1e5c4f] transition">
                            {c.customer_name}
                          </span>
                          {c.category && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold uppercase shrink-0">
                              {c.category}
                            </span>
                          )}
                        </div>
                        {hasCompany && (
                          <div className="mt-1 flex items-center gap-1.5 text-xs font-bold text-indigo-700 truncate">
                            <Building2 className="w-3.5 h-3.5 shrink-0 text-indigo-600" />
                            <span className="truncate">{c.company_name}</span>
                            {c.company_mof && (
                              <span className="text-[10px] font-mono text-indigo-500 shrink-0">
                                ({c.company_mof})
                              </span>
                            )}
                          </div>
                        )}
                        <div className="text-xs text-slate-500 font-mono mt-0.5 flex items-center gap-1.5 truncate">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{c.customer_phone || 'No phone recorded'}</span>
                        </div>
                        {c.notes && (
                          <div className="text-[11px] text-slate-400 truncate mt-0.5">
                            {c.notes}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditCustomerForm(c);
                          }}
                          title="Edit Customer Info"
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-amber-100 text-slate-600 hover:text-amber-900 border border-slate-200 hover:border-amber-300 transition cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {onOpenCustomer360 && c.customer_phone && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenCustomer360(c);
                              onClose();
                            }}
                            title="Open Customer 360° Profile"
                            className="px-2 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-black tracking-wide cursor-pointer transition"
                          >
                            360°
                          </button>
                        )}
                        {!hasCompany && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectCustomer({ ...c, billing_type: 'personal' });
                              onClose();
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-[#1e5c4f] group-hover:bg-[#16473D] text-white font-black text-xs transition flex items-center gap-1 shadow-xs cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Select</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {hasCompany && (
                      <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 mr-auto">
                          Receipt for:
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectCustomer({ ...c, billing_type: 'personal' });
                            onClose();
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-[#1e5c4f] text-[#1e5c4f] hover:text-white border border-emerald-200 hover:border-[#1e5c4f] font-black text-[11px] transition flex items-center gap-1 cursor-pointer"
                        >
                          <User className="w-3 h-3" />
                          <span>Personal</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectCustomer({ ...c, billing_type: 'company' });
                            onClose();
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[11px] transition flex items-center gap-1 shadow-xs cursor-pointer"
                        >
                          <Building2 className="w-3 h-3" />
                          <span>Company</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
