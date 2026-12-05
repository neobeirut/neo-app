import { useState, useEffect, useMemo, Fragment } from 'react';
import { 
  Package, 
  ClipboardList, 
  ArrowLeftRight, 
  PlusCircle, 
  Search, 
  AlertTriangle, 
  CheckCircle2, 
  TrendingDown, 
  X, 
  Save, 
  Layers,
  RefreshCw,
  Calendar,
  MapPin,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  RotateCcw
} from 'lucide-react';
import { api } from '../api/client';
import { supabase } from '../api/supabase';
import { 
  calculateMixedCount, 
  conversionFactor, 
  getConvertibleUnits, 
  formatConversionPreview 
} from '../utils/inventoryConfiguration';
import './InventoryScreen.css';

interface InventoryScreenProps {
  user: any;
  permissions?: any;
}

export default function InventoryScreen({ user }: InventoryScreenProps) {
  const [activeTab, setActiveTab] = useState<'balances' | 'stocktake' | 'adjustments' | 'transfers' | 'sync_errors'>('balances');
  
  // Data States
  const [branches, setBranches] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [catalogItems, setCatalogItems] = useState<any[]>([]);
  const [conversions, setConversions] = useState<any[]>([]);
  const [packagingOptions, setPackagingOptions] = useState<any[]>([]);
  const [stockBalances, setStockBalances] = useState<any[]>([]);
  const [stockCounts, setStockCounts] = useState<any[]>([]);
  const [stockAdjustments, setStockAdjustments] = useState<any[]>([]);
  const [stockTransfers, setStockTransfers] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Stock Sync Errors State
  const [stockSyncErrors, setStockSyncErrors] = useState<any[]>([]);
  const [syncErrorsCount, setSyncErrorsCount] = useState<number>(0);
  const [loadingSyncErrors, setLoadingSyncErrors] = useState<boolean>(false);
  const [retryingOrderId, setRetryingOrderId] = useState<string | null>(null);
  const [resolvingOrderId, setResolvingOrderId] = useState<string | null>(null);
  const [quickConversionModal, setQuickConversionModal] = useState<{
    orderId: string;
    itemId: string;
    itemName: string;
    fromUnit: string;
    toUnit: string;
    factor: number;
  } | null>(null);
  const [quickFactor, setQuickFactor] = useState<string>('750');

  // Filters
  const [selectedBranch, setSelectedBranch] = useState<string>('All');
  const [selectedLocation, setSelectedLocation] = useState<string>('All');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [stockStatusFilter, setStockStatusFilter] = useState<string>('All');

  // Modals & Data Entry States
  const [showStocktakeModal, setShowStocktakeModal] = useState<boolean>(false);
  const [showAdjustmentModal, setShowAdjustmentModal] = useState<boolean>(false);
  const [showTransferModal, setShowTransferModal] = useState<boolean>(false);
  const [showLocationManagerModal, setShowLocationManagerModal] = useState<boolean>(false);
  const [showResetStockModal, setShowResetStockModal] = useState<boolean>(false);
  const [resetBranch, setResetBranch] = useState<string>('All');
  const [resetLocation, setResetLocation] = useState<string>('All');
  const [resetReason, setResetReason] = useState<string>('');
  const [resetConfirmText, setResetConfirmText] = useState<string>('');
  const [resettingStock, setResettingStock] = useState<boolean>(false);
  const [viewDetailsModal, setViewDetailsModal] = useState<any>(null);
  const [newLocationName, setNewLocationName] = useState<string>('');
  const [newLocationDept, setNewLocationDept] = useState<string>('Kitchen');

  // Accordion Collapse & Group View States
  const [groupByMode, setGroupByMode] = useState<'date_location' | 'date_item'>('date_location');
  const [collapsedDates, setCollapsedDates] = useState<{ [key: string]: boolean }>({});
  const [collapsedLocations, setCollapsedLocations] = useState<{ [key: string]: boolean }>({});
  const [collapsedItems, setCollapsedItems] = useState<{ [key: string]: boolean }>({});

  const toggleDateCollapse = (dateKey: string) => {
    setCollapsedDates(prev => ({ ...prev, [dateKey]: !prev[dateKey] }));
  };

  const toggleLocationCollapse = (locKey: string) => {
    setCollapsedLocations(prev => ({ ...prev, [locKey]: !prev[locKey] }));
  };

  const toggleItemCollapse = (itemKey: string) => {
    setCollapsedItems(prev => ({ ...prev, [itemKey]: !prev[itemKey] }));
  };

  // Form: Stock Count Entry
  const [countHeader, setCountHeader] = useState({
    branch: '',
    location: '',
    department: 'All',
    counted_by: user?.name || user?.email || 'Admin',
    notes: ''
  });
  const [countItemsForm, setCountItemsForm] = useState<any[]>([]);

  // Form: Adjustment Entry
  const [adjustmentForm, setAdjustmentForm] = useState({
    branch: '',
    location: '',
    item_name: '',
    item_id: '',
    adjustment_type: 'Waste/Damage',
    quantity: '',
    unit: '',
    unit_cost: '0',
    reason: '',
    created_by: user?.name || user?.email || 'Admin'
  });

  // Form: Transfer Entry
  const [transferHeader, setTransferHeader] = useState({
    from_branch: '',
    from_location: '',
    to_branch: '',
    to_location: '',
    notes: '',
    created_by: user?.name || user?.email || 'Admin'
  });
  const [transferItemsForm, setTransferItemsForm] = useState<any[]>([
    { item_name: '', quantity: '', unit: '', unit_cost: '0' }
  ]);

  // Adjustment Modal Filter States
  const [adjSelectedDept, setAdjSelectedDept] = useState<string>('All');
  const [adjSelectedSubDept, setAdjSelectedSubDept] = useState<string>('All');
  const [adjItemSearch, setAdjItemSearch] = useState<string>('');

  useEffect(() => {
    loadInitialData();
  }, []);

  useEffect(() => {
    fetchStockData();
  }, [selectedBranch, selectedLocation, activeTab]);

  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [branchesRes, locsRes, itemsRes, convsRes, packsRes] = await Promise.all([
        api.getBranchesList(),
        api.getInventoryLocationsList(),
        api.getAllCatalogItems(),
        api.getInventoryUnitConversions(),
        api.getAllItemPackagingOptions()
      ]);

      if (branchesRes.data) setBranches(branchesRes.data);
      if (itemsRes.data) setCatalogItems(itemsRes.data);
      if (convsRes.data) setConversions(convsRes.data);
      if (packsRes.data) setPackagingOptions(packsRes.data);

      const DEFAULT_LOCATIONS = [
        { id: 'loc-1', name: 'Main Kitchen' },
        { id: 'loc-2', name: 'Bar' },
        { id: 'loc-3', name: 'Cold Room / Fridge' },
        { id: 'loc-4', name: 'Bar Fridge' },
        { id: 'loc-5', name: 'Dry Storage' },
        { id: 'loc-6', name: 'Main Warehouse' }
      ];

      const dbLocs = locsRes.data || [];
      const extractedIndividualLocs: any[] = [];
      (itemsRes.data || []).forEach((i: any) => {
        if (i.inventory_location) {
          i.inventory_location.split(',').forEach((sub: string) => {
            const trimmed = sub.trim();
            if (trimmed) {
              extractedIndividualLocs.push({ id: trimmed, name: trimmed });
            }
          });
        }
      });

      const locsMap = new Map();
      DEFAULT_LOCATIONS.forEach(l => locsMap.set(l.name, l));
      extractedIndividualLocs.forEach(l => locsMap.set(l.name, l));
      dbLocs.forEach((l: any) => locsMap.set(l.name, l));

      const mergedLocations = Array.from(locsMap.values());
      setLocations(mergedLocations);

      const defaultBranch = branchesRes.data?.[0]?.name || user?.branch || 'Main Branch';
      const defaultLoc = mergedLocations[0]?.name || 'Main Kitchen';

      setCountHeader(prev => ({ ...prev, branch: defaultBranch, location: defaultLoc }));
      setAdjustmentForm(prev => ({ ...prev, branch: defaultBranch, location: defaultLoc }));
      setTransferHeader(prev => ({ 
        ...prev, 
        from_branch: defaultBranch, 
        from_location: defaultLoc,
        to_branch: defaultBranch,
        to_location: mergedLocations[1]?.name || defaultLoc
      }));

      await loadStockSyncErrors(itemsRes.data || []);
    } catch (err) {
      console.error("Failed loading initial metadata", err);
    } finally {
      setLoading(false);
    }
  };

  const handleAddLocation = async () => {
    if (!newLocationName.trim()) {
      alert("Please enter a location name.");
      return;
    }
    setLoading(true);
    const res = await api.saveInventoryLocation({ 
      name: newLocationName.trim(),
      department: newLocationDept || 'Kitchen'
    });
    setLoading(false);
    if (res.success) {
      alert("Storage location added successfully!");
      setNewLocationName('');
      loadInitialData();
    } else {
      alert(`Error saving location: ${res.error}`);
    }
  };

  const handleDeleteLocation = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete storage location "${name}"?`)) return;
    setLoading(true);
    const res = await api.deleteInventoryLocation(id);
    setLoading(false);
    if (res.success) {
      alert("Location deleted.");
      loadInitialData();
    } else {
      alert(`Error deleting location: ${res.error}`);
    }
  };

  const openResetStockModal = () => {
    setResetBranch(selectedBranch || 'All');
    setResetLocation(selectedLocation || 'All');
    setResetReason('');
    setResetConfirmText('');
    setShowResetStockModal(true);
  };

  const handleResetStockToZero = async () => {
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') {
      alert('Please type RESET to confirm resetting stock to zero.');
      return;
    }

    setResettingStock(true);
    try {
      const fallbackZeroItems = catalogItems
        .filter((catItem) => {
          const matchedDisplay = displayBalances.find((d) => d.id === catItem.id);
          return matchedDisplay && Number(matchedDisplay.current_stock || 0) !== 0;
        })
        .map((catItem) => ({
          id: catItem.id,
          name: catItem.name,
          department: catItem.department,
          sub_department: catItem.sub_department,
          unit: catItem.base_unit || catItem.unit || 'pcs',
          par_level: Number(catItem.par_level || 0),
          unit_cost: Number(catItem.price_usd || catItem.unit_cost || 0),
        }));

      const res = await api.resetAllStockToZero({
        branch: resetBranch,
        location: resetLocation,
        reason: resetReason,
        created_by: user?.name || user?.email || 'Admin',
        fallbackZeroItems,
      });

      if (res.success) {
        setShowResetStockModal(false);
        setResetConfirmText('');
        setResetReason('');
        alert(`Stock reset to 0 completed. ${res.resetCount || 0} non-zero item balance(s) were zeroed and logged.`);
        await fetchStockData();
      } else {
        alert(`Error resetting stock: ${res.error}`);
      }
    } catch (err: any) {
      alert(`Error resetting stock: ${err?.message || 'Unknown error'}`);
    } finally {
      setResettingStock(false);
    }
  };

  const fetchStockData = async () => {
    setLoading(true);
    try {
      if (activeTab === 'balances') {
        const [balRes, countRes, catRes] = await Promise.all([
          api.getStockBalances(selectedBranch, selectedLocation),
          api.getStockCounts(selectedBranch),
          api.getAllCatalogItems()
        ]);
        if (balRes.data) setStockBalances(balRes.data);
        if (countRes.data) setStockCounts(countRes.data);
        if (catRes.data) setCatalogItems(catRes.data);
      } else if (activeTab === 'stocktake') {
        const res = await api.getStockCounts(selectedBranch);
        if (res.data) setStockCounts(res.data);
      } else if (activeTab === 'adjustments') {
        const res = await api.getStockAdjustments(selectedBranch);
        if (res.data) setStockAdjustments(res.data);
      } else if (activeTab === 'transfers') {
        const res = await api.getStockTransfers(selectedBranch);
        if (res.data) setStockTransfers(res.data);
      } else if (activeTab === 'sync_errors') {
        await loadStockSyncErrors();
      }
    } catch (err) {
      console.error("Failed fetching inventory stock data", err);
    } finally {
      setLoading(false);
    }
  };

  const loadStockSyncErrors = async (currentItems?: any[]) => {
    setLoadingSyncErrors(true);
    try {
      const itemsList = currentItems && currentItems.length > 0 ? currentItems : catalogItems;
      const { data, error } = await supabase
        .from('pos_orders')
        .select('id, created_at, branch_id, cashier_name, total_amount, inventory_status, inventory_error, pos_order_items(*)')
        .eq('inventory_status', 'FAILED')
        .order('id', { ascending: false });

      if (!error && data) {
        setSyncErrorsCount(data.length);
        const formatted = data.map((order: any) => {
          let cleanError = order.inventory_error || 'Stock deduction failed.';
          const uuidMatches = cleanError.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) || [];
          let matchedItem: any = null;

          for (const uuid of uuidMatches) {
            const found = itemsList.find((it: any) => it.id === uuid);
            if (found) {
              matchedItem = found;
              const itemName = found.name || found.item_name || 'Item';
              cleanError = cleanError.replaceAll(uuid, `"${itemName}"`);
            }
          }

          let conversionUnits: { from: string; to: string } | null = null;
          const convMatch = cleanError.match(/Cannot convert from (\w+) to (\w+)/i);
          if (convMatch) {
            conversionUnits = { from: convMatch[1], to: convMatch[2] };
          }

          return {
            ...order,
            cleanError,
            matchedItem,
            conversionUnits
          };
        });
        setStockSyncErrors(formatted);
      }
    } catch (err) {
      console.error('Failed to load stock sync errors:', err);
    } finally {
      setLoadingSyncErrors(false);
    }
  };

  const handleRetryOrderStock = async (orderId: number | string) => {
    setRetryingOrderId(String(orderId));
    try {
      const { data: ord } = await supabase
        .from('pos_orders')
        .select('*, pos_order_items(*)')
        .eq('id', orderId)
        .single();

      if (!ord) throw new Error('Order not found');

      const items = (ord.pos_order_items || []).map((it: any) => ({
        source_line_id: it.line_item_id || String(it.id),
        product_id: Number(it.product_id),
        quantity: Number(it.quantity || 1),
        name: it.product_name || 'Item',
        unit_price: Number(it.unit_price || 0),
        channel: 'DINE_IN',
        customizations: []
      }));

      const { data: rpcRes, error: rpcErr } = await supabase.rpc('process_sale_inventory_deduction', {
        p_order_id: String(orderId),
        p_source_type: 'POS_ORDER',
        p_raw_branch_id: String(ord.branch_id),
        p_items: items,
        p_restaurant_id: ord.restaurant_id || api.getRestaurantId(),
        p_created_by: user?.name || 'Admin'
      });

      if (rpcErr || !rpcRes?.success) {
        alert('Retry failed: ' + (rpcErr?.message || rpcRes?.error || rpcRes?.message || 'Inventory deduction rejected.'));
      } else {
        await supabase
          .from('pos_orders')
          .update({
            inventory_status: 'COMPLETED',
            inventory_error: null,
            inventory_resolved_at: new Date().toISOString()
          })
          .eq('id', orderId);

        alert(`Order #${orderId} stock deduction completed successfully!`);
        await loadStockSyncErrors();
      }
    } catch (e: any) {
      alert('Error retrying stock: ' + e.message);
    } finally {
      setRetryingOrderId(null);
    }
  };

  const handleDismissOrderStock = async (orderId: number | string) => {
    if (!window.confirm(`Dismiss stock deduction error for Order #${orderId}? Inventory will NOT be deducted for this order.`)) return;
    setResolvingOrderId(String(orderId));
    try {
      await supabase
        .from('pos_orders')
        .update({
          inventory_status: 'SKIPPED',
          inventory_error: 'Skipped by manager in Admin',
          inventory_resolved_at: new Date().toISOString()
        })
        .eq('id', orderId);

      await loadStockSyncErrors();
    } catch (e: any) {
      alert('Error: ' + e.message);
    } finally {
      setResolvingOrderId(null);
    }
  };

  const handleSaveQuickConversion = async () => {
    if (!quickConversionModal) return;
    const factorNum = Number(quickFactor);
    if (!factorNum || factorNum <= 0) {
      alert('Please enter a valid positive conversion factor (e.g. 750 for 1 bottle = 750 ml).');
      return;
    }

    try {
      const res = await api.saveItemUnitConversion({
        item_id: quickConversionModal.itemId,
        from_unit: quickConversionModal.fromUnit,
        to_unit: quickConversionModal.toUnit,
        conversion_factor: factorNum,
        conversion_type: 'item_specific'
      });

      if (res.success) {
        const orderIdToRetry = quickConversionModal.orderId;
        setQuickConversionModal(null);
        alert(`Conversion added: 1 ${quickConversionModal.fromUnit} = ${factorNum} ${quickConversionModal.toUnit} for ${quickConversionModal.itemName}. Retrying order stock deduction...`);
        if (orderIdToRetry) {
          await handleRetryOrderStock(orderIdToRetry);
        }
      } else {
        alert('Failed to save conversion: ' + res.error);
      }
    } catch (e: any) {
      alert('Error saving conversion: ' + e.message);
    }
  };

  // Setup Stocktake Form Sheet Items when opening Stocktake Modal
  const openNewStocktakeModal = () => {
    const matchedItems = catalogItems.map(item => {
      const itemName = item.name || item.item_name || item.title || item.item || 'Item';
      const baseUnit = item.base_unit || item.unit || 'pcs';
      return {
        item_id: item.id || null,
        item_name: itemName,
        department: item.department || 'General',
        base_unit: baseUnit,
        unit: baseUnit,
        par_level: item.par_level || 0,
        count_qty: '0',
        unit_cost: item.price_usd || item.unit_cost || 0,
        show_mixed: false,
        mixed_entries: [{ quantity: '0', unit: baseUnit }],
        calculated_base_qty: 0,
        breakdown_text: `0 ${baseUnit}`
      };
    });

    setCountItemsForm(matchedItems);
    setShowStocktakeModal(true);
  };

  const handleStocktakeQtyChange = (index: number, val: string) => {
    setCountItemsForm(prev => {
      const updated = [...prev];
      const item = updated[index];
      const numVal = Number(val) || 0;
      updated[index] = {
        ...item,
        count_qty: val,
        calculated_base_qty: numVal,
        breakdown_text: `${numVal} ${item.base_unit || item.unit}`,
        mixed_entries: [{ quantity: val, unit: item.base_unit || item.unit }]
      };
      return updated;
    });
  };

  const handleToggleMixedCount = (index: number) => {
    setCountItemsForm(prev => {
      const updated = [...prev];
      const item = updated[index];
      const nextShowMixed = !item.show_mixed;
      const initialEntries = item.mixed_entries && item.mixed_entries.length > 0
        ? item.mixed_entries
        : [{ quantity: item.count_qty || '0', unit: item.base_unit || item.unit }];
      const res = calculateMixedCount(initialEntries, item.item_id, item.base_unit || item.unit, conversions, packagingOptions);
      updated[index] = {
        ...item,
        show_mixed: nextShowMixed,
        mixed_entries: initialEntries,
        calculated_base_qty: res.totalBaseQty,
        breakdown_text: res.breakdownText,
        count_qty: String(res.totalBaseQty)
      };
      return updated;
    });
  };

  const handleUpdateMixedEntry = (itemIndex: number, entryIndex: number, field: 'quantity' | 'unit', value: string) => {
    setCountItemsForm(prev => {
      const updated = [...prev];
      const item = updated[itemIndex];
      const entries = [...(item.mixed_entries || [])];
      entries[entryIndex] = { ...entries[entryIndex], [field]: value };
      const res = calculateMixedCount(entries, item.item_id, item.base_unit || item.unit, conversions, packagingOptions);
      updated[itemIndex] = {
        ...item,
        mixed_entries: entries,
        calculated_base_qty: res.totalBaseQty,
        breakdown_text: res.breakdownText,
        count_qty: String(res.totalBaseQty)
      };
      return updated;
    });
  };

  const handleAddMixedEntry = (itemIndex: number) => {
    setCountItemsForm(prev => {
      const updated = [...prev];
      const item = updated[itemIndex];
      const convertible = getConvertibleUnits(item, conversions, packagingOptions);
      const nextUnit = convertible.find((u: string) => !item.mixed_entries?.some((e: any) => e.unit === u)) || convertible[0] || item.base_unit || item.unit;
      const entries = [...(item.mixed_entries || []), { quantity: '', unit: nextUnit }];
      const res = calculateMixedCount(entries, item.item_id, item.base_unit || item.unit, conversions, packagingOptions);
      updated[itemIndex] = {
        ...item,
        mixed_entries: entries,
        calculated_base_qty: res.totalBaseQty,
        breakdown_text: res.breakdownText,
        count_qty: String(res.totalBaseQty)
      };
      return updated;
    });
  };

  const handleRemoveMixedEntry = (itemIndex: number, entryIndex: number) => {
    setCountItemsForm(prev => {
      const updated = [...prev];
      const item = updated[itemIndex];
      const entries = (item.mixed_entries || []).filter((_: any, i: number) => i !== entryIndex);
      const safeEntries = entries.length > 0 ? entries : [{ quantity: '0', unit: item.base_unit || item.unit }];
      const res = calculateMixedCount(safeEntries, item.item_id, item.base_unit || item.unit, conversions, packagingOptions);
      updated[itemIndex] = {
        ...item,
        mixed_entries: safeEntries,
        calculated_base_qty: res.totalBaseQty,
        breakdown_text: res.breakdownText,
        count_qty: String(res.totalBaseQty)
      };
      return updated;
    });
  };

  const handleSaveStockCount = async () => {
    if (!countHeader.branch || !countHeader.location) {
      alert("Please select branch and location for stock count.");
      return;
    }

    const headerPayload = {
      ...countHeader,
      status: 'Completed',
      date: new Date().toISOString()
    };

    const formattedItems = countItemsForm.map(item => {
      const finalQty = item.show_mixed ? item.calculated_base_qty : Number(item.count_qty || 0);
      const notes = item.show_mixed ? `[Mixed Physical Count: ${item.breakdown_text}]` : undefined;
      return {
        ...item,
        count_qty: finalQty,
        unit: item.base_unit || item.unit,
        notes
      };
    });

    setLoading(true);
    const res = await api.saveStockCount(headerPayload, formattedItems);
    setLoading(false);

    if (res.success) {
      alert("Stock count saved successfully!");
      setShowStocktakeModal(false);
      fetchStockData();
    } else {
      alert(`Error saving stock count: ${res.error}`);
    }
  };

  // Stock Adjustment Submission
  const handleSaveAdjustment = async () => {
    if (!adjustmentForm.branch || !adjustmentForm.location || !adjustmentForm.item_name || !adjustmentForm.quantity) {
      alert("Please fill in all required adjustment fields.");
      return;
    }

    const selectedItem = catalogItems.find(i => i.id === adjustmentForm.item_id || i.name === adjustmentForm.item_name);
    const baseUnit = selectedItem?.base_unit || selectedItem?.unit || adjustmentForm.unit;
    const factor = selectedItem ? conversionFactor(selectedItem.id, adjustmentForm.unit, baseUnit, conversions, packagingOptions) : 1.0;
    const conversionValid = factor !== null;

    if (!conversionValid) {
      alert(`Cannot convert unit "${adjustmentForm.unit}" to item base unit "${baseUnit}".`);
      return;
    }

    const rawQty = Number(adjustmentForm.quantity);
    const baseQty = rawQty * (factor || 1.0);
    const cost = Number(adjustmentForm.unit_cost || 0);

    const payload = {
      ...adjustmentForm,
      quantity: Number(baseQty.toFixed(4)),
      unit: baseUnit,
      unit_cost: cost,
      total_value: baseQty * cost,
      reason: adjustmentForm.unit && adjustmentForm.unit.toLowerCase() !== baseUnit.toLowerCase()
        ? `[Input: ${rawQty} ${adjustmentForm.unit} -> ${Number(baseQty.toFixed(4))} ${baseUnit}] ${adjustmentForm.reason || ''}`.trim()
        : adjustmentForm.reason
    };

    setLoading(true);
    const res = await api.saveStockAdjustment(payload);
    setLoading(false);

    if (res.success) {
      alert("Stock adjustment recorded successfully!");
      setShowAdjustmentModal(false);
      setAdjustmentForm(prev => ({ ...prev, item_name: '', quantity: '', reason: '' }));
      fetchStockData();
    } else {
      alert(`Error recording adjustment: ${res.error}`);
    }
  };

  // Stock Transfer Submission
  const handleSaveTransfer = async () => {
    if (!transferHeader.from_branch || !transferHeader.to_branch || !transferHeader.from_location || !transferHeader.to_location) {
      alert("Please select source and destination branch and locations.");
      return;
    }
    const validItems = transferItemsForm.filter(i => i.item_name && Number(i.quantity) > 0);
    if (validItems.length === 0) {
      alert("Please add at least one valid item with quantity > 0.");
      return;
    }

    setLoading(true);
    const res = await api.saveStockTransfer(transferHeader, validItems);
    setLoading(false);

    if (res.success) {
      alert("Stock transfer completed successfully!");
      setShowTransferModal(false);
      fetchStockData();
    } else {
      alert(`Error recording transfer: ${res.error}`);
    }
  };

  // Unified Stock Ledger constructed from catalog items + latest physical counts + stock balances
  const displayBalances = useMemo(() => {
    const latestCountMap: { [itemName: string]: any } = {};
    stockCounts.forEach(sc => {
      const name = (sc.item || sc.item_name || sc.name || '').toLowerCase().trim();
      if (name && !latestCountMap[name]) {
        latestCountMap[name] = sc;
      }
    });

    const balMap: { [itemName: string]: any } = {};
    stockBalances.forEach(sb => {
      const name = (sb.item_name || sb.name || '').toLowerCase().trim();
      if (name) balMap[name] = sb;
    });

    return catalogItems.map(catItem => {
      const nameKey = (catItem.name || '').toLowerCase().trim();
      const existingBal = balMap[nameKey];
      const latestCount = latestCountMap[nameKey];

      const stockQty = existingBal?.current_stock ?? latestCount?.count_qty ?? latestCount?.actual_count_qty ?? latestCount?.quantity ?? 0;
      const unitCost = Number(catItem.price_usd || existingBal?.unit_cost || latestCount?.unit_cost || 0);
      const par = Number(catItem.par_level || existingBal?.par_level || 0);
      const lastDate = existingBal?.last_updated || latestCount?.date || latestCount?.created_at || null;

      return {
        id: catItem.id,
        item_name: catItem.name,
        department: catItem.department || 'General',
        unit: catItem.unit || 'pcs',
        par_level: par,
        current_stock: Number(stockQty),
        unit_cost: unitCost,
        valuation: Number(stockQty) * unitCost,
        last_updated: lastDate,
        branch: selectedBranch !== 'All' ? selectedBranch : (existingBal?.branch || 'Main Branch'),
        location: selectedLocation !== 'All' ? selectedLocation : (existingBal?.location || 'Main Kitchen')
      };
    });
  }, [catalogItems, stockBalances, stockCounts, selectedBranch, selectedLocation]);

  // Filtered Stock Balances List
  const filteredBalances = displayBalances.filter(item => {
    const matchesSearch = item.item_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          item.department?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDept = selectedDepartment === 'All' || item.department === selectedDepartment;
    
    let matchesStatus = true;
    const stock = Number(item.current_stock || 0);
    const par = Number(item.par_level || 0);
    if (stockStatusFilter === 'Out of Stock') matchesStatus = stock <= 0;
    else if (stockStatusFilter === 'Low Stock') matchesStatus = stock > 0 && stock <= par;
    else if (stockStatusFilter === 'In Stock') matchesStatus = stock > par;

    return matchesSearch && matchesDept && matchesStatus;
  });

  // Calculate Metrics
  const totalValuation = displayBalances.reduce((acc, item) => acc + (Number(item.current_stock || 0) * Number(item.unit_cost || 0)), 0);
  const totalItemsCount = displayBalances.length;
  const lowStockCount = displayBalances.filter(i => Number(i.current_stock || 0) <= Number(i.par_level || 0) && Number(i.current_stock || 0) > 0).length;
  const outOfStockCount = displayBalances.filter(i => Number(i.current_stock || 0) <= 0).length;

  // Group physical stock counts: Level 1 = Date, Level 2 = Location
  const groupedByDateAndLocation = useMemo(() => {
    const datesMap: {
      [dateKey: string]: {
        dateStr: string;
        totalVariance: number;
        totalSheets: number;
        locations: {
          [locName: string]: {
            locKey: string;
            location: string;
            branch: string;
            sheets: any[];
            variance: number;
          }
        }
      }
    } = {};

    stockCounts.forEach(sc => {
      const d = sc.date || sc.created_at;
      const rawDateObj = d ? new Date(d) : new Date();
      const dateKey = rawDateObj.toISOString().slice(0, 10); // YYYY-MM-DD
      const dateStr = rawDateObj.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', weekday: 'short' });
      const loc = sc.location || 'General Storage';
      const locKey = `${dateKey}__${loc}`;
      const branch = sc.branch || 'Main Branch';
      const varCost = Number(sc.variance_cost ?? sc.total_variance_cost ?? 0);

      if (!datesMap[dateKey]) {
        datesMap[dateKey] = {
          dateStr,
          totalVariance: 0,
          totalSheets: 0,
          locations: {}
        };
      }

      datesMap[dateKey].totalVariance += varCost;
      datesMap[dateKey].totalSheets += 1;

      if (!datesMap[dateKey].locations[loc]) {
        datesMap[dateKey].locations[loc] = {
          locKey,
          location: loc,
          branch,
          sheets: [],
          variance: 0
        };
      }

      datesMap[dateKey].locations[loc].sheets.push(sc);
      datesMap[dateKey].locations[loc].variance += varCost;
    });

    return Object.keys(datesMap)
      .sort((a, b) => b.localeCompare(a))
      .map(dateKey => {
        const dateGroup = datesMap[dateKey];
        return {
          dateKey,
          dateStr: dateGroup.dateStr,
          totalVariance: dateGroup.totalVariance,
          totalSheets: dateGroup.totalSheets,
          locations: Object.values(dateGroup.locations)
        };
      });
  }, [stockCounts]);

  // Group physical stock counts: Level 1 = Date, Level 2 = Item
  const groupedByDateAndItem = useMemo(() => {
    const datesMap: {
      [dateKey: string]: {
        dateStr: string;
        totalVariance: number;
        totalRecords: number;
        items: {
          [itemName: string]: {
            itemKey: string;
            itemName: string;
            department: string;
            records: any[];
            variance: number;
            totalQty: number;
          }
        }
      }
    } = {};

    stockCounts.forEach(sc => {
      const d = sc.date || sc.created_at;
      const rawDateObj = d ? new Date(d) : new Date();
      const dateKey = rawDateObj.toISOString().slice(0, 10);
      const dateStr = rawDateObj.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', weekday: 'short' });
      const itemName = sc.item || sc.item_name || sc.name || sc.count_number || 'Unnamed Item';
      const itemKey = `${dateKey}__${itemName}`;
      const varCost = Number(sc.variance_cost ?? sc.total_variance_cost ?? 0);
      const qty = Number(sc.count_qty ?? sc.actual_count_qty ?? sc.quantity ?? 0);

      if (!datesMap[dateKey]) {
        datesMap[dateKey] = {
          dateStr,
          totalVariance: 0,
          totalRecords: 0,
          items: {}
        };
      }

      datesMap[dateKey].totalVariance += varCost;
      datesMap[dateKey].totalRecords += 1;

      if (!datesMap[dateKey].items[itemName]) {
        datesMap[dateKey].items[itemName] = {
          itemKey,
          itemName,
          department: sc.department || 'General',
          records: [],
          variance: 0,
          totalQty: 0
        };
      }

      datesMap[dateKey].items[itemName].records.push(sc);
      datesMap[dateKey].items[itemName].variance += varCost;
      datesMap[dateKey].items[itemName].totalQty += qty;
    });

    return Object.keys(datesMap)
      .sort((a, b) => b.localeCompare(a))
      .map(dateKey => {
        const dateGroup = datesMap[dateKey];
        return {
          dateKey,
          dateStr: dateGroup.dateStr,
          totalVariance: dateGroup.totalVariance,
          totalRecords: dateGroup.totalRecords,
          items: Object.values(dateGroup.items)
        };
      });
  }, [stockCounts]);

  // Group Stock Count Entry Modal items by Department
  const groupedCountItemsForm = useMemo(() => {
    const depts: { [dept: string]: any[] } = {};
    countItemsForm.forEach((item, idx) => {
      const d = item.department || 'General';
      if (!depts[d]) depts[d] = [];
      depts[d].push({ ...item, originalIndex: idx });
    });
    return depts;
  }, [countItemsForm]);

  const departmentsList = Array.from(new Set(catalogItems.map(i => i.department).filter(Boolean)));

  const subDepartmentsList = Array.from(
    new Set(
      catalogItems
        .filter(i => adjSelectedDept === 'All' || i.department === adjSelectedDept)
        .map(i => i.sub_department)
        .filter(Boolean)
    )
  );

  const filteredAdjustmentCatalogItems = catalogItems.filter(item => {
    const matchesSearch = !adjItemSearch || item.name?.toLowerCase().includes(adjItemSearch.toLowerCase());
    const matchesDept = adjSelectedDept === 'All' || item.department === adjSelectedDept;
    const matchesSubDept = adjSelectedSubDept === 'All' || item.sub_department === adjSelectedSubDept;
    return matchesSearch && matchesDept && matchesSubDept;
  });

  return (
    <div className="inventory-container">
      {/* Header */}
      <div className="inventory-header">
        <div className="inventory-title-group">
          <h1>Inventory & Stock Management</h1>
          <p>Real-time stock ledger, physical stocktakes, manual stock adjustments, and internal transfers.</p>
        </div>
        <div className="inventory-actions">
          <button
            className="btn-secondary"
            onClick={openResetStockModal}
            disabled={loading}
            style={{ color: '#dc2626', borderColor: '#fca5a5', background: '#fef2f2' }}
          >
            <RotateCcw size={16} /> Reset Stock to 0
          </button>
          <button className="btn-secondary" onClick={() => setShowLocationManagerModal(true)}>
            <MapPin size={16} /> Manage Locations
          </button>
          <button className="btn-secondary" onClick={fetchStockData} disabled={loading}>
            <RefreshCw size={16} className={loading ? 'spin' : ''} /> {loading ? 'Loading...' : 'Refresh'}
          </button>
          <button className="btn-primary" onClick={openNewStocktakeModal}>
            <ClipboardList size={16} /> New Stock Count Sheet
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="inventory-tabs">
        <button 
          className={`inventory-tab-btn ${activeTab === 'balances' ? 'active' : ''}`}
          onClick={() => setActiveTab('balances')}
        >
          <Package size={18} /> Live Stock Ledger & Valuation
        </button>
        <button 
          className={`inventory-tab-btn ${activeTab === 'stocktake' ? 'active' : ''}`}
          onClick={() => setActiveTab('stocktake')}
        >
          <ClipboardList size={18} /> Physical Stock Counts (Stocktakes)
        </button>
        <button 
          className={`inventory-tab-btn ${activeTab === 'adjustments' ? 'active' : ''}`}
          onClick={() => setActiveTab('adjustments')}
        >
          <PlusCircle size={18} /> Stock Adjustments (Data Entry)
        </button>
        <button 
          className={`inventory-tab-btn ${activeTab === 'transfers' ? 'active' : ''}`}
          onClick={() => setActiveTab('transfers')}
        >
          <ArrowLeftRight size={18} /> Stock Transfers
        </button>
        <button 
          className={`inventory-tab-btn ${activeTab === 'sync_errors' ? 'active' : ''}`}
          onClick={() => setActiveTab('sync_errors')}
          style={syncErrorsCount > 0 ? { borderColor: '#f43f5e', color: activeTab === 'sync_errors' ? undefined : '#e11d48' } : {}}
        >
          <AlertTriangle size={18} color={syncErrorsCount > 0 ? '#f43f5e' : undefined} /> Stock Sync Logs & Errors
          {syncErrorsCount > 0 && (
            <span style={{ marginLeft: '8px', padding: '2px 8px', borderRadius: '12px', background: '#f43f5e', color: '#fff', fontSize: '11px', fontWeight: 800 }}>
              {syncErrorsCount}
            </span>
          )}
        </button>
      </div>

      {/* KPI Cards */}
      <div className="inventory-kpi-grid">
        <div className="inventory-kpi-card">
          <div className="inventory-kpi-icon" style={{ background: '#eff6ff', color: '#3b82f6' }}>
            <Package size={24} />
          </div>
          <div className="inventory-kpi-info">
            <h4>Total Stock Valuation</h4>
            <p>${totalValuation.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
          </div>
        </div>
        <div className="inventory-kpi-card">
          <div className="inventory-kpi-icon" style={{ background: '#f0fdf4', color: '#16a34a' }}>
            <Layers size={24} />
          </div>
          <div className="inventory-kpi-info">
            <h4>Catalog Items Tracked</h4>
            <p>{totalItemsCount} items</p>
          </div>
        </div>
        <div className="inventory-kpi-card">
          <div className="inventory-kpi-icon" style={{ background: '#fefce8', color: '#ca8a04' }}>
            <AlertTriangle size={24} />
          </div>
          <div className="inventory-kpi-info">
            <h4>Low Stock (Below Par)</h4>
            <p>{lowStockCount} items</p>
          </div>
        </div>
        <div className="inventory-kpi-card">
          <div className="inventory-kpi-icon" style={{ background: '#fef2f2', color: '#dc2626' }}>
            <TrendingDown size={24} />
          </div>
          <div className="inventory-kpi-info">
            <h4>Out of Stock (86'd)</h4>
            <p>{outOfStockCount} items</p>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="inventory-filter-bar">
        <div className="inventory-search-box">
          <Search size={16} color="#64748b" />
          <input 
            type="text" 
            placeholder="Search items or departments..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <select 
          className="inventory-filter-select"
          value={selectedBranch}
          onChange={(e) => setSelectedBranch(e.target.value)}
        >
          <option value="All">All Branches</option>
          {branches.map(b => (
            <option key={b.id || b.name} value={b.name}>{b.name}</option>
          ))}
        </select>

        <select 
          className="inventory-filter-select"
          value={selectedLocation}
          onChange={(e) => setSelectedLocation(e.target.value)}
        >
          <option value="All">All Storage Locations</option>
          {locations.map(loc => (
            <option key={loc.id || loc.name} value={loc.name}>{loc.name}</option>
          ))}
        </select>

        {activeTab === 'balances' && (
          <>
            <select 
              className="inventory-filter-select"
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
            >
              <option value="All">All Departments</option>
              {departmentsList.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>

            <select 
              className="inventory-filter-select"
              value={stockStatusFilter}
              onChange={(e) => setStockStatusFilter(e.target.value)}
            >
              <option value="All">All Stock Statuses</option>
              <option value="In Stock">In Stock</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>
          </>
        )}
      </div>

      {/* Tab 1: Stock Balances & Valuation */}
      {activeTab === 'balances' && (
        <div className="inventory-table-card">
          <table className="inventory-table">
            <thead>
              <tr>
                <th>Item Name</th>
                <th>Branch</th>
                <th>Location</th>
                <th>Department</th>
                <th>Unit</th>
                <th>Par Level</th>
                <th>Current Stock</th>
                <th>Unit Cost</th>
                <th>Stock Valuation</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredBalances.length > 0 ? (
                filteredBalances.map((item, idx) => {
                  const stock = Number(item.current_stock || 0);
                  const par = Number(item.par_level || 0);
                  const cost = Number(item.unit_cost || 0);
                  const val = stock * cost;

                  let badgeClass = 'inv-badge-green';
                  let statusText = 'In Stock';
                  if (stock <= 0) {
                    badgeClass = 'inv-badge-red';
                    statusText = 'Out of Stock';
                  } else if (stock <= par) {
                    badgeClass = 'inv-badge-yellow';
                    statusText = 'Low Stock';
                  }

                  return (
                    <tr key={item.id || idx}>
                      <td style={{ fontWeight: 600 }}>{item.item_name}</td>
                      <td>{item.branch || selectedBranch}</td>
                      <td>{item.location || selectedLocation}</td>
                      <td>{item.department || '-'}</td>
                      <td>{item.unit || 'pcs'}</td>
                      <td>{par}</td>
                      <td style={{ fontWeight: 700, color: stock <= par ? '#dc2626' : '#1e293b' }}>
                        {stock}
                      </td>
                      <td>${cost.toFixed(2)}</td>
                      <td style={{ fontWeight: 700 }}>${val.toFixed(2)}</td>
                      <td>
                        <span className={`inv-badge ${badgeClass}`}>
                          {statusText}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                    No inventory items found matching your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 2: Stocktake History (Grouped by Date & Location or Date & Item) */}
      {activeTab === 'stocktake' && (
        <div>
          {/* Group View Mode Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', background: '#ffffff', padding: '12px 16px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#64748b' }}>Group View Mode:</span>
            <button 
              className={`btn-secondary ${groupByMode === 'date_location' ? 'active-group-btn' : ''}`}
              onClick={() => setGroupByMode('date_location')}
              style={{ padding: '6px 14px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <MapPin size={14} /> Group by Date & Location
            </button>
            <button 
              className={`btn-secondary ${groupByMode === 'date_item' ? 'active-group-btn' : ''}`}
              onClick={() => setGroupByMode('date_item')}
              style={{ padding: '6px 14px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Package size={14} /> Group by Date & Item
            </button>
          </div>

          {/* MODE 1: Group by Date then Location */}
          {groupByMode === 'date_location' && (
            groupedByDateAndLocation.length > 0 ? (
              groupedByDateAndLocation.map((dateGroup) => {
                const isDateCollapsed = !!collapsedDates[dateGroup.dateKey];

                return (
                  <div key={dateGroup.dateKey} className="date-group-card">
                    {/* Level 1: Date Header (Collapsible) */}
                    <div 
                      className="date-group-header"
                      onClick={() => toggleDateCollapse(dateGroup.dateKey)}
                    >
                      <div className="inv-group-title">
                        {isDateCollapsed ? <ChevronRight size={20} color="#3b82f6" /> : <ChevronDown size={20} color="#3b82f6" />}
                        <Calendar size={18} color="#3b82f6" />
                        <h3 style={{ fontSize: '17px', fontWeight: 800 }}>{dateGroup.dateStr}</h3>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <span style={{ fontSize: '13px', color: '#64748b' }}>
                          Locations: <strong>{dateGroup.locations.length}</strong> • Records: <strong>{dateGroup.totalSheets}</strong>
                        </span>
                        <span style={{ fontSize: '14px', fontWeight: 800, color: dateGroup.totalVariance < 0 ? '#dc2626' : '#16a34a' }}>
                          Total Impact: ${dateGroup.totalVariance.toFixed(2)}
                        </span>
                      </div>
                    </div>

                    {/* Level 2: Locations under this Date */}
                    {!isDateCollapsed && (
                      <div style={{ padding: '8px 0' }}>
                        {dateGroup.locations.map((locGroup) => {
                          const isLocCollapsed = !!collapsedLocations[locGroup.locKey];

                          return (
                            <div key={locGroup.locKey} className="location-group-card">
                              {/* Location Header (Collapsible) */}
                              <div 
                                className="location-group-header"
                                onClick={() => toggleLocationCollapse(locGroup.locKey)}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                  {isLocCollapsed ? <ChevronRight size={18} color="#16a34a" /> : <ChevronDown size={18} color="#16a34a" />}
                                  <MapPin size={16} color="#16a34a" />
                                  <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#1e293b' }}>
                                    {locGroup.location}
                                  </h4>
                                  <span className="inv-badge inv-badge-blue">{locGroup.branch}</span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                                  <span style={{ fontSize: '12px', color: '#64748b' }}>
                                    Count Records: <strong>{locGroup.sheets.length}</strong>
                                  </span>
                                  <span style={{ fontSize: '13px', fontWeight: 700, color: locGroup.variance < 0 ? '#dc2626' : '#16a34a' }}>
                                    ${locGroup.variance.toFixed(2)}
                                  </span>
                                </div>
                              </div>

                              {/* Count Sheets Table under Location */}
                              {!isLocCollapsed && (
                                <table className="inventory-table">
                                  <thead>
                                    <tr>
                                      <th>Item / Count Sheet #</th>
                                      <th>Dept & Counted Qty</th>
                                      <th>Min Par Level</th>
                                      <th>Time</th>
                                      <th>Counted By</th>
                                      <th>Status</th>
                                      <th>Actions</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {locGroup.sheets.map((sc, sIdx) => {
                                      const itemName = sc.item || sc.item_name || sc.name;
                                      const titleDisplay = itemName || sc.count_number || `Count Entry #${sIdx + 1}`;
                                      const rawCountVal = sc.count_qty ?? sc.actual_count_qty;
                                      const qtyDisplay = rawCountVal !== undefined && rawCountVal !== null ? `${rawCountVal} ${sc.unit || 'pcs'}` : '-';
                                      const statusText = sc.status || 'Draft';
                                      const isComplete = ['completed', 'submitted', 'reconciled'].includes(statusText.toLowerCase());
                                      const countedBy = sc.counted_by || sc.user || sc.created_by || 'Staff';
                                      const timeStr = new Date(sc.date || sc.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

                                      return (
                                        <tr key={sc.id || sIdx}>
                                          <td style={{ fontWeight: 700, color: itemName ? '#1e293b' : '#3b82f6' }}>
                                            {titleDisplay}
                                          </td>
                                          <td>
                                            {itemName ? (
                                              <span>{sc.department || 'General'} • <strong>{qtyDisplay}</strong></span>
                                            ) : (
                                              <span>Count Sheet</span>
                                            )}
                                          </td>
                                          <td style={{ fontWeight: 600, color: '#475569' }}>{sc.par_level ?? '-'} {sc.unit || ''}</td>
                                          <td>{timeStr}</td>
                                          <td>{countedBy}</td>
                                          <td>
                                            <span className={`inv-badge ${isComplete ? 'inv-badge-green' : 'inv-badge-yellow'}`}>
                                              <CheckCircle2 size={12} /> {isComplete ? 'Completed' : statusText}
                                            </span>
                                          </td>
                                          <td>
                                            <button 
                                              className="btn-secondary"
                                              style={{ padding: '4px 10px', fontSize: '12px' }}
                                              onClick={async () => {
                                                if (itemName) {
                                                  setViewDetailsModal({ 
                                                    header: { count_number: sc.count_id || sc.count_number || titleDisplay }, 
                                                    items: [sc], 
                                                    type: 'stocktake' 
                                                  });
                                                } else {
                                                  const res = await api.getStockCountItems(sc.count_id || sc.id);
                                                  setViewDetailsModal({ header: sc, items: res.data || [], type: 'stocktake' });
                                                }
                                              }}
                                            >
                                              View Details
                                            </button>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="inventory-table-card" style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
                No physical stock count sheets logged yet. Click "New Stock Count Sheet" to submit one.
              </div>
            )
          )}

          {/* MODE 2: Group by Date then Item */}
          {groupByMode === 'date_item' && (
            groupedByDateAndItem.length > 0 ? (
              groupedByDateAndItem.map((dateGroup) => {
                const isDateCollapsed = !!collapsedDates[dateGroup.dateKey];

                return (
                  <div key={dateGroup.dateKey} className="date-group-card">
                    {/* Level 1: Date Header (Collapsible) */}
                    <div 
                      className="date-group-header"
                      onClick={() => toggleDateCollapse(dateGroup.dateKey)}
                    >
                      <div className="inv-group-title">
                        {isDateCollapsed ? <ChevronRight size={20} color="#3b82f6" /> : <ChevronDown size={20} color="#3b82f6" />}
                        <Calendar size={18} color="#3b82f6" />
                        <h3 style={{ fontSize: '17px', fontWeight: 800 }}>{dateGroup.dateStr}</h3>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <span style={{ fontSize: '13px', color: '#64748b' }}>
                          Unique Items: <strong>{dateGroup.items.length}</strong> • Total Records: <strong>{dateGroup.totalRecords}</strong>
                        </span>
                        <span style={{ fontSize: '14px', fontWeight: 800, color: dateGroup.totalVariance < 0 ? '#dc2626' : '#16a34a' }}>
                          Total Impact: ${dateGroup.totalVariance.toFixed(2)}
                        </span>
                      </div>
                    </div>

                    {/* Level 2: Items under this Date */}
                    {!isDateCollapsed && (
                      <div style={{ padding: '8px 0' }}>
                        {dateGroup.items.map((itemGroup) => {
                          const isItemCollapsed = !!collapsedItems[itemGroup.itemKey];

                          return (
                            <div key={itemGroup.itemKey} className="item-group-card">
                              {/* Item Header (Collapsible) */}
                              <div 
                                className="item-group-header"
                                onClick={() => toggleItemCollapse(itemGroup.itemKey)}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                  {isItemCollapsed ? <ChevronRight size={18} color="#3b82f6" /> : <ChevronDown size={18} color="#3b82f6" />}
                                  <Package size={16} color="#3b82f6" />
                                  <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#1e293b' }}>
                                    {itemGroup.itemName}
                                  </h4>
                                  <span className="inv-badge inv-badge-blue">{itemGroup.department}</span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                                  <span style={{ fontSize: '12px', color: '#64748b' }}>
                                    Total Qty: <strong>{itemGroup.totalQty}</strong> • Locations: <strong>{itemGroup.records.length}</strong>
                                  </span>
                                  <span style={{ fontSize: '13px', fontWeight: 700, color: itemGroup.variance < 0 ? '#dc2626' : '#16a34a' }}>
                                    ${itemGroup.variance.toFixed(2)}
                                  </span>
                                </div>
                              </div>

                              {/* Item Counts Table across Locations */}
                              {!isItemCollapsed && (
                                <table className="inventory-table">
                                  <thead>
                                    <tr>
                                      <th>Storage Location</th>
                                      <th>Branch</th>
                                      <th>Counted Physical Qty</th>
                                      <th>Min Par Level</th>
                                      <th>Time</th>
                                      <th>Counted By</th>
                                      <th>Status</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {itemGroup.records.map((rec, rIdx) => {
                                      const statusText = rec.status || 'Draft';
                                      const timeStr = new Date(rec.date || rec.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

                                      return (
                                        <tr key={rec.id || rIdx}>
                                          <td style={{ fontWeight: 700, color: '#16a34a' }}>
                                            <MapPin size={13} style={{ marginRight: '4px', verticalAlign: 'middle' }} />
                                            {rec.location || 'General Storage'}
                                          </td>
                                          <td>{rec.branch || 'Main Branch'}</td>
                                          <td style={{ fontWeight: 700 }}>
                                            {rec.count_qty ?? rec.actual_count_qty ?? rec.quantity ?? 0} {rec.unit || 'pcs'}
                                          </td>
                                          <td style={{ fontWeight: 600, color: '#475569' }}>{rec.par_level ?? '-'} {rec.unit || 'pcs'}</td>
                                          <td>{timeStr}</td>
                                          <td>{rec.counted_by || rec.user || 'Staff'}</td>
                                          <td>
                                            <span className={`inv-badge ${['completed', 'submitted', 'reconciled'].includes(statusText.toLowerCase()) ? 'inv-badge-green' : 'inv-badge-yellow'}`}>
                                              <CheckCircle2 size={12} /> {['completed', 'submitted', 'reconciled'].includes(statusText.toLowerCase()) ? 'Completed' : statusText}
                                            </span>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="inventory-table-card" style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
                No physical stock count items logged yet. Click "New Stock Count Sheet" to submit one.
              </div>
            )
          )}
        </div>
      )}

      {/* Tab 3: Stock Adjustments */}
      {activeTab === 'adjustments' && (
        <div>
          <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn-primary" onClick={() => setShowAdjustmentModal(true)}>
              <PlusCircle size={16} /> New Stock Adjustment Entry
            </button>
          </div>
          <div className="inventory-table-card">
            <table className="inventory-table">
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>Branch</th>
                  <th>Location</th>
                  <th>Item Name</th>
                  <th>Adjustment Type</th>
                  <th>Quantity</th>
                  <th>Unit Cost</th>
                  <th>Total Value</th>
                  <th>Reason / Notes</th>
                  <th>User</th>
                </tr>
              </thead>
              <tbody>
                {stockAdjustments.length > 0 ? (
                  stockAdjustments.map((adj) => (
                    <tr key={adj.id}>
                      <td>{new Date(adj.created_at).toLocaleString()}</td>
                      <td>{adj.branch}</td>
                      <td>{adj.location}</td>
                      <td style={{ fontWeight: 600 }}>{adj.item_name}</td>
                      <td>
                        <span className={`inv-badge ${['Waste/Damage', 'Expiry'].includes(adj.adjustment_type) ? 'inv-badge-red' : 'inv-badge-blue'}`}>
                          {adj.adjustment_type}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700 }}>{adj.quantity} {adj.unit}</td>
                      <td>${Number(adj.unit_cost || 0).toFixed(2)}</td>
                      <td style={{ fontWeight: 700 }}>${Number(adj.total_value || 0).toFixed(2)}</td>
                      <td>{adj.reason || '-'}</td>
                      <td>{adj.created_by}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                      No manual stock adjustments logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Stock Transfers */}
      {activeTab === 'transfers' && (
        <div>
          <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn-primary" onClick={() => setShowTransferModal(true)}>
              <ArrowLeftRight size={16} /> Log Internal Transfer
            </button>
          </div>
          <div className="inventory-table-card">
            <table className="inventory-table">
              <thead>
                <tr>
                  <th>Transfer #</th>
                  <th>Date</th>
                  <th>From (Source)</th>
                  <th>To (Destination)</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th>Created By</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {stockTransfers.length > 0 ? (
                  stockTransfers.map((trf) => (
                    <tr key={trf.id}>
                      <td style={{ fontWeight: 700, color: '#3b82f6' }}>{trf.transfer_number}</td>
                      <td>{new Date(trf.transfer_date || trf.created_at).toLocaleString()}</td>
                      <td>{trf.from_branch} - {trf.from_location}</td>
                      <td>{trf.to_branch} - {trf.to_location}</td>
                      <td>
                        <span className="inv-badge inv-badge-blue">{trf.status}</span>
                      </td>
                      <td>{trf.notes || '-'}</td>
                      <td>{trf.created_by}</td>
                      <td>
                        <button 
                          className="btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '12px' }}
                          onClick={async () => {
                            const res = await api.getStockTransferItems(trf.id);
                            setViewDetailsModal({ header: trf, items: res.data || [], type: 'transfer' });
                          }}
                        >
                          View Items
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                      No internal stock transfers recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: Stock Sync Logs & Errors */}
      {activeTab === 'sync_errors' && (
        <div className="inventory-table-container" style={{ marginTop: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #e2e8f0', background: '#fff', borderRadius: '12px 12px 0 0' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={20} color="#f43f5e" />
                POS Order Stock Sync Errors & Missing Conversions
              </h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
                Customer orders are safely paid and recorded. When a recipe ingredient cannot be deducted (e.g. missing unit conversion), it logs here with the identified item name so managers can resolve it.
              </p>
            </div>
            <button
              onClick={() => loadStockSyncErrors()}
              disabled={loadingSyncErrors}
              className="btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px', fontSize: '13px', fontWeight: 700 }}
            >
              <RefreshCw size={14} className={loadingSyncErrors ? 'animate-spin' : ''} />
              {loadingSyncErrors ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="inventory-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ width: '100px' }}>Order #</th>
                  <th style={{ width: '150px' }}>Date & Time</th>
                  <th style={{ width: '120px' }}>Cashier</th>
                  <th style={{ width: '160px' }}>Identified Item</th>
                  <th>Sync Error & Diagnosis</th>
                  <th style={{ width: '100px', textAlign: 'right' }}>Total</th>
                  <th style={{ width: '220px', textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loadingSyncErrors ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                      <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 8px auto', display: 'block' }} />
                      Loading stock sync errors...
                    </td>
                  </tr>
                ) : stockSyncErrors.length > 0 ? (
                  stockSyncErrors.map((err) => (
                    <tr key={err.id}>
                      <td style={{ fontWeight: 800, color: '#0f172a' }}>#{err.id}</td>
                      <td style={{ fontSize: '12px', color: '#64748b' }}>
                        {err.created_at ? new Date(err.created_at).toLocaleString() : 'N/A'}
                      </td>
                      <td style={{ fontSize: '13px', fontWeight: 600 }}>{err.cashier_name || 'POS Cashier'}</td>
                      <td>
                        {err.matchedItem ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '8px', background: '#eff6ff', color: '#1d4ed8', fontWeight: 700, fontSize: '12px' }}>
                            <Package size={13} />
                            {err.matchedItem.name || err.matchedItem.item_name}
                          </span>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '12px', fontStyle: 'italic' }}>Recipe Ingredient</span>
                        )}
                      </td>
                      <td>
                        <div style={{ color: '#be123c', fontWeight: 600, fontSize: '13px' }}>
                          {err.cleanError}
                        </div>
                        {err.conversionUnits && (
                          <div style={{ marginTop: '4px', fontSize: '12px', color: '#b45309', fontWeight: 700 }}>
                            💡 Needs conversion: <strong>{err.conversionUnits.to} &harr; {err.conversionUnits.from}</strong>
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: '#0f172a' }}>
                        ${Number(err.total_amount || 0).toFixed(2)}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                          {err.conversionUnits && err.matchedItem && (
                            <button
                              onClick={() => {
                                setQuickConversionModal({
                                  orderId: String(err.id),
                                  itemId: err.matchedItem.id,
                                  itemName: err.matchedItem.name || err.matchedItem.item_name,
                                  fromUnit: err.conversionUnits?.to || 'bottle',
                                  toUnit: err.conversionUnits?.from || 'ml',
                                  factor: 750
                                });
                                setQuickFactor('750');
                              }}
                              className="btn-secondary"
                              style={{ padding: '4px 10px', fontSize: '11px', fontWeight: 800, background: '#fef3c7', color: '#92400e', borderColor: '#fde68a' }}
                              title="Add missing unit conversion"
                            >
                              + Conversion
                            </button>
                          )}
                          <button
                            onClick={() => handleRetryOrderStock(err.id)}
                            disabled={retryingOrderId === String(err.id)}
                            className="btn-primary"
                            style={{ padding: '4px 10px', fontSize: '11px', fontWeight: 800 }}
                          >
                            {retryingOrderId === String(err.id) ? 'Retrying...' : 'Retry'}
                          </button>
                          <button
                            onClick={() => handleDismissOrderStock(err.id)}
                            disabled={resolvingOrderId === String(err.id)}
                            className="btn-secondary"
                            style={{ padding: '4px 8px', fontSize: '11px', color: '#64748b' }}
                            title="Dismiss / Skip this stock error"
                          >
                            Dismiss
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '48px', color: '#059669' }}>
                      <CheckCircle2 size={36} color="#10b981" style={{ margin: '0 auto 10px auto', display: 'block' }} />
                      <div style={{ fontWeight: 800, fontSize: '16px', color: '#065f46' }}>All Clear! No Stock Sync Errors</div>
                      <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#047857' }}>
                        All order sale lines and recipe ingredients have been deducted smoothly.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* QUICK UNIT CONVERSION MODAL */}
      {quickConversionModal && (
        <div className="inv-modal-overlay">
          <div className="inv-modal-content" style={{ maxWidth: '480px' }}>
            <div className="inv-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <PlusCircle color="#0284c7" size={22} />
                <div>
                  <h3 style={{ margin: 0 }}>Add Missing Unit Conversion</h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                    Item: <strong>{quickConversionModal.itemName}</strong>
                  </p>
                </div>
              </div>
              <X size={20} style={{ cursor: 'pointer' }} onClick={() => setQuickConversionModal(null)} />
            </div>
            <div className="inv-modal-body" style={{ padding: '20px' }}>
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '13px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                  1 {quickConversionModal.fromUnit} equals how many {quickConversionModal.toUnit}?
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>1 {quickConversionModal.fromUnit} =</span>
                  <input
                    type="number"
                    step="any"
                    value={quickFactor}
                    onChange={(e) => setQuickFactor(e.target.value)}
                    className="inventory-filter-select"
                    style={{ flex: 1, padding: '8px 12px', fontSize: '14px', fontWeight: 800 }}
                    placeholder="e.g. 750"
                  />
                  <span style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>{quickConversionModal.toUnit}</span>
                </div>
                <p style={{ fontSize: '12px', color: '#64748b', marginTop: '6px' }}>
                  Example: 1 bottle of Prosecco = 750 ml
                </p>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setQuickConversionModal(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleSaveQuickConversion}
                >
                  Save & Retry Order #{quickConversionModal.orderId}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: Physical Stock Count (Total Stock On Hand) */}
      {showStocktakeModal && (
        <div className="inv-modal-overlay">
          <div className="inv-modal-content" style={{ maxWidth: '900px' }}>
            <div className="inv-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ClipboardList color="#3b82f6" size={24} />
                <div>
                  <h3 style={{ margin: 0 }}>Physical Stock Count (Total Stock On Hand)</h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                    Replaces current inventory balance. Variance = Physical Count - Theoretical Stock.
                  </p>
                </div>
              </div>
              <X size={20} style={{ cursor: 'pointer' }} onClick={() => setShowStocktakeModal(false)} />
            </div>
            <div className="inv-modal-body">
              {/* Count Sheet Metadata Inputs */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#64748b' }}>Branch</label>
                  <select 
                    className="inventory-filter-select"
                    style={{ width: '100%', marginTop: '4px' }}
                    value={countHeader.branch}
                    onChange={(e) => setCountHeader({ ...countHeader, branch: e.target.value })}
                  >
                    {branches.map(b => <option key={b.id || b.name} value={b.name}>{b.name}</option>)}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#64748b' }}>Storage Location</label>
                  <select 
                    className="inventory-filter-select"
                    style={{ width: '100%', marginTop: '4px' }}
                    value={countHeader.location}
                    onChange={(e) => setCountHeader({ ...countHeader, location: e.target.value })}
                  >
                    {locations.map(loc => <option key={loc.id || loc.name} value={loc.name}>{loc.name}</option>)}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#64748b' }}>Counted By</label>
                  <input 
                    type="text" 
                    className="inventory-filter-select"
                    style={{ width: '100%', marginTop: '4px' }}
                    value={countHeader.counted_by}
                    onChange={(e) => setCountHeader({ ...countHeader, counted_by: e.target.value })}
                  />
                </div>
              </div>

              {/* Items Entry Table */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                <table className="inventory-table">
                  <thead>
                    <tr>
                      <th>Item Name & Base Unit</th>
                      <th>Dept</th>
                      <th>Min Par</th>
                      <th style={{ minWidth: '280px' }}>Actual Physical Count</th>
                      <th>Par Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.keys(groupedCountItemsForm).map((dept) => (
                      <Fragment key={dept}>
                        <tr className="inv-dept-header-row">
                          <td colSpan={5}>📂 {dept}</td>
                        </tr>
                        {groupedCountItemsForm[dept].map((item) => {
                          const idx = item.originalIndex;
                          const effectiveQty = item.show_mixed ? item.calculated_base_qty : Number(item.count_qty || 0);
                          const isBelowPar = effectiveQty < Number(item.par_level || 0);
                          const baseUnitName = item.base_unit || item.unit;
                          const catalogMatch = catalogItems.find(c => c.id === item.item_id) || item;

                          return (
                            <tr key={item.item_id || idx}>
                              <td style={{ fontWeight: 600, paddingLeft: '24px' }}>
                                <div>{item.item_name}</div>
                                <span style={{ fontSize: '10px', color: '#0284c7', background: '#e0f2fe', padding: '1px 5px', borderRadius: '4px', fontWeight: 700 }}>
                                  Base Unit: {baseUnitName}
                                </span>
                              </td>
                              <td>{item.department}</td>
                              <td style={{ fontWeight: 600, color: '#475569' }}>{item.par_level || 0}</td>
                              <td>
                                {!item.show_mixed ? (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <input 
                                      type="number" step="any"
                                      className="qty-input"
                                      style={{ width: '80px' }}
                                      value={item.count_qty}
                                      onChange={(e) => handleStocktakeQtyChange(idx, e.target.value)}
                                    />
                                    <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>
                                      {baseUnitName}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleMixedCount(idx)}
                                      style={{ fontSize: '11px', padding: '2px 8px', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', color: '#0369a1', fontWeight: 600 }}
                                    >
                                      + Mixed Units
                                    </button>
                                  </div>
                                ) : (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', background: '#f8fafc', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <span style={{ fontSize: '11px', fontWeight: 700, color: '#334155' }}>Mixed Packages / Units:</span>
                                      <button
                                        type="button"
                                        onClick={() => handleToggleMixedCount(idx)}
                                        style={{ fontSize: '10px', background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', textDecoration: 'underline' }}
                                      >
                                        Simple Input
                                      </button>
                                    </div>
                                    {(item.mixed_entries || []).map((entry: any, eIdx: number) => {
                                      const convertibleUnits = getConvertibleUnits(catalogMatch, conversions, packagingOptions);
                                      return (
                                        <div key={eIdx} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                          <input
                                            type="number" step="any"
                                            style={{ width: '65px', height: '26px', padding: '2px 4px', fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px' }}
                                            value={entry.quantity}
                                            placeholder="0"
                                            onChange={(e) => handleUpdateMixedEntry(idx, eIdx, 'quantity', e.target.value)}
                                          />
                                          <select
                                            style={{ height: '26px', fontSize: '11px', padding: '2px 4px', border: '1px solid #cbd5e1', borderRadius: '4px', flex: 1 }}
                                            value={entry.unit}
                                            onChange={(e) => handleUpdateMixedEntry(idx, eIdx, 'unit', e.target.value)}
                                          >
                                            {convertibleUnits.map((u: string) => (
                                              <option key={u} value={u}>{u}</option>
                                            ))}
                                          </select>
                                          {item.mixed_entries.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() => handleRemoveMixedEntry(idx, eIdx)}
                                              style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '2px' }}
                                            >
                                              <Trash2 size={13} />
                                            </button>
                                          )}
                                        </div>
                                      );
                                    })}
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                                      <button
                                        type="button"
                                        onClick={() => handleAddMixedEntry(idx)}
                                        style={{ fontSize: '11px', padding: '2px 6px', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px' }}
                                      >
                                        <Plus size={11} /> Add unit
                                      </button>
                                      <span style={{ fontSize: '11px', fontWeight: 700, color: '#047857', background: '#d1fae5', padding: '2px 6px', borderRadius: '4px' }}>
                                        Total: {item.calculated_base_qty} {baseUnitName}
                                      </span>
                                    </div>
                                    <div style={{ fontSize: '10px', color: '#64748b' }}>
                                      {item.breakdown_text}
                                    </div>
                                  </div>
                                )}
                              </td>
                              <td>
                                {isBelowPar && item.par_level > 0 ? (
                                  <span className="inv-badge inv-badge-red" style={{ fontSize: '11px' }}>
                                    ⚠️ Below Par
                                  </span>
                                ) : (
                                  <span className="inv-badge inv-badge-green" style={{ fontSize: '11px' }}>
                                    ✓ Ok
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="inv-modal-footer">
              <button className="btn-secondary" disabled={loading} onClick={() => setShowStocktakeModal(false)}>Cancel</button>
              <button className="btn-primary" disabled={loading} onClick={handleSaveStockCount}>
                <Save size={16} /> {loading ? 'Saving & Posting...' : 'Save & Post Stock Count'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Stock Adjustment (Increase/Decrease Delta) */}
      {showAdjustmentModal && (
        <div className="inv-modal-overlay">
          <div className="inv-modal-content" style={{ maxWidth: '520px' }}>
            <div className="inv-modal-header">
              <div>
                <h3 style={{ margin: 0 }}>Stock Adjustment (Increase/Decrease Delta)</h3>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                  Applies an adjustment delta to inventory balances without replacing theoretical stock.
                </p>
              </div>
              <X size={20} style={{ cursor: 'pointer' }} onClick={() => setShowAdjustmentModal(false)} />
            </div>
            <div className="inv-modal-body">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '13px', fontWeight: 700 }}>Branch</label>
                    <select 
                      className="inventory-filter-select"
                      style={{ width: '100%', marginTop: '4px' }}
                      value={adjustmentForm.branch}
                      onChange={(e) => setAdjustmentForm({ ...adjustmentForm, branch: e.target.value })}
                    >
                      {branches.map(b => <option key={b.id || b.name} value={b.name}>{b.name}</option>)}
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: '13px', fontWeight: 700 }}>Location</label>
                    <select 
                      className="inventory-filter-select"
                      style={{ width: '100%', marginTop: '4px' }}
                      value={adjustmentForm.location}
                      onChange={(e) => setAdjustmentForm({ ...adjustmentForm, location: e.target.value })}
                    >
                      {locations.map(loc => <option key={loc.id || loc.name} value={loc.name}>{loc.name}</option>)}
                    </select>
                  </div>
                </div>

                {/* Filters for item selection: Department & Sub-Department & Search */}
                <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>Filter Item Catalog</span>
                  
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>Department</label>
                      <select 
                        className="inventory-filter-select"
                        style={{ width: '100%', marginTop: '2px', fontSize: '12px' }}
                        value={adjSelectedDept}
                        onChange={(e) => {
                          setAdjSelectedDept(e.target.value);
                          setAdjSelectedSubDept('All');
                        }}
                      >
                        <option value="All">All Departments</option>
                        {departmentsList.map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>

                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>Sub-Department</label>
                      <select 
                        className="inventory-filter-select"
                        style={{ width: '100%', marginTop: '2px', fontSize: '12px' }}
                        value={adjSelectedSubDept}
                        onChange={(e) => setAdjSelectedSubDept(e.target.value)}
                      >
                        <option value="All">All Sub-Departments</option>
                        {subDepartmentsList.map(sd => <option key={sd} value={sd}>{sd}</option>)}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: '#64748b' }}>Search Item Name</label>
                    <div style={{ position: 'relative', marginTop: '2px' }}>
                      <Search size={14} style={{ position: 'absolute', left: '10px', top: '9px', color: '#94a3b8' }} />
                      <input 
                        type="text"
                        placeholder="Search items..."
                        className="inventory-filter-select"
                        style={{ width: '100%', paddingLeft: '30px', fontSize: '12px' }}
                        value={adjItemSearch}
                        onChange={(e) => setAdjItemSearch(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '13px', fontWeight: 700 }}>
                    Select Catalog Item ({filteredAdjustmentCatalogItems.length} available)
                  </label>
                  <select 
                    className="inventory-filter-select"
                    style={{ width: '100%', marginTop: '4px' }}
                    value={adjustmentForm.item_name}
                    onChange={(e) => {
                      const selected = catalogItems.find(i => i.name === e.target.value);
                      const base = selected?.base_unit || selected?.unit || 'pcs';
                      setAdjustmentForm({ 
                        ...adjustmentForm, 
                        item_name: e.target.value,
                        item_id: selected?.id || '',
                        unit: base,
                        unit_cost: String(selected?.price_usd || '0')
                      });
                    }}
                  >
                    <option value="">-- Choose Item --</option>
                    {filteredAdjustmentCatalogItems.map(i => (
                      <option key={i.id || i.name} value={i.name}>
                        {i.name} ({i.department || 'General'}{i.sub_department ? ` - ${i.sub_department}` : ''}) [Base: {i.base_unit || i.unit}]
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '13px', fontWeight: 700 }}>Adjustment Reason / Type</label>
                  <select 
                    className="inventory-filter-select"
                    style={{ width: '100%', marginTop: '4px' }}
                    value={adjustmentForm.adjustment_type}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, adjustment_type: e.target.value })}
                  >
                    <option value="Direct Inflow">Direct Purchase Inflow (+)</option>
                    <option value="Waste/Damage">Waste & Damaged Stock (-)</option>
                    <option value="Expiry">Expired Goods (-)</option>
                    <option value="Internal Use">Internal Staff/Kitchen Consumption (-)</option>
                    <option value="Recount Correction">Recount Correction (+/-)</option>
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '13px', fontWeight: 700 }}>
                      Quantity & Unit
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                      <input 
                        type="number" step="any"
                        className="inventory-filter-select"
                        style={{ flex: 1 }}
                        value={adjustmentForm.quantity}
                        onChange={(e) => setAdjustmentForm({ ...adjustmentForm, quantity: e.target.value })}
                        placeholder="0"
                      />
                      {(() => {
                        const sel = catalogItems.find(i => i.id === adjustmentForm.item_id || i.name === adjustmentForm.item_name);
                        const convertible = sel ? getConvertibleUnits(sel, conversions, packagingOptions) : [adjustmentForm.unit || 'pcs'];
                        return (
                          <select
                            className="inventory-filter-select"
                            style={{ width: 'auto', minWidth: '85px', fontWeight: 600 }}
                            value={adjustmentForm.unit}
                            onChange={(e) => setAdjustmentForm({ ...adjustmentForm, unit: e.target.value })}
                          >
                            {convertible.map((u: string) => (
                              <option key={u} value={u}>{u}</option>
                            ))}
                          </select>
                        );
                      })()}
                    </div>
                    {/* Live Conversion Preview */}
                    {(() => {
                      const sel = catalogItems.find(i => i.id === adjustmentForm.item_id || i.name === adjustmentForm.item_name);
                      if (!sel || !adjustmentForm.quantity || !adjustmentForm.unit) return null;
                      const base = sel.base_unit || sel.unit;
                      const factor = conversionFactor(sel.id, adjustmentForm.unit, base, conversions, packagingOptions);
                      const preview = formatConversionPreview(Number(adjustmentForm.quantity), adjustmentForm.unit, base, factor);
                      if (!preview) return null;
                      return (
                        <div style={{ marginTop: '6px', fontSize: '11px', color: '#0369a1', background: '#e0f2fe', padding: '4px 8px', borderRadius: '4px', fontWeight: 600 }}>
                          ℹ️ {preview}
                        </div>
                      );
                    })()}
                  </div>
                  <div>
                    <label style={{ fontSize: '13px', fontWeight: 700 }}>Unit Cost ($)</label>
                    <input 
                      type="number" step="any"
                      className="inventory-filter-select"
                      style={{ width: '100%', marginTop: '4px' }}
                      value={adjustmentForm.unit_cost}
                      onChange={(e) => setAdjustmentForm({ ...adjustmentForm, unit_cost: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '13px', fontWeight: 700 }}>Notes / Explanation</label>
                  <textarea 
                    className="inventory-filter-select"
                    style={{ width: '100%', marginTop: '4px', height: '60px' }}
                    value={adjustmentForm.reason}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, reason: e.target.value })}
                  />
                </div>
              </div>
            </div>
            <div className="inv-modal-footer">
              <button className="btn-secondary" onClick={() => setShowAdjustmentModal(false)}>Cancel</button>
              <button className="btn-primary" onClick={handleSaveAdjustment}>Save Adjustment</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Stock Transfer Data Entry */}
      {showTransferModal && (
        <div className="inv-modal-overlay">
          <div className="inv-modal-content" style={{ maxWidth: '650px' }}>
            <div className="inv-modal-header">
              <h3>Log Internal Stock Transfer</h3>
              <X size={20} style={{ cursor: 'pointer' }} onClick={() => setShowTransferModal(false)} />
            </div>
            <div className="inv-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <h4 style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#3b82f6' }}>Source (From)</h4>
                  <select 
                    className="inventory-filter-select"
                    style={{ width: '100%', marginBottom: '8px' }}
                    value={transferHeader.from_branch}
                    onChange={(e) => setTransferHeader({ ...transferHeader, from_branch: e.target.value })}
                  >
                    {branches.map(b => <option key={b.id || b.name} value={b.name}>{b.name}</option>)}
                  </select>
                  <select 
                    className="inventory-filter-select"
                    style={{ width: '100%' }}
                    value={transferHeader.from_location}
                    onChange={(e) => setTransferHeader({ ...transferHeader, from_location: e.target.value })}
                  >
                    {locations.map(loc => <option key={loc.id || loc.name} value={loc.name}>{loc.name}</option>)}
                  </select>
                </div>

                <div>
                  <h4 style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#16a34a' }}>Destination (To)</h4>
                  <select 
                    className="inventory-filter-select"
                    style={{ width: '100%', marginBottom: '8px' }}
                    value={transferHeader.to_branch}
                    onChange={(e) => setTransferHeader({ ...transferHeader, to_branch: e.target.value })}
                  >
                    {branches.map(b => <option key={b.id || b.name} value={b.name}>{b.name}</option>)}
                  </select>
                  <select 
                    className="inventory-filter-select"
                    style={{ width: '100%' }}
                    value={transferHeader.to_location}
                    onChange={(e) => setTransferHeader({ ...transferHeader, to_location: e.target.value })}
                  >
                    {locations.map(loc => <option key={loc.id || loc.name} value={loc.name}>{loc.name}</option>)}
                  </select>
                </div>
              </div>

              <h4 style={{ fontSize: '14px', margin: '16px 0 8px 0' }}>Transfer Items</h4>
              {transferItemsForm.map((row, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 40px', gap: '8px', marginBottom: '8px' }}>
                  <select 
                    className="inventory-filter-select"
                    value={row.item_name}
                    onChange={(e) => {
                      const selected = catalogItems.find(i => i.name === e.target.value);
                      const updated = [...transferItemsForm];
                      updated[idx] = {
                        ...updated[idx],
                        item_name: e.target.value,
                        item_id: selected?.id || '',
                        unit: selected?.unit || 'pcs',
                        unit_cost: selected?.price_usd || '0'
                      };
                      setTransferItemsForm(updated);
                    }}
                  >
                    <option value="">-- Choose Item --</option>
                    {catalogItems.map(i => <option key={i.id || i.name} value={i.name}>{i.name}</option>)}
                  </select>
                  <input 
                    type="number" step="any" 
                    placeholder="Qty" 
                    className="inventory-filter-select"
                    value={row.quantity}
                    onChange={(e) => {
                      const updated = [...transferItemsForm];
                      updated[idx].quantity = e.target.value;
                      setTransferItemsForm(updated);
                    }}
                  />
                  <input 
                    type="text" 
                    placeholder="Unit" 
                    className="inventory-filter-select"
                    value={row.unit}
                    readOnly 
                  />
                  <button 
                    className="btn-secondary" 
                    style={{ color: '#dc2626', padding: '0 8px' }}
                    onClick={() => {
                      setTransferItemsForm(transferItemsForm.filter((_, i) => i !== idx));
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}

              <button 
                className="btn-secondary" 
                style={{ marginTop: '8px', fontSize: '13px' }}
                onClick={() => setTransferItemsForm([...transferItemsForm, { item_name: '', quantity: '', unit: '', unit_cost: '0' }])}
              >
                + Add Another Item
              </button>
            </div>
            <div className="inv-modal-footer">
              <button className="btn-secondary" onClick={() => setShowTransferModal(false)}>Cancel</button>
              <button className="btn-primary" onClick={handleSaveTransfer}>Post Transfer</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: View Details */}
      {viewDetailsModal && (
        <div className="inv-modal-overlay">
          <div className="inv-modal-content">
            <div className="inv-modal-header">
              <h3>
                {viewDetailsModal.type === 'stocktake' ? `Stock Count Details (${viewDetailsModal.header.count_number})` : `Transfer Details (${viewDetailsModal.header.transfer_number})`}
              </h3>
              <X size={20} style={{ cursor: 'pointer' }} onClick={() => setViewDetailsModal(null)} />
            </div>
            <div className="inv-modal-body">
              <table className="inventory-table">
                <thead>
                  <tr>
                    <th>Item Name</th>
                    <th>Quantity</th>
                    <th>Unit</th>
                    <th>Unit Cost</th>
                    {viewDetailsModal.type === 'stocktake' && <th>Variance Cost</th>}
                  </tr>
                </thead>
                <tbody>
                  {viewDetailsModal.items.length > 0 ? (
                    viewDetailsModal.items.map((item: any, i: number) => {
                      const itemName = item.item_name || item.name || item.item || item.product_name || `Item #${i + 1}`;
                      const qty = item.count_qty ?? item.quantity ?? item.actual_qty ?? 0;
                      const cost = Number(item.unit_cost || item.price_usd || 0);
                      const varCost = Number(item.variance_cost || 0);

                      return (
                        <tr key={i}>
                          <td style={{ fontWeight: 600 }}>{itemName}</td>
                          <td style={{ fontWeight: 700 }}>{qty}</td>
                          <td>{item.unit || 'pcs'}</td>
                          <td>${cost.toFixed(2)}</td>
                          {viewDetailsModal.type === 'stocktake' && (
                            <td style={{ fontWeight: 700, color: varCost < 0 ? '#dc2626' : varCost > 0 ? '#16a34a' : '#64748b' }}>
                              ${varCost.toFixed(2)}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>
                        No item details logged for this sheet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="inv-modal-footer">
              <button className="btn-secondary" onClick={() => setViewDetailsModal(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Storage Locations Manager */}
      {showLocationManagerModal && (
        <div className="inv-modal-overlay">
          <div className="inv-modal-content" style={{ maxWidth: '650px' }}>
            <div className="inv-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <MapPin size={20} color="#16a34a" />
                <h3 style={{ margin: 0 }}>Storage Locations Management</h3>
              </div>
              <X size={20} style={{ cursor: 'pointer' }} onClick={() => setShowLocationManagerModal(false)} />
            </div>
            <div className="inv-modal-body">
              {/* Form: Add New Storage Location */}
              <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '16px' }}>
                <label style={{ fontSize: '13px', fontWeight: 700, display: 'block', marginBottom: '6px', color: '#334155' }}>
                  + Add New Clean Storage Location
                </label>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#64748b' }}>Department</span>
                    <select 
                      className="inventory-filter-select"
                      style={{ width: '140px', background: '#fff', fontWeight: 600 }}
                      value={newLocationDept}
                      onChange={(e) => setNewLocationDept(e.target.value)}
                    >
                      {['Kitchen', 'Bar', 'Pastry', 'Storage', 'Floor', 'Supplies'].map(d => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#64748b' }}>Location Name</span>
                    <input 
                      type="text"
                      placeholder="e.g. Pastry Kitchen, Wine Cellar, Bar Fridge..."
                      className="inventory-filter-select"
                      style={{ flex: 1 }}
                      value={newLocationName}
                      onChange={(e) => setNewLocationName(e.target.value)}
                    />
                  </div>
                  <button className="btn-primary" style={{ marginTop: '18px' }} onClick={handleAddLocation}>
                    Add Location
                  </button>
                </div>
              </div>

              {/* Table of Storage Locations */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden', maxHeight: '350px', overflowY: 'auto' }}>
                <table className="inventory-table">
                  <thead>
                    <tr>
                      <th>Storage Location Name</th>
                      <th>Department</th>
                      <th>Type / Source</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {locations.map((loc, idx) => {
                      const isCustom = loc.id && !loc.id.toString().startsWith('loc-');
                      return (
                        <tr key={loc.id || idx}>
                          <td style={{ fontWeight: 600, color: '#1e293b' }}>
                            <MapPin size={14} style={{ marginRight: '6px', color: '#16a34a', verticalAlign: 'middle' }} />
                            {loc.name}
                          </td>
                          <td>
                            <span style={{ fontSize: '12px', fontWeight: 600, color: '#0f766e', background: '#ccfbf1', padding: '3px 8px', borderRadius: '12px' }}>
                              {loc.department || 'Kitchen'}
                            </span>
                          </td>
                          <td>
                            <span className={`inv-badge ${isCustom ? 'inv-badge-green' : 'inv-badge-blue'}`} style={{ fontSize: '11px' }}>
                              {isCustom ? 'Custom Storage' : 'Default / Catalog'}
                            </span>
                          </td>
                          <td>
                            {isCustom ? (
                              <button 
                                className="btn-secondary"
                                style={{ padding: '4px 10px', fontSize: '12px', color: '#dc2626', borderColor: '#fca5a5' }}
                                onClick={() => handleDeleteLocation(loc.id, loc.name)}
                              >
                                Delete
                              </button>
                            ) : (
                              <span style={{ fontSize: '12px', color: '#94a3b8' }}>System Standard</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="inv-modal-footer">
              <button className="btn-secondary" onClick={() => setShowLocationManagerModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 6: Reset Stock to Zero */}
      {showResetStockModal && (
        <div className="inv-modal-overlay">
          <div className="inv-modal-content" style={{ maxWidth: '520px' }}>
            <div className="inv-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={20} color="#dc2626" />
                <h3 style={{ margin: 0, color: '#991b1b' }}>Reset Stock to Zero</h3>
              </div>
              <X
                size={20}
                style={{ cursor: 'pointer' }}
                onClick={() => !resettingStock && setShowResetStockModal(false)}
              />
            </div>
            <div className="inv-modal-body">
              <div style={{
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '8px',
                padding: '12px 14px',
                marginBottom: '16px',
                color: '#991b1b',
                fontSize: '13px',
                lineHeight: 1.5
              }}>
                <strong>Warning:</strong> This will set the current stock of all matching items (both positive and negative balances) to <strong>0</strong>. Offsetting adjustment and ledger movement entries will be logged for auditability.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    Branch Scope
                  </label>
                  <select
                    className="inventory-filter-select"
                    style={{ width: '100%' }}
                    value={resetBranch}
                    disabled={resettingStock}
                    onChange={(e) => setResetBranch(e.target.value)}
                  >
                    <option value="All">All Branches</option>
                    {branches.map((b: any) => (
                      <option key={b.id || b.name} value={b.name}>{b.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    Storage Location Scope
                  </label>
                  <select
                    className="inventory-filter-select"
                    style={{ width: '100%' }}
                    value={resetLocation}
                    disabled={resettingStock}
                    onChange={(e) => setResetLocation(e.target.value)}
                  >
                    <option value="All">All Locations</option>
                    {locations.map((loc: any) => (
                      <option key={loc.id || loc.name} value={loc.name}>{loc.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  Reason / Audit Note (optional)
                </label>
                <input
                  type="text"
                  className="inventory-filter-select"
                  style={{ width: '100%' }}
                  placeholder="e.g. Opening reset before full physical stocktake"
                  value={resetReason}
                  disabled={resettingStock}
                  onChange={(e) => setResetReason(e.target.value)}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#991b1b', marginBottom: '6px' }}>
                  Type <code>RESET</code> to confirm
                </label>
                <input
                  type="text"
                  className="inventory-filter-select"
                  style={{ width: '100%', borderColor: '#fca5a5' }}
                  placeholder="RESET"
                  value={resetConfirmText}
                  disabled={resettingStock}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                />
              </div>
            </div>
            <div className="inv-modal-footer">
              <button
                className="btn-secondary"
                disabled={resettingStock}
                onClick={() => setShowResetStockModal(false)}
              >
                Cancel
              </button>
              <button
                className="btn-primary"
                disabled={resettingStock || resetConfirmText.trim().toUpperCase() !== 'RESET'}
                onClick={handleResetStockToZero}
                style={{
                  background: resettingStock || resetConfirmText.trim().toUpperCase() !== 'RESET' ? '#fca5a5' : '#dc2626',
                  borderColor: '#dc2626',
                  cursor: resettingStock || resetConfirmText.trim().toUpperCase() !== 'RESET' ? 'not-allowed' : 'pointer'
                }}
              >
                <RotateCcw size={15} /> {resettingStock ? 'Resetting...' : 'Reset All Matching Stock to 0'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
