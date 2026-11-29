import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../api/client';
import { Search, Plus, Edit, Trash2, User, Phone, Calendar, Clock, X, Check, AlertTriangle, Copy, ExternalLink, Package } from 'lucide-react';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const TIME_OPTIONS = ['Same day', 'Next day', '48h', '72h', '1 Week'];

export default function SuppliersScreen({ user, permissions }: { user?: any; permissions?: any } = {}) {
  const isPrivileged = user?.role?.toLowerCase() === 'superadmin' || user?.role?.toLowerCase() === 'admin';
  const canManage = isPrivileged || !!permissions?.can_manage_suppliers;
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [catalogItems, setCatalogItems] = useState<any[]>([]);
  const [supplierItems, setSupplierItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Inactive'>('All');

  // Form Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedDays, setSelectedDays] = useState<string[]>([]);
  const [timeToDeliver, setTimeToDeliver] = useState('Next day');
  const [defaultCurrency, setDefaultCurrency] = useState<'USD' | 'LBP'>('USD');
  const [isActive, setIsActive] = useState(true);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [productDeptFilter, setProductDeptFilter] = useState('All');
  const [productViewMode, setProductViewMode] = useState<'all' | 'selected'>('all');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadSuppliers();
  }, []);

  const loadSuppliers = async () => {
    setLoading(true);
    setErrorMsg(null);
    const [supRes, itemsRes, linksRes] = await Promise.all([
      api.getSuppliers(),
      api.getAllCatalogItems(),
      api.getSupplierItems()
    ]);

    if (supRes.success && supRes.data) {
      setSuppliers(supRes.data);
    } else {
      setErrorMsg(supRes.error || 'Failed to fetch suppliers.');
    }

    if (itemsRes.success && itemsRes.data) {
      setCatalogItems(itemsRes.data);
    }

    if (linksRes.success && linksRes.data) {
      setSupplierItems(linksRes.data);
    }
    setLoading(false);
  };

  // Map supplierId -> Set of linked itemIds (union of supplier_items and items.supplier_id)
  const supplierProductsMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    const addLink = (supplierId: string | null | undefined, itemId: string | null | undefined) => {
      if (!supplierId || !itemId) return;
      if (!map.has(supplierId)) map.set(supplierId, new Set<string>());
      map.get(supplierId)!.add(itemId);
    };
    supplierItems.forEach((row: any) => addLink(row.supplier_id, row.item_id));
    catalogItems.forEach((item: any) => addLink(item.supplier_id, item.id));
    return map;
  }, [supplierItems, catalogItems]);

  const itemById = useMemo(() => {
    const map = new Map<string, any>();
    catalogItems.forEach((item: any) => map.set(item.id, item));
    return map;
  }, [catalogItems]);

  const supplierNameById = useMemo(() => {
    const map = new Map<string, string>();
    suppliers.forEach((s: any) => map.set(s.id, s.name || ''));
    return map;
  }, [suppliers]);

  const productDepartments = useMemo(() => {
    const set = new Set<string>();
    catalogItems.forEach((item: any) => {
      if (item.department) set.add(item.department);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [catalogItems]);

  const filteredModalProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const selectedSet = new Set(selectedProductIds);
    return catalogItems
      .filter((item: any) => {
        if (productViewMode === 'selected' && !selectedSet.has(item.id)) return false;
        if (productDeptFilter !== 'All' && item.department !== productDeptFilter) return false;
        if (!q) return true;
        return (
          (item.name || '').toLowerCase().includes(q) ||
          (item.department || '').toLowerCase().includes(q) ||
          (item.unit || '').toLowerCase().includes(q)
        );
      })
      .sort((a: any, b: any) => {
        const aSel = selectedSet.has(a.id) ? 0 : 1;
        const bSel = selectedSet.has(b.id) ? 0 : 1;
        if (aSel !== bSel) return aSel - bSel;
        return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
      });
  }, [catalogItems, productSearch, productDeptFilter, productViewMode, selectedProductIds]);

  const handleOpenModal = (supplier?: any) => {
    setErrorMsg(null);
    setProductSearch('');
    setProductDeptFilter('All');
    setProductViewMode('all');
    if (supplier) {
      setEditingId(supplier.id);
      setName(supplier.name || '');
      setContactName(supplier.contact_name || '');
      setPhone(supplier.phone || '');
      setSelectedDays(supplier.delivery_days ? supplier.delivery_days.split(', ').filter(Boolean) : []);
      setTimeToDeliver(supplier.time_to_deliver || 'Next day');
      setDefaultCurrency(supplier.default_currency === 'LBP' ? 'LBP' : 'USD');
      setIsActive(supplier.is_active !== false);
      const linked = supplierProductsMap.get(supplier.id);
      setSelectedProductIds(linked ? Array.from(linked) : []);
    } else {
      setEditingId(null);
      setName('');
      setContactName('');
      setPhone('');
      setSelectedDays([]);
      setTimeToDeliver('Next day');
      setDefaultCurrency('USD');
      setIsActive(true);
      setSelectedProductIds([]);
    }
    setShowModal(true);
  };

  const toggleProduct = (itemId: string) => {
    setSelectedProductIds(prev =>
      prev.includes(itemId) ? prev.filter(id => id !== itemId) : [...prev, itemId]
    );
  };

  const selectFilteredProducts = () => {
    const merged = new Set(selectedProductIds);
    filteredModalProducts.forEach((item: any) => merged.add(item.id));
    setSelectedProductIds(Array.from(merged));
  };

  const clearSelectedProducts = () => {
    setSelectedProductIds([]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      alert('Supplier name is required');
      return;
    }

    setSaving(true);
    const payload = {
      name: name.trim(),
      contact_name: contactName.trim() || null,
      phone: phone.trim() || null,
      delivery_days: selectedDays.join(', ') || null,
      time_to_deliver: timeToDeliver,
      default_currency: defaultCurrency,
      is_active: isActive
    } as any;

    if (editingId) {
      payload.id = editingId;
    }

    const res = await api.saveSupplier(payload);
    if (!res.success) {
      setSaving(false);
      alert(res.error || 'Failed to save supplier');
      return;
    }

    const savedSupplierId = res.data?.id || editingId;
    if (savedSupplierId) {
      const syncRes = await api.syncSupplierItems(savedSupplierId, selectedProductIds);
      if (!syncRes.success) {
        setSaving(false);
        alert(`Supplier saved, but failed to update products: ${syncRes.error}`);
        loadSuppliers();
        return;
      }
    }

    setSaving(false);
    setShowModal(false);
    loadSuppliers();
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to permanently delete supplier "${name}"?`)) {
      return;
    }

    const res = await api.deleteSupplier(id);
    if (res.success) {
      loadSuppliers();
    } else {
      alert(res.error || 'Failed to delete supplier');
    }
  };

  const toggleDay = (day: string) => {
    if (selectedDays.includes(day)) {
      setSelectedDays(selectedDays.filter(d => d !== day));
    } else {
      setSelectedDays([...selectedDays, day]);
    }
  };

  const selectAllDays = () => {
    if (selectedDays.length === DAYS.length) {
      setSelectedDays([]);
    } else {
      setSelectedDays([...DAYS]);
    }
  };

  const handleCopySql = () => {
    const sqlText = `CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  contact_name TEXT,
  phone TEXT,
  delivery_days TEXT,
  time_to_deliver TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Enable read access for all authenticated users" ON public.suppliers
  FOR SELECT USING (true);

CREATE POLICY "Enable write access for all authenticated users" ON public.suppliers
  FOR ALL USING (true);`;

    navigator.clipboard.writeText(sqlText);
    alert('SQL Migration Query copied to clipboard!');
  };

  // Filter and sort suppliers list
  const filteredSuppliers = suppliers.filter(s => {
    const q = searchQuery.trim().toLowerCase();
    const linkedIds = supplierProductsMap.get(s.id);
    const matchesProduct = q && linkedIds
      ? Array.from(linkedIds).some(id => (itemById.get(id)?.name || '').toLowerCase().includes(q))
      : false;

    const matchesSearch =
      !q ||
      (s.name || '').toLowerCase().includes(q) ||
      (s.contact_name || '').toLowerCase().includes(q) ||
      (s.phone || '').toLowerCase().includes(q) ||
      matchesProduct;

    const matchesStatus = 
      statusFilter === 'All' || 
      (statusFilter === 'Active' && s.is_active !== false) || 
      (statusFilter === 'Inactive' && s.is_active === false);

    return matchesSearch && matchesStatus;
  }).sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }));

  const isTableMissing = errorMsg?.includes('relation "public.suppliers" does not exist') || errorMsg?.toLowerCase().includes("public.suppliers");

  if (isTableMissing) {
    return (
      <div style={{ maxWidth: '800px', margin: '40px auto', padding: '24px' }} className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: '#be123c', marginBottom: '16px' }}>
          <AlertTriangle size={32} />
          <h2>Database Migration Required</h2>
        </div>
        <p style={{ color: '#4b5563', lineHeight: '1.6', marginBottom: '20px' }}>
          It looks like the <code>suppliers</code> table hasn't been created in your Supabase database yet. Because DDL operations require admin access, you must execute the SQL migration query manually:
        </p>

        <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '16px', marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b' }}>20260606_create_suppliers.sql</span>
            <button 
              onClick={handleCopySql}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#ffffff', border: '1px solid #cbd5e1', padding: '6px 12px', borderRadius: '6px', fontSize: '13px', cursor: 'pointer', fontWeight: 600 }}
            >
              <Copy size={14} /> Copy SQL
            </button>
          </div>
          <pre style={{ overflowX: 'auto', fontSize: '12px', color: '#1e293b', background: '#ffffff', padding: '12px', borderRadius: '6px', border: '1px solid #e2e8f0', fontFamily: 'monospace' }}>
{`CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  contact_name TEXT,
  phone TEXT,
  delivery_days TEXT,
  time_to_deliver TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Enable read access for all authenticated users" ON public.suppliers
  FOR SELECT USING (true);

CREATE POLICY "Enable write access for all authenticated users" ON public.suppliers
  FOR ALL USING (true);`}
          </pre>
        </div>

        <div style={{ display: 'flex', gap: '12px' }}>
          <a 
            href="https://supabase.com/dashboard" 
            target="_blank" 
            rel="noreferrer"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: '#1e5c4f', color: '#ffffff', padding: '10px 18px', borderRadius: '8px', textDecoration: 'none', fontWeight: 600 }}
          >
            Go to Supabase Dashboard <ExternalLink size={14} />
          </a>
          <button 
            onClick={loadSuppliers}
            style={{ background: 'transparent', border: '1px solid #cbd5e1', color: '#1e293b', padding: '10px 18px', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}
          >
            Retry Fetching Suppliers
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '8px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '26px', fontWeight: 800 }}>Suppliers</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>Manage supplier profiles, contact numbers, delivery days, and logistics lead times.</p>
        </div>
        {canManage && (
          <button 
            onClick={() => handleOpenModal()} 
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', backgroundColor: 'var(--primary)', color: 'white', border: 'none', padding: '10px 16px', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}
          >
            <Plus size={18} /> Add Supplier
          </button>
        )}
      </div>

      {/* Filters Card */}
      <div className="filters-card" style={{ padding: '16px', marginBottom: '20px', display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', background: '#f1f5f9', border: '1px solid var(--border)', borderRadius: '8px', padding: '4px 12px', flex: 1, minWidth: '240px' }}>
          <Search size={18} color="#94a3b8" style={{ marginRight: '8px' }} />
          <input
            type="text"
            placeholder="Search by supplier name, contact, phone, or product..."
            style={{ border: 'none !important', background: 'transparent !important', height: '36px !important', padding: '0 !important', flex: 1, boxShadow: 'none !important' }}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)' }}>Status:</span>
          <select 
            value={statusFilter} 
            onChange={(e: any) => setStatusFilter(e.target.value)}
            style={{ height: '36px !important', padding: '4px 12px !important' }}
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active Only</option>
            <option value="Inactive">Inactive Only</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '200px' }}>
          <div style={{ border: '4px solid #f3f3f3', borderTop: '4px solid var(--primary)', borderRadius: '50%', width: '40px', height: '40px', animation: 'spin 1s linear infinite' }} />
        </div>
      ) : errorMsg ? (
        <div style={{ color: 'var(--danger)', padding: '20px', background: '#fff0f0', borderRadius: '8px', border: '1px solid #ffcccc', textAlign: 'center' }}>
          {errorMsg}
        </div>
      ) : filteredSuppliers.length === 0 ? (
        <div style={{ background: 'white', padding: '48px', borderRadius: '12px', border: '1px solid var(--border)', textAlign: 'center', color: '#64748b' }}>
          No suppliers match your criteria. Add a new supplier to get started!
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '20px' }}>
          {filteredSuppliers.map((supplier) => (
            <div key={supplier.id} className="card" style={{ backgroundColor: 'white', padding: '20px', borderRadius: '12px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: '220px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>{supplier.name}</h3>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <span style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      padding: '3px 8px',
                      borderRadius: '8px',
                      backgroundColor: supplier.default_currency === 'LBP' ? '#fef3c7' : '#ecfdf5',
                      color: supplier.default_currency === 'LBP' ? '#92400e' : '#065f46',
                      border: `1px solid ${supplier.default_currency === 'LBP' ? '#fde68a' : '#a7f3d0'}`
                    }}>
                      {supplier.default_currency === 'LBP' ? 'LBP (L.L.)' : 'USD ($)'}
                    </span>
                    <span style={{ 
                      fontSize: '11px', 
                      fontWeight: 700, 
                      padding: '3px 8px', 
                      borderRadius: '8px', 
                      backgroundColor: supplier.is_active !== false ? '#e6f4ea' : '#fce8e6',
                      color: supplier.is_active !== false ? '#137333' : '#c5221f'
                    }}>
                      {supplier.is_active !== false ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', color: '#475569', fontSize: '13.5px', marginBottom: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <User size={15} style={{ color: '#94a3b8' }} />
                    <span>Contact: <strong>{supplier.contact_name || 'N/A'}</strong></span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Phone size={15} style={{ color: '#94a3b8' }} />
                    <span>Phone: {supplier.phone ? <a href={`tel:${supplier.phone}`} style={{ color: 'var(--primary)', textDecoration: 'none', fontWeight: 600 }}>{supplier.phone}</a> : 'N/A'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Calendar size={15} style={{ color: '#94a3b8' }} />
                    <span style={{ fontSize: '12px' }}>
                      Delivery Days: <span style={{ color: '#0f172a', fontWeight: 600 }}>{supplier.delivery_days || 'None set'}</span>
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Clock size={15} style={{ color: '#94a3b8' }} />
                    <span>Lead Time: <span style={{ color: '#1e5c4f', fontWeight: 700 }}>{supplier.time_to_deliver || 'Next day'}</span></span>
                  </div>
                  {(() => {
                    const linkedIds = Array.from(supplierProductsMap.get(supplier.id) || []);
                    const linkedItems = linkedIds
                      .map(id => itemById.get(id))
                      .filter(Boolean)
                      .sort((a: any, b: any) => (a.name || '').localeCompare(b.name || ''));
                    const preview = linkedItems.slice(0, 3);
                    const remaining = linkedItems.length - preview.length;
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px', paddingTop: '8px', borderTop: '1px dashed #e2e8f0' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Package size={15} style={{ color: '#94a3b8', flexShrink: 0 }} />
                          <span style={{ fontSize: '12.5px' }}>
                            Products:{' '}
                            <strong style={{ color: linkedItems.length > 0 ? '#0f172a' : '#94a3b8' }}>
                              {linkedItems.length > 0 ? `${linkedItems.length} product${linkedItems.length === 1 ? '' : 's'}` : 'None selected'}
                            </strong>
                          </span>
                        </div>
                        {preview.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', paddingLeft: '23px' }}>
                            {preview.map((it: any) => (
                              <span
                                key={it.id}
                                style={{
                                  fontSize: '11px',
                                  padding: '2px 7px',
                                  borderRadius: '10px',
                                  backgroundColor: it.supplier_id === supplier.id ? '#ecfdf5' : '#f1f5f9',
                                  color: it.supplier_id === supplier.id ? '#065f46' : '#334155',
                                  border: `1px solid ${it.supplier_id === supplier.id ? '#a7f3d0' : '#e2e8f0'}`,
                                  fontWeight: 600,
                                  maxWidth: '140px',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap'
                                }}
                                title={it.supplier_id === supplier.id ? `${it.name} (Default supplier)` : it.name}
                              >
                                {it.name}
                              </span>
                            ))}
                            {remaining > 0 && (
                              <span
                                style={{
                                  fontSize: '11px',
                                  padding: '2px 7px',
                                  borderRadius: '10px',
                                  backgroundColor: '#f8fafc',
                                  color: '#64748b',
                                  border: '1px solid #e2e8f0',
                                  fontWeight: 600
                                }}
                              >
                                +{remaining} more
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {canManage && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid #f1f5f9', paddingTop: '12px', marginTop: '4px' }}>
                  <button 
                    onClick={() => handleOpenModal(supplier)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'transparent', border: '1px solid #cbd5e1', padding: '6px 12px', borderRadius: '6px', fontSize: '13px', cursor: 'pointer', fontWeight: 600 }}
                  >
                    <Edit size={14} /> Edit
                  </button>
                  <button 
                    onClick={() => handleDelete(supplier.id, supplier.name)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'transparent', border: '1px solid #fecdd3', color: '#be123c', padding: '6px 12px', borderRadius: '6px', fontSize: '13px', cursor: 'pointer', fontWeight: 600 }}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="web-modal-overlay">
          <div className="web-modal" style={{ maxWidth: '680px', width: '95%', maxHeight: '90vh', overflowY: 'auto', textAlign: 'left' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 800 }}>{editingId ? 'Edit' : 'Add'} Supplier</h2>
              <button onClick={() => setShowModal(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}>
                <X size={24} />
              </button>
            </div>

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>Supplier Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Azar Trading"
                  style={{ width: '100%' }}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>Contact Name</label>
                  <input
                    type="text"
                    placeholder="e.g. John Doe"
                    style={{ width: '100%' }}
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>Phone Number</label>
                  <input
                    type="text"
                    placeholder="e.g. +961 70 123456"
                    style={{ width: '100%' }}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 700, color: '#334155' }}>Delivery Days</label>
                  <button 
                    type="button" 
                    onClick={selectAllDays} 
                    style={{ background: 'transparent', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
                  >
                    {selectedDays.length === DAYS.length ? 'Deselect All' : 'Select All'}
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  {DAYS.map((day) => {
                    const isChecked = selectedDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDay(day)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          background: isChecked ? 'var(--primary)' : '#ffffff',
                          color: isChecked ? '#ffffff' : '#334155',
                          border: '1px solid',
                          borderColor: isChecked ? 'var(--primary)' : '#cbd5e1',
                          padding: '6px 12px',
                          borderRadius: '20px',
                          fontSize: '12px',
                          fontWeight: 'bold',
                          cursor: 'pointer',
                          transform: 'none !important' // prevent scaling shift
                        }}
                      >
                        {isChecked && <Check size={12} />} {day.substring(0, 3)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px', alignItems: 'center' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>Default Currency</label>
                  <select
                    value={defaultCurrency}
                    onChange={(e) => setDefaultCurrency(e.target.value as 'USD' | 'LBP')}
                    style={{ width: '100%', fontWeight: 700 }}
                  >
                    <option value="USD">USD ($)</option>
                    <option value="LBP">LBP (L.L.)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>Time to Deliver</label>
                  <select
                    value={timeToDeliver}
                    onChange={(e) => setTimeToDeliver(e.target.value)}
                    style={{ width: '100%' }}
                  >
                    {TIME_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '20px' }}>
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  />
                  <label htmlFor="isActive" style={{ fontSize: '14px', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>Active Supplier</label>
                </div>
              </div>

              {/* Supplied Products Multi-Select */}
              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '8px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 700, color: '#334155', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Package size={15} /> Products Supplied ({selectedProductIds.length} selected)
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{ display: 'inline-flex', border: '1px solid #cbd5e1', borderRadius: '6px', overflow: 'hidden', fontSize: '11.5px', fontWeight: 700 }}>
                      <button
                        type="button"
                        onClick={() => setProductViewMode('all')}
                        style={{
                          padding: '3px 10px',
                          border: 'none',
                          cursor: 'pointer',
                          background: productViewMode === 'all' ? 'var(--primary)' : '#ffffff',
                          color: productViewMode === 'all' ? '#ffffff' : '#475569'
                        }}
                      >
                        All ({catalogItems.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setProductViewMode('selected')}
                        style={{
                          padding: '3px 10px',
                          border: 'none',
                          cursor: 'pointer',
                          background: productViewMode === 'selected' ? 'var(--primary)' : '#ffffff',
                          color: productViewMode === 'selected' ? '#ffffff' : '#475569'
                        }}
                      >
                        Selected ({selectedProductIds.length})
                      </button>
                    </div>
                  </div>
                </div>

                <p style={{ margin: '0 0 8px 0', fontSize: '11.5px', color: '#64748b' }}>
                  Select all products that can be purchased from this supplier. This will not overwrite each product&apos;s default supplier.
                </p>

                <div style={{ display: 'flex', gap: '8px', marginBottom: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '0 10px', flex: 1, minWidth: '180px' }}>
                    <Search size={14} color="#94a3b8" style={{ marginRight: '6px' }} />
                    <input
                      type="text"
                      placeholder="Search products..."
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      style={{ border: 'none !important', background: 'transparent !important', height: '32px !important', padding: '0 !important', flex: 1, fontSize: '12.5px', boxShadow: 'none !important' }}
                    />
                  </div>
                  <select
                    value={productDeptFilter}
                    onChange={(e) => setProductDeptFilter(e.target.value)}
                    style={{ height: '34px', fontSize: '12.5px', padding: '0 8px', minWidth: '130px' }}
                  >
                    <option value="All">All Departments</option>
                    {productDepartments.map(dept => (
                      <option key={dept} value={dept}>{dept}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={selectFilteredProducts}
                    style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', color: '#334155', padding: '5px 10px', borderRadius: '6px', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Select Filtered
                  </button>
                  {selectedProductIds.length > 0 && (
                    <button
                      type="button"
                      onClick={clearSelectedProducts}
                      style={{ background: 'transparent', border: '1px solid #fecdd3', color: '#be123c', padding: '5px 10px', borderRadius: '6px', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px', background: '#f8fafc' }}>
                  {filteredModalProducts.length === 0 ? (
                    <div style={{ padding: '20px', textAlign: 'center', fontSize: '12.5px', color: '#94a3b8' }}>
                      No products match your filter.
                    </div>
                  ) : (
                    filteredModalProducts.map((item: any) => {
                      const isChecked = selectedProductIds.includes(item.id);
                      const isDefaultForThis = editingId && item.supplier_id === editingId;
                      const otherDefaultName = item.supplier_id && item.supplier_id !== editingId
                        ? supplierNameById.get(item.supplier_id)
                        : null;
                      return (
                        <label
                          key={item.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            padding: '8px 12px',
                            borderBottom: '1px solid #e2e8f0',
                            backgroundColor: isChecked ? '#f0fdf4' : '#ffffff',
                            cursor: 'pointer',
                            fontSize: '13px'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleProduct(item.id)}
                              style={{ width: '16px', height: '16px', cursor: 'pointer', flexShrink: 0 }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {item.name}
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748b' }}>
                                {item.department || 'General'}{item.unit ? ` · ${item.unit}` : ''}
                              </div>
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                            {isDefaultForThis && (
                              <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 7px', borderRadius: '10px', backgroundColor: '#dcfce7', color: '#166534', border: '1px solid #86efac' }}>
                                Default Supplier
                              </span>
                            )}
                            {otherDefaultName && (
                              <span style={{ fontSize: '10.5px', fontWeight: 600, padding: '2px 7px', borderRadius: '10px', backgroundColor: '#f1f5f9', color: '#64748b', border: '1px solid #e2e8f0' }}>
                                Default: {otherDefaultName}
                              </span>
                            )}
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px', borderTop: '1px solid #e2e8f0', paddingTop: '16px' }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  style={{ background: 'transparent', border: '1px solid #cbd5e1', padding: '10px 18px', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ background: 'var(--primary)', color: 'white', border: 'none', padding: '10px 18px', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}
                  disabled={saving}
                >
                  {saving ? 'Saving...' : 'Save Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
