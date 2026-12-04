import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, 
  Plus, 
  Trash2, 
  DollarSign, 
  Calendar, 
  Clock, 
  RefreshCw, 
  CheckCircle2, 
  FileText, 
  CreditCard, 
  ShoppingCart, 
  Receipt, 
  AlertCircle,
  Truck,
  Building,
  Check,
  ChevronDown,
  ArrowDownCircle,
  ArrowUpCircle,
  User,
  Lock,
  Landmark,
  Wallet,
  BadgeDollarSign
} from 'lucide-react';
import { api } from '../../api/client';
import { supabase } from '../../api/supabase';
import { getDailyPayments, deleteDailyPayment, addDailyPayment, getBranchUsers, verifyUserPin } from '../services/shiftCashBridge';
import { SupplierInvoicesModal } from './SupplierInvoicesModal';
import {
  calculateLineForward,
  calculateUnitPriceFromTotal,
  calculateInvoiceTotals,
  type DiscountMode
} from '../utils/supplierInvoiceMath';

interface DailyPaymentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  branchName: string;
  cashierName: string;
  activeShiftName?: string;
  activeShiftDate?: string;
  activeShiftId?: string;
  activeShiftOpenedAt?: string;
  branchId?: string;
  restaurantId?: string;
  conceptId?: string;
  systemExchangeRate?: number;
  isShiftOpen?: boolean;
}

export const DailyPaymentsModal: React.FC<DailyPaymentsModalProps> = ({
  isOpen,
  onClose,
  branchName,
  cashierName,
  activeShiftName = 'AM',
  activeShiftDate,
  activeShiftId,
  activeShiftOpenedAt,
  branchId,
  restaurantId,
  conceptId,
  systemExchangeRate,
  isShiftOpen
}) => {
  const sanitizeNumericInput = (raw: string): string => {
    if (raw === '') return '';
    return /^0+\d/.test(raw) ? raw.replace(/^0+(?=\d)/, '') : raw;
  };
  const isShiftActive = typeof isShiftOpen === 'boolean' ? isShiftOpen : Boolean(activeShiftId);
  // Navigation: Cash In, Cash Out, and 4 core modules
  const [activeTab, setActiveTab] = useState<'cashin' | 'cashout' | 'invoice' | 'payment' | 'direct' | 'expense'>('cashin');
  const [isFullInvoicesModalOpen, setIsFullInvoicesModalOpen] = useState(false);

  // Shift & Date
  const [date, setDate] = useState(() => {
    if (activeShiftDate) {
      if (activeShiftDate.includes('T')) return activeShiftDate.split('T')[0];
      if (activeShiftDate.includes(' ')) return activeShiftDate.split(' ')[0];
      return activeShiftDate;
    }
    return new Date().toISOString().split('T')[0];
  });
  const [shift, setShift] = useState(activeShiftName === 'PM' ? 'PM' : 'AM');

  // Common master data
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [supplierItems, setSupplierItems] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [catalogItems, setCatalogItems] = useState<any[]>([]);
  const [openPurchaseOrders, setOpenPurchaseOrders] = useState<any[]>([]);
  const [supplierPriceLists, setSupplierPriceLists] = useState<any[]>([]);
  const [branchUsers, setBranchUsers] = useState<any[]>([]);
  const [loadingMaster, setLoadingMaster] = useState(false);

  // Status banners
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // --------------------------------------------------------------------------
  // TAB 1: SUPPLIER INVOICE STATE (PHASE 4)
  // Today's Invoices in Daily Payments
  const [todaysInvoices, setTodaysInvoices] = useState<any[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState<boolean>(false);
  const [deletingInvoiceId, setDeletingInvoiceId] = useState<string | null>(null);
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);
  const [invoiceSubView, setInvoiceSubView] = useState<'form' | 'todays_list'>('form');

  // --------------------------------------------------------------------------
  const [invSupplierId, setInvSupplierId] = useState('');
  const [invSelectedPoId, setInvSelectedPoId] = useState('');
  const [invNumber, setInvNumber] = useState('');
  const [invDate, setInvDate] = useState(new Date().toISOString().split('T')[0]);
  const [invDueDate, setInvDueDate] = useState('');
  const [invCurrency, setInvCurrency] = useState<'USD' | 'LBP'>('USD');
  const [invExchangeRate, setInvExchangeRate] = useState<string>(String(systemExchangeRate || 90000));
  const invExchangeRateNum = Number(invExchangeRate) || 0;
  const [systemVatRate, setSystemVatRate] = useState<number>(11);
  const [invConfirmReceived, setInvConfirmReceived] = useState<boolean>(true);
  const [invPayNow, setInvPayNow] = useState<boolean>(false);
  const [invPaymentMethod, setInvPaymentMethod] = useState<string>('CASH_USD');
  const [invNotes, setInvNotes] = useState('');
  const [invDiscountType, setInvDiscountType] = useState<DiscountMode>('%');
  const [invDiscountValue, setInvDiscountValue] = useState<string>('');
  const [invItemSearch, setInvItemSearch] = useState('');
  const [invItems, setInvItems] = useState<Array<{
    item_id: string;
    item_name: string;
    po_item_id?: string;
    _pr_item_id?: string;
    quantity: number | string;
    ordered_quantity?: number;
    unit: string;
    unit_price: number | string;
    discount_type?: DiscountMode;
    discount_value?: number | string;
    entry_mode?: 'unit_price' | 'total';
    line_total_input?: string;
    vat_enabled: boolean;
    tax_rate: number;
    conversion_factor?: number;
    base_unit?: string;
    base_quantity?: number;
    packaging_option_id?: string | null;
    location_id: string;
    total: number;
  }>>([]);

  // --------------------------------------------------------------------------
  // TAB 2: SUPPLIER PAYMENT STATE (PHASE 5)
  // --------------------------------------------------------------------------
  const [paySupplierId, setPaySupplierId] = useState('');
  const [supplierLedger, setSupplierLedger] = useState<any | null>(null);
  const [unpaidInvoices, setUnpaidInvoices] = useState<any[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [payPaymentMethod, setPayPaymentMethod] = useState<string>('CASH_USD');
  const [payAmountUsd, setPayAmountUsd] = useState<string>('');
  const [payAmountLbp, setPayAmountLbp] = useState<string>('');
  const [payExchangeRate, setPayExchangeRate] = useState<number>(systemExchangeRate || 90000);
  const [payNotes, setPayNotes] = useState<string>('');
  const [payAllocations, setPayAllocations] = useState<{ [invoiceId: string]: number | string }>({});
  const [todaysSupplierPayments, setTodaysSupplierPayments] = useState<any[]>([]);
  const [loadingSupplierPayments, setLoadingSupplierPayments] = useState(false);
  const [editingSupplierPaymentId, setEditingSupplierPaymentId] = useState<string | null>(null);
  const [editPayUsd, setEditPayUsd] = useState<string>('');
  const [editPayLbp, setEditPayLbp] = useState<string>('');
  const [editPayMethod, setEditPayMethod] = useState<string>('CASH_USD');
  const [editPayNotes, setEditPayNotes] = useState<string>('');
  const [savingSupplierPaymentEdit, setSavingSupplierPaymentEdit] = useState(false);
  const [deletingSupplierPaymentId, setDeletingSupplierPaymentId] = useState<string | null>(null);

  // --------------------------------------------------------------------------
  // TAB 3: DIRECT PURCHASE STATE (PHASE 6)
  // --------------------------------------------------------------------------
  const [dirSupplierName, setDirSupplierName] = useState('');
  const [dirLocationId, setDirLocationId] = useState('');
  const [dirPaymentMethod, setDirPaymentMethod] = useState<'CASH_USD' | 'CASH_LBP'>('CASH_USD');
  const [dirNotes, setDirNotes] = useState('');
  const [dirItemSearch, setDirItemSearch] = useState('');
  const [dirItems, setDirItems] = useState<Array<{
    item_id: string;
    item_name: string;
    quantity: number | string;
    unit: string;
    unit_price: number | string;
    total: number;
  }>>([]);

  // --------------------------------------------------------------------------
  // TAB: CASH IN STATE
  // --------------------------------------------------------------------------
  const [cashInUserId, setCashInUserId] = useState('');
  const [cashInPin, setCashInPin] = useState('');
  const [cashInPinVerified, setCashInPinVerified] = useState(false);
  const [cashInPinVerifying, setCashInPinVerifying] = useState(false);
  const [cashInPinError, setCashInPinError] = useState<string | null>(null);
  const [cashInUsd, setCashInUsd] = useState('');
  const [cashInLbp, setCashInLbp] = useState('');
  const [cashInNotes, setCashInNotes] = useState('');

  // --------------------------------------------------------------------------
  // TAB: CASH OUT STATE
  // --------------------------------------------------------------------------
  const [cashOutReason, setCashOutReason] = useState<'Bank' | 'Salary' | 'Loan'>('Bank');
  const [cashOutUserId, setCashOutUserId] = useState('');
  const [cashOutPin, setCashOutPin] = useState('');
  const [cashOutPinVerified, setCashOutPinVerified] = useState(false);
  const [cashOutPinVerifying, setCashOutPinVerifying] = useState(false);
  const [cashOutPinError, setCashOutPinError] = useState<string | null>(null);
  const [cashOutBankName, setCashOutBankName] = useState('');
  const [cashOutUsd, setCashOutUsd] = useState('');
  const [cashOutLbp, setCashOutLbp] = useState('');
  const [cashOutNotes, setCashOutNotes] = useState('');

  // --------------------------------------------------------------------------
  // TAB 4: GENERAL EXPENSE STATE (PHASE 7)
  // --------------------------------------------------------------------------
  const [expCategory, setExpCategory] = useState('Operating Expense');
  const [expPayee, setExpPayee] = useState('');
  const [expAmountUsd, setExpAmountUsd] = useState('');
  const [expAmountLbp, setExpAmountLbp] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [dailyPaymentsList, setDailyPaymentsList] = useState<any[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);

  // Initialize
  useEffect(() => {
    if (systemExchangeRate && systemExchangeRate > 0) {
      setInvExchangeRate(String(systemExchangeRate));
      setPayExchangeRate(systemExchangeRate);
    }
  }, [systemExchangeRate]);

  useEffect(() => {
    if (isOpen) {
      const currentToday = (activeShiftDate ? String(activeShiftDate).split('T')[0].split(' ')[0] : '') || new Date().toLocaleDateString('en-CA');
      const currentShift = activeShiftName === 'PM' ? 'PM' : 'AM';
      setDate(currentToday);
      setShift(currentShift);
      setInvDate(currentToday);
      loadMasterData();
      loadExpensesList(branchName, currentToday, currentShift);
      loadTodaysInvoices(currentToday);
      loadTodaysSupplierPayments(currentToday);
    }
  }, [isOpen, activeShiftDate, activeShiftName, branchName]);

  // Auto-refresh open POs / Purchasing Requests when modal is open (Realtime + focus/visibility + 30s poll)
  useEffect(() => {
    if (!isOpen) return;
    const refreshOpenPos = () => {
      api.getOpenPurchaseOrders(undefined, branchId).then(poRes => {
        if (poRes?.success && poRes.data) setOpenPurchaseOrders(poRes.data);
      });
    };

    const channel = supabase
      .channel(`pos_payments_po_realtime_${branchId || 'all'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchase_orders' }, refreshOpenPos)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchasing_requests' }, refreshOpenPos)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchasing_request_items' }, refreshOpenPos)
      .subscribe();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refreshOpenPos();
    };
    const interval = setInterval(refreshOpenPos, 30000);
    window.addEventListener('focus', refreshOpenPos);
    window.addEventListener('online', refreshOpenPos);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
      window.removeEventListener('focus', refreshOpenPos);
      window.removeEventListener('online', refreshOpenPos);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isOpen, branchId]);

  const isInvoiceLocked = (inv: any): boolean => {
    // 1. If POS itself has no open shift, all invoices are locked
    if (!isShiftActive) return true;

    const effectiveToday = (activeShiftDate ? String(activeShiftDate).split('T')[0].split(' ')[0] : '') || date || new Date().toLocaleDateString('en-CA');

    // 2. Check if any linked shift from payments is closed or belongs to a different shift
    const allocations = inv.supplier_payment_allocations || [];
    for (const alloc of allocations) {
      const paymentShift = alloc.payment?.shift_cash;
      if (paymentShift && paymentShift.status === 'closed') {
        return true;
      }
      if (activeShiftId && alloc.payment?.pos_shift_id && alloc.payment.pos_shift_id !== activeShiftId) {
        return true;
      }
    }

    // 3. Check daily_payments linked to this invoice
    const dailyPayments = inv.daily_payments || [];
    for (const dp of dailyPayments) {
      const dpDate = dp.date ? String(dp.date).split('T')[0].split(' ')[0] : '';
      if (dpDate && dpDate < effectiveToday) {
        return true;
      }
    }

    // 4. Check creation date: if created on a previous day than current active shift date
    const createdDateStr = inv.created_at ? String(inv.created_at).split('T')[0].split(' ')[0] : '';
    if (createdDateStr && createdDateStr < effectiveToday) {
      return true;
    }

    // 5. Check if invoice was created before the current active shift was opened
    if (activeShiftOpenedAt && inv.created_at) {
      if (new Date(inv.created_at).getTime() < new Date(activeShiftOpenedAt).getTime() - 60000) {
        return true;
      }
    }

    return false;
  };

  const loadTodaysInvoices = async (targetDay?: string) => {
    setLoadingInvoices(true);
    try {
      const effectiveToday = targetDay || (activeShiftDate ? String(activeShiftDate).split('T')[0].split(' ')[0] : '') || date || new Date().toLocaleDateString('en-CA');
      const res = await api.getSupplierInvoices({ branch_id: branchId });
      if (res && res.success && Array.isArray(res.data)) {
        const filtered = res.data.filter((inv: any) => {
          const invDateStr = inv.invoice_date ? String(inv.invoice_date).split('T')[0].split(' ')[0] : '';
          const createdDateStr = inv.created_at ? String(inv.created_at).split('T')[0].split(' ')[0] : '';

          // 1. Invoices created on a previous day must NEVER be shown in Today's Invoices
          if (createdDateStr && createdDateStr < effectiveToday) {
            return false;
          }

          // 2. Invoices created before the active shift opened must not be shown if from a closed shift
          if (activeShiftOpenedAt && inv.created_at) {
            if (new Date(inv.created_at).getTime() < new Date(activeShiftOpenedAt).getTime() - 60000) {
              const allocations = inv.supplier_payment_allocations || [];
              const isClosedShift = allocations.some((a: any) => a.payment?.shift_cash?.status === 'closed');
              if (isClosedShift) return false;
            }
          }

          // 3. Must match today: either created today, or (if no created_at) dated today
          const isCreatedToday = createdDateStr === effectiveToday;
          const isDatedToday = invDateStr === effectiveToday;

          // If created on a different date, exclude
          if (createdDateStr && createdDateStr !== effectiveToday) {
            return false;
          }

          return isCreatedToday || isDatedToday;
        });
        setTodaysInvoices(filtered);
      }
    } catch (err) {
      console.error('Failed to load today invoices:', err);
    } finally {
      setLoadingInvoices(false);
    }
  };

  const loadTodaysSupplierPayments = async (targetDay?: string) => {
    setLoadingSupplierPayments(true);
    try {
      const effectiveToday = (typeof targetDay === 'string' && targetDay)
        ? targetDay
        : ((activeShiftDate ? String(activeShiftDate).split('T')[0].split(' ')[0] : '') || date || new Date().toLocaleDateString('en-CA'));
      const res = await api.getSupplierPayments({ branch_id: branchId });
      if (res && res.success && Array.isArray(res.data)) {
        const filtered = res.data.filter((p: any) => {
          const payDateStr = p.payment_date ? String(p.payment_date).split('T')[0].split(' ')[0] : '';
          const createdDateStr = p.created_at ? String(p.created_at).split('T')[0].split(' ')[0] : '';
          if (createdDateStr && createdDateStr !== effectiveToday) return false;
          return createdDateStr === effectiveToday || payDateStr === effectiveToday;
        });
        setTodaysSupplierPayments(filtered);
      }
    } catch (err) {
      console.error('Failed to load today supplier payments:', err);
    } finally {
      setLoadingSupplierPayments(false);
    }
  };

  const handleDeleteInvoice = async (inv: any) => {
    if (isInvoiceLocked(inv)) {
      alert('Action blocked: Invoices cannot be deleted after the shift has been closed. Invoices are official and locked once the shift is closed.');
      return;
    }

    const confirmMsg = `Delete supplier invoice #${inv.invoice_number || inv.id}?\n\n` +
      `Amount: ${inv.currency === 'USD' ? `$${Number(inv.total_amount || 0).toFixed(2)}` : `${Math.round(Number(inv.total_amount || 0)).toLocaleString()} L.L.`}\n` +
      `• Cash drawer outflow will be restored.\n` +
      `• Stock receipts will be rolled back.\n\n` +
      `Are you sure you want to delete this invoice?`;

    if (!window.confirm(confirmMsg)) return;

    setDeletingInvoiceId(inv.id);
    try {
      const res: any = await api.deleteSupplierInvoice(inv.id, cashierName || 'Cashier');
      if (res && res.success) {
        setTodaysInvoices((prev: any[]) => prev.filter((item: any) => item.id !== inv.id));
        await loadTodaysInvoices();
        await loadExpensesList();
      } else {
        alert('Failed to delete invoice: ' + (res?.error || res?.message || 'Unknown error'));
      }
    } catch (err: any) {
      console.error('Error deleting supplier invoice:', err);
      alert('Error deleting invoice: ' + (err.message || 'Network error'));
    } finally {
      setDeletingInvoiceId(null);
    }
  };

  const loadMasterData = async () => {
    setLoadingMaster(true);
    try {
      const [supRes, locRes, catRes, usersRes, splRes, rateRes, supItemsRes, poRes, vatRes] = await Promise.all([
        api.getSuppliers(),
        api.getInventoryLocations(),
        api.getItemCatalog(),
        getBranchUsers(restaurantId),
        api.getSupplierPriceLists(),
        api.getExchangeRate(restaurantId),
        api.getSupplierItems(),
        api.getOpenPurchaseOrders(undefined, branchId),
        api.getVatRate(restaurantId)
      ]);
      if (supRes.success && supRes.data) setSuppliers(supRes.data);
      if (locRes.success && locRes.data) {
        setLocations(locRes.data);
        if (locRes.data.length > 0) {
          setDirLocationId(locRes.data[0].id);
        }
      }
      if (catRes.success && catRes.data) setCatalogItems(catRes.data);
      if (usersRes?.success && usersRes?.data) setBranchUsers(usersRes.data);
      if (splRes?.success && splRes?.data) setSupplierPriceLists(splRes.data);
      if (supItemsRes?.success && supItemsRes?.data) setSupplierItems(supItemsRes.data);
      if (poRes?.success && poRes?.data) setOpenPurchaseOrders(poRes.data);
      if (vatRes?.success && vatRes?.rate !== undefined && !isNaN(Number(vatRes.rate))) {
        setSystemVatRate(Number(vatRes.rate));
      }
      if (rateRes?.success && rateRes?.rate && rateRes.rate > 0) {
        setInvExchangeRate(String(rateRes.rate));
        setPayExchangeRate(rateRes.rate);
      }
    } catch (e) {
      console.error('Error loading POS payments master data:', e);
    }
    setLoadingMaster(false);
  };

  const loadExpensesList = async (targetBranch?: string, targetDate?: string, targetShift?: string) => {
    setLoadingPayments(true);
    try {
      const b = targetBranch || branchName;
      const d = targetDate || date || (activeShiftDate ? String(activeShiftDate).split('T')[0].split(' ')[0] : '') || new Date().toLocaleDateString('en-CA');
      const s = targetShift || shift;
      const res = await getDailyPayments(b, d, s, conceptId);
      if (res.success) {
        setDailyPaymentsList(res.data);
      }
    } catch (e) {
      console.error('Error loading daily payments:', e);
    }
    setLoadingPayments(false);
  };

  // --------------------------------------------------------------------------
  // CASH IN HANDLERS
  // --------------------------------------------------------------------------
  const handleSelectCashInUser = (userId: string) => {
    setCashInUserId(userId);
    setCashInPin('');
    setCashInPinVerified(false);
    setCashInPinError(null);
  };

  const handleVerifyCashInPin = async () => {
    if (!cashInUserId) {
      setCashInPinError('Please select a user first.');
      return;
    }
    if (!cashInPin.trim()) {
      setCashInPinError('Please enter your PIN code.');
      return;
    }
    setCashInPinVerifying(true);
    setCashInPinError(null);
    try {
      const res = await verifyUserPin(cashInUserId, cashInPin);
      if (res.success) {
        setCashInPinVerified(true);
        setCashInPinError(null);
      } else {
        setCashInPinVerified(false);
        setCashInPinError(res.error || 'Invalid PIN code. Please try again.');
      }
    } catch (err: any) {
      setCashInPinVerified(false);
      setCashInPinError(err?.message || 'Verification failed');
    } finally {
      setCashInPinVerifying(false);
    }
  };

  const handleSubmitCashIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const usd = parseFloat(cashInUsd) || 0;
    const lbp = parseFloat(cashInLbp) || 0;

    if (!cashInUserId) {
      setErrorMsg('Please select a user to authorize Cash In.');
      return;
    }
    if (!cashInPinVerified) {
      setErrorMsg('PIN must be entered and verified before submitting Cash In.');
      return;
    }
    if (usd <= 0 && lbp <= 0) {
      setErrorMsg('Please enter an amount in USD or LBP.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const userObj = branchUsers.find(u => u.id === cashInUserId);
      const userName = userObj ? (userObj.display_name || userObj.name) : 'Authorized User';

      const res = await addDailyPayment({
        date,
        branch: branchName,
        shift,
        supplier: userName,
        amount_usd: usd,
        amount_lbp: lbp,
        type: 'CashIn',
        has_invoice: false,
        user_name: cashierName,
        status: 'Paid',
        restaurant_id: restaurantId
      });

      if (res.success) {
        setSuccessMsg(`Cash In of ${usd > 0 ? `$${usd.toFixed(2)}` : ''} ${lbp > 0 ? `${lbp.toLocaleString()} LBP` : ''} recorded successfully!`);
        setCashInUserId('');
        setCashInPin('');
        setCashInPinVerified(false);
        setCashInUsd('');
        setCashInLbp('');
        setCashInNotes('');
        loadExpensesList();
        setTimeout(() => setSuccessMsg(null), 4000);
      } else {
        setErrorMsg(res.error || 'Failed to record Cash In.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error recording Cash In');
    } finally {
      setSubmitting(false);
    }
  };

  // --------------------------------------------------------------------------
  // CASH OUT HANDLERS
  // --------------------------------------------------------------------------
  const handleSelectCashOutUser = (userId: string) => {
    setCashOutUserId(userId);
    setCashOutPin('');
    setCashOutPinVerified(false);
    setCashOutPinError(null);
  };

  const handleVerifyCashOutPin = async () => {
    if (!cashOutUserId) {
      setCashOutPinError('Please select a user first.');
      return;
    }
    if (!cashOutPin.trim()) {
      setCashOutPinError('Please enter your PIN code.');
      return;
    }

    setCashOutPinVerifying(true);
    setCashOutPinError(null);
    try {
      const res = await verifyUserPin(cashOutUserId, cashOutPin);
      if (res.success) {
        setCashOutPinVerified(true);
        setCashOutPinError(null);
      } else {
        setCashOutPinVerified(false);
        setCashOutPinError(res.error || 'Invalid PIN code. Please try again.');
      }
    } catch (err: any) {
      setCashOutPinVerified(false);
      setCashOutPinError(err?.message || 'Verification failed');
    } finally {
      setCashOutPinVerifying(false);
    }
  };

  const handleSubmitCashOut = async (e: React.FormEvent) => {
    e.preventDefault();
    const usd = parseFloat(cashOutUsd) || 0;
    const lbp = parseFloat(cashOutLbp) || 0;

    if (usd <= 0 && lbp <= 0) {
      setErrorMsg('Please enter an amount in USD or LBP.');
      return;
    }

    if (!cashOutUserId) {
      setErrorMsg('Please select a user to authorize Cash Out.');
      return;
    }
    if (!cashOutPinVerified) {
      setErrorMsg('PIN must be entered and verified by the selected user before submitting Cash Out.');
      return;
    }

    let payeeName = '';
    let recordType = 'Cashout Bank';

    if (cashOutReason === 'Bank') {
      recordType = 'Cashout Bank';
      payeeName = cashOutBankName.trim() || 'Bank';
    } else if (cashOutReason === 'Salary') {
      recordType = 'Cashout Salary';
      const emp = branchUsers.find(u => u.id === cashOutUserId);
      payeeName = emp ? (emp.display_name || emp.name) : 'Employee Salary';
    } else if (cashOutReason === 'Loan') {
      recordType = 'Cashout Loan';
      const emp = branchUsers.find(u => u.id === cashOutUserId);
      payeeName = emp ? (emp.display_name || emp.name) : 'Employee Loan';
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await addDailyPayment({
        date,
        branch: branchName,
        shift,
        supplier: payeeName,
        amount_usd: usd,
        amount_lbp: lbp,
        type: recordType,
        has_invoice: false,
        user_name: cashierName,
        status: 'Paid',
        restaurant_id: restaurantId
      });

      if (res.success) {
        setSuccessMsg(`Cash Out (${cashOutReason}: ${payeeName}) of ${usd > 0 ? `$${usd.toFixed(2)}` : ''} ${lbp > 0 ? `${lbp.toLocaleString()} LBP` : ''} recorded successfully!`);
        setCashOutUserId('');
        setCashOutPin('');
        setCashOutPinVerified(false);
        setCashOutPinError(null);
        setCashOutBankName('');
        setCashOutUsd('');
        setCashOutLbp('');
        setCashOutNotes('');
        loadExpensesList();
        setTimeout(() => setSuccessMsg(null), 4000);
      } else {
        setErrorMsg(res.error || 'Failed to record Cash Out.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error recording Cash Out');
    } finally {
      setSubmitting(false);
    }
  };

  // --------------------------------------------------------------------------
  // TAB 1 (SUPPLIER INVOICE) HANDLERS
  // --------------------------------------------------------------------------
  const handleSupplierChangeForInvoice = async (supplierId: string) => {
    setInvSupplierId(supplierId);
    setInvSelectedPoId('');
    setInvItems([]);
    if (!supplierId) {
      return;
    }
    const sup = suppliers.find(s => s.id === supplierId);
    if (sup?.default_currency) {
      setInvCurrency(sup.default_currency === 'LBP' ? 'LBP' : 'USD');
    }
    try {
      const [poRes, splRes] = await Promise.all([
        api.getOpenPurchaseOrders(undefined, branchId),
        api.getSupplierPriceLists(supplierId)
      ]);
      if (poRes.success && poRes.data) {
        setOpenPurchaseOrders(poRes.data);
      }
      if (splRes.success && splRes.data) {
        // Merge with existing packaging options so we never lose universal/other options
        setSupplierPriceLists(prev => {
          const map = new Map<string, any>();
          prev.forEach(p => map.set(p.id, p));
          splRes.data.forEach((p: any) => map.set(p.id, p));
          return Array.from(map.values());
        });
      }
    } catch (e) {
      console.error('Error loading POs / price lists for supplier:', e);
    }
  };

  // Resolve a PO / Purchasing Request item to its catalog item and linked supplier IDs
  const resolveOrderItemMeta = (it: any) => {
    const cleanName = String(it.item_name || '').trim().toLowerCase();
    const matchedCatalog = catalogItems.find(
      c => (it.item_id && c.id === it.item_id) || (cleanName && String(c.name || '').trim().toLowerCase() === cleanName)
    );
    const resolvedItemId = it.item_id || matchedCatalog?.id || '';
    const linkedSupplierIds = new Set<string>();
    if (matchedCatalog?.supplier_id) linkedSupplierIds.add(matchedCatalog.supplier_id);
    if (resolvedItemId) {
      supplierItems.forEach((si: any) => {
        if (si.item_id === resolvedItemId && si.supplier_id) {
          linkedSupplierIds.add(si.supplier_id);
        }
      });
    }
    return { matchedCatalog, resolvedItemId, linkedSupplierIds };
  };

  // Infer supplier IDs and display name for either a formal PO or a Purchasing Request
  const getPoSupplierSummary = (po: any) => {
    const supIds = new Set<string>();
    if (po.supplier_id) supIds.add(po.supplier_id);
    if (po._source === 'purchasing_request' && Array.isArray(po.items)) {
      po.items.forEach((it: any) => {
        const { linkedSupplierIds } = resolveOrderItemMeta(it);
        linkedSupplierIds.forEach(sid => supIds.add(sid));
      });
    }
    const supNames = Array.from(supIds)
      .map(sid => suppliers.find(s => s.id === sid)?.name)
      .filter(Boolean) as string[];
    const uniqueNames = Array.from(new Set(supNames));
    const displayName = po.supplier?.name || uniqueNames.join(', ');
    return { supIds, uniqueNames, displayName };
  };

  const handlePoSelectForInvoice = async (poId: string) => {
    setInvSelectedPoId(poId);
    if (!poId) {
      setInvItems([]);
      return;
    }
    const po = openPurchaseOrders.find(p => p.id === poId);
    if (!po) return;

    const isPr = po._source === 'purchasing_request';
    let targetSupplierId = invSupplierId;

    // Auto-select supplier from the PO (or inferred primary supplier for a Purchasing Request)
    if (!isPr && po.supplier_id && po.supplier_id !== invSupplierId) {
      targetSupplierId = po.supplier_id;
    } else if (isPr && !invSupplierId) {
      const { supIds } = getPoSupplierSummary(po);
      if (supIds.size > 0) {
        targetSupplierId = Array.from(supIds)[0];
      }
    }

    if (targetSupplierId && targetSupplierId !== invSupplierId) {
      setInvSupplierId(targetSupplierId);
      const sup = suppliers.find(s => s.id === targetSupplierId);
      if (sup?.default_currency) {
        setInvCurrency(sup.default_currency === 'LBP' ? 'LBP' : 'USD');
      }
      try {
        const splRes = await api.getSupplierPriceLists(targetSupplierId);
        if (splRes.success && splRes.data) {
          setSupplierPriceLists(prev => {
            const map = new Map<string, any>();
            prev.forEach(p => map.set(p.id, p));
            splRes.data.forEach((p: any) => map.set(p.id, p));
            return Array.from(map.values());
          });
        }
      } catch (e) {
        console.error('Error loading supplier price lists for PO:', e);
      }
    }

    if (!po.items || !Array.isArray(po.items)) return;

    // For a purchasing request when a supplier is chosen, prefer items belonging to that supplier
    let sourceItems = po.items;
    if (isPr && targetSupplierId) {
      const targetSupIds = new Set<string>([targetSupplierId]);
      if (targetSupplierId === invSupplierId) {
        matchedSupplierIds.forEach(id => targetSupIds.add(id));
      }
      const matchingItems = po.items.filter((it: any) => {
        const { linkedSupplierIds } = resolveOrderItemMeta(it);
        return Array.from(linkedSupplierIds).some(sid => targetSupIds.has(sid));
      });
      if (matchingItems.length > 0) {
        sourceItems = matchingItems;
      }
    }

    const defaultLoc = locations[0]?.id || '';
    const newItems = sourceItems.map((it: any) => {
      const { matchedCatalog, resolvedItemId } = resolveOrderItemMeta(it);
      const ordered = Number(it.purchase_quantity) || 0;
      const received = Number(it.received_purchase_quantity) || 0;
      const outstanding = Math.max(0, ordered - received);
      const effectiveQty = outstanding > 0 ? outstanding : (ordered || 1);

      // For PR items with no price set, propose default packaging & price from price lists / catalog
      const pkgOptions = resolvedItemId ? getItemPackagingOptions(resolvedItemId) : [];
      const defaultPkg = pkgOptions[0];
      const rawPrice = Number(it.purchase_unit_price) || 0;
      const price = rawPrice > 0
        ? rawPrice
        : (defaultPkg?.purchase_unit_price != null ? Number(defaultPkg.purchase_unit_price) : (Number(matchedCatalog?.price_usd) || 0));
      const unit = it.purchase_unit || defaultPkg?.purchase_unit || matchedCatalog?.unit || 'Unit';
      const factor = Number(it.conversion_factor) || Number(it.base_quantity_per_purchase_unit) || (defaultPkg?.base_quantity_per_purchase_unit != null ? Number(defaultPkg.base_quantity_per_purchase_unit) : 1);
      const baseUnit = it.base_unit || defaultPkg?.base_unit || matchedCatalog?.base_unit || unit;
      const presetVat = Number(it.tax_rate) > 0 || String(matchedCatalog?.vat || '').trim().toLowerCase() === 'yes' || matchedCatalog?.vat === true;
      const lineTaxRate = presetVat ? (Number(it.tax_rate) > 0 ? Number(it.tax_rate) : systemVatRate) : 0;

      return {
        item_id: resolvedItemId,
        item_name: it.item_name || matchedCatalog?.name || 'Item',
        po_item_id: isPr ? undefined : it.id,
        _pr_item_id: isPr ? it.id : undefined,
        quantity: effectiveQty,
        ordered_quantity: ordered,
        unit,
        unit_price: price,
        discount_type: '%' as DiscountMode,
        discount_value: '',
        entry_mode: 'unit_price' as const,
        line_total_input: undefined,
        vat_enabled: presetVat,
        tax_rate: lineTaxRate,
        conversion_factor: factor,
        base_unit: baseUnit,
        base_quantity: effectiveQty * factor,
        packaging_option_id: defaultPkg?.id || null,
        location_id: po.destination_location_id || defaultLoc,
        total: Number((effectiveQty * price).toFixed(4))
      };
    });

    setInvItems(newItems);
  };

  // Match selected supplier by ID as well as alias/duplicate suppliers with same normalized name or phone
  const matchedSupplierIds = useMemo(() => {
    const ids = new Set<string>();
    if (invSupplierId) {
      ids.add(invSupplierId);
      const selSupplier = suppliers.find(s => s.id === invSupplierId);
      if (selSupplier) {
        const cleanName = (selSupplier.name || '').toLowerCase().replace(/^(al|el)\s+/, '').trim();
        const cleanPhone = (selSupplier.phone || '').replace(/\D/g, '');
        suppliers.forEach(s => {
          const sCleanName = (s.name || '').toLowerCase().replace(/^(al|el)\s+/, '').trim();
          const sCleanPhone = (s.phone || '').replace(/\D/g, '');
          if ((cleanName && sCleanName === cleanName) || (cleanPhone && sCleanPhone && cleanPhone.length > 5 && sCleanPhone === cleanPhone)) {
            ids.add(s.id);
          }
        });
      }
    }
    return ids;
  }, [invSupplierId, suppliers]);

  // Filter open POs & Purchasing Requests by selected supplier (including aliases), or show all when no supplier is selected
  const filteredOpenPurchaseOrders = useMemo(() => {
    if (!invSupplierId) return openPurchaseOrders;
    return openPurchaseOrders.filter(po => {
      if (po._source === 'purchasing_request') {
        const { supIds } = getPoSupplierSummary(po);
        if (supIds.size === 0) return true;
        return Array.from(supIds).some(sid => sid === invSupplierId || matchedSupplierIds.has(sid));
      }
      return po.supplier_id === invSupplierId || matchedSupplierIds.has(po.supplier_id);
    });
  }, [openPurchaseOrders, invSupplierId, matchedSupplierIds, catalogItems, supplierItems, suppliers]);

  // Helper to resolve packaging options for an item, sorted so preferred/default purchase packaging comes first
  const getItemPackagingOptions = (itemId: string) => {
    const options = supplierPriceLists.filter(p => p.item_id === itemId && p.is_active !== false);
    return options.sort((a, b) => {
      const aIsSupDef = Boolean(a.supplier_id && (a.supplier_id === invSupplierId || matchedSupplierIds.has(a.supplier_id)) && a.is_default);
      const bIsSupDef = Boolean(b.supplier_id && (b.supplier_id === invSupplierId || matchedSupplierIds.has(b.supplier_id)) && b.is_default);
      if (aIsSupDef && !bIsSupDef) return -1;
      if (!aIsSupDef && bIsSupDef) return 1;

      const aIsSup = Boolean(a.supplier_id && (a.supplier_id === invSupplierId || matchedSupplierIds.has(a.supplier_id)));
      const bIsSup = Boolean(b.supplier_id && (b.supplier_id === invSupplierId || matchedSupplierIds.has(b.supplier_id)));
      if (aIsSup && !bIsSup) return -1;
      if (!aIsSup && bIsSup) return 1;

      const aIsUnivDef = Boolean(!a.supplier_id && a.is_default);
      const bIsUnivDef = Boolean(!b.supplier_id && b.is_default);
      if (aIsUnivDef && !bIsUnivDef) return -1;
      if (!aIsUnivDef && bIsUnivDef) return 1;

      const aIsUniv = !a.supplier_id;
      const bIsUniv = !b.supplier_id;
      if (aIsUniv && !bIsUniv) return -1;
      if (!aIsUniv && bIsUniv) return 1;

      if (a.is_default && !b.is_default) return -1;
      if (!a.is_default && b.is_default) return 1;

      return 0;
    });
  };

  const handleAddManualItemToInvoice = (itemId: string, selectedSplId?: string) => {
    const it = catalogItems.find(i => i.id === itemId);
    if (!it) return;
    const defaultLoc = locations[0]?.id || '';
    
    // Propose purchase packaging option by default
    const options = getItemPackagingOptions(it.id);
    const spl = selectedSplId ? options.find(p => p.id === selectedSplId) : options[0];

    const unit = spl?.purchase_unit || it.unit || 'Unit';
    const price = spl?.purchase_unit_price != null ? Number(spl.purchase_unit_price) : (Number(it.price_usd) || 0);
    const factor = spl?.base_quantity_per_purchase_unit != null ? Number(spl.base_quantity_per_purchase_unit) : 1;
    const baseUnit = spl?.base_unit || it.base_unit || it.unit || unit;
    const presetVat = String(it.vat || '').trim().toLowerCase() === 'yes' || it.vat === true;

    setInvItems(prev => [
      ...prev,
      {
        item_id: it.id,
        item_name: it.name,
        quantity: 1,
        unit: unit,
        unit_price: price,
        discount_type: '%' as DiscountMode,
        discount_value: '',
        entry_mode: 'unit_price' as const,
        line_total_input: undefined,
        vat_enabled: presetVat,
        tax_rate: presetVat ? systemVatRate : 0,
        conversion_factor: factor,
        base_unit: baseUnit,
        base_quantity: factor,
        packaging_option_id: spl?.id || null,
        location_id: defaultLoc,
        total: price
      }
    ]);
  };

  // Sorted and filtered items for Supplier Invoice (Supplier items listed first, then others)
  const supplierInvoiceItemsList = useMemo(() => {
    if (!catalogItems || catalogItems.length === 0) return { supplierItems: [], otherItems: [] };

    const supplierItemIds = new Set<string>();
    if (matchedSupplierIds.size > 0) {
      catalogItems.forEach(it => {
        if (matchedSupplierIds.has(it.supplier_id)) {
          supplierItemIds.add(it.id);
        }
      });
      supplierPriceLists.forEach(spl => {
        if (matchedSupplierIds.has(spl.supplier_id) && spl.item_id) {
          supplierItemIds.add(spl.item_id);
        }
      });
      supplierItems.forEach(si => {
        if (matchedSupplierIds.has(si.supplier_id) && si.item_id) {
          supplierItemIds.add(si.item_id);
        }
      });
    }

    const q = invItemSearch.trim().toLowerCase();
    const filtered = catalogItems.filter(it => {
      if (!q) return true;
      return (it.name || '').toLowerCase().includes(q) || (it.unit || '').toLowerCase().includes(q);
    });

    const supplierItemsList: any[] = [];
    const otherItems: any[] = [];

    filtered.forEach(it => {
      const isSupplierItem = supplierItemIds.has(it.id);
      const options = getItemPackagingOptions(it.id);
      const spl = options[0];

      const displayPrice = spl?.purchase_unit_price != null ? Number(spl.purchase_unit_price) : (Number(it.price_usd) || 0);
      const displayUnit = spl?.purchase_unit || it.unit || 'Unit';
      const displayPackDesc = spl ? `${spl.purchase_unit} (${spl.base_quantity_per_purchase_unit} ${spl.base_unit || it.base_unit || it.unit})` : '';

      const enhanced = {
        ...it,
        isSupplierItem,
        displayPrice,
        displayUnit,
        displayPackDesc,
        hasPackagingOption: Boolean(spl)
      };

      if (isSupplierItem) {
        supplierItemsList.push(enhanced);
      } else {
        otherItems.push(enhanced);
      }
    });

    return { supplierItems: supplierItemsList, otherItems };
  }, [catalogItems, invSupplierId, suppliers, supplierPriceLists, supplierItems, invItemSearch, matchedSupplierIds]);

  const handleUpdateInvoiceItem = (index: number, field: string, value: any) => {
    setInvItems(prev => {
      const updated = [...prev];
      const cur = { ...updated[index], [field]: value };

      if (field === 'vat_enabled') {
        cur.vat_enabled = Boolean(value);
        cur.tax_rate = cur.vat_enabled ? (Number(cur.tax_rate) > 0 ? Number(cur.tax_rate) : systemVatRate) : 0;
        if (cur.item_id) {
          const nextVatStr = cur.vat_enabled ? 'yes' : 'no';
          setCatalogItems(catPrev =>
            catPrev.map(c => (c.id === cur.item_id ? { ...c, vat: nextVatStr } : c))
          );
          void api.updateItemVat(cur.item_id, cur.vat_enabled);
        }
      }

      const effectiveTaxRate = cur.vat_enabled ? (Number(cur.tax_rate) || systemVatRate) : 0;

      if (field === 'line_total_input') {
        cur.entry_mode = 'total';
        cur.line_total_input = value;
        const rev = calculateUnitPriceFromTotal({
          totalWithVat: value,
          quantity: cur.quantity,
          discountMode: cur.discount_type || '%',
          discountValue: cur.discount_value || 0,
          taxRate: effectiveTaxRate
        });
        cur.unit_price = rev.unitPrice;
        cur.total = rev.lineNet;
      } else if (field === 'unit_price') {
        cur.entry_mode = 'unit_price';
        cur.line_total_input = undefined;
        const fwd = calculateLineForward({
          quantity: cur.quantity,
          unitPrice: cur.unit_price,
          discountMode: cur.discount_type || '%',
          discountValue: cur.discount_value || 0,
          taxRate: effectiveTaxRate
        });
        cur.total = fwd.lineNet;
      } else if (field === 'quantity' || field === 'discount_type' || field === 'discount_value' || field === 'vat_enabled') {
        if (cur.entry_mode === 'total' && cur.line_total_input !== undefined) {
          const rev = calculateUnitPriceFromTotal({
            totalWithVat: cur.line_total_input,
            quantity: cur.quantity,
            discountMode: cur.discount_type || '%',
            discountValue: cur.discount_value || 0,
            taxRate: effectiveTaxRate
          });
          cur.unit_price = rev.unitPrice;
          cur.total = rev.lineNet;
        } else {
          const fwd = calculateLineForward({
            quantity: cur.quantity,
            unitPrice: cur.unit_price,
            discountMode: cur.discount_type || '%',
            discountValue: cur.discount_value || 0,
            taxRate: effectiveTaxRate
          });
          cur.total = fwd.lineNet;
        }
        if (field === 'quantity') {
          const q = Number(cur.quantity) || 0;
          cur.base_quantity = Number((q * (Number(cur.conversion_factor) || 1)).toFixed(4));
        }
      }

      if (field === 'conversion_factor') {
        const q = Number(cur.quantity) || 0;
        const f = Number(value) || 1;
        cur.base_quantity = Number((q * f).toFixed(4));
      }

      updated[index] = cur;
      return updated;
    });
  };

  const handleRemoveInvoiceItem = (index: number) => {
    setInvItems(prev => prev.filter((_, idx) => idx !== index));
  };

  const invoiceSummary = useMemo(() => {
    let subtotal = 0;
    let vatTotal = 0;
    let itemDiscountTotal = 0;

    invItems.forEach(it => {
      const rate = it.vat_enabled ? (Number(it.tax_rate) || systemVatRate) : 0;
      const calc = calculateLineForward({
        quantity: it.quantity,
        unitPrice: it.unit_price,
        discountMode: it.discount_type || '%',
        discountValue: it.discount_value || 0,
        taxRate: rate
      });
      subtotal += calc.lineNet;
      vatTotal += calc.vatAmount;
      itemDiscountTotal += calc.discountAmount;
    });

    const totals = calculateInvoiceTotals({
      subtotal,
      vatTotal,
      discountMode: invDiscountType,
      discountValue: invDiscountValue
    });

    return {
      ...totals,
      itemDiscountTotal: Number(itemDiscountTotal.toFixed(4))
    };
  }, [invItems, systemVatRate, invDiscountType, invDiscountValue]);

  const invoiceSubtotal = invoiceSummary.subtotal;
  const invoiceVatTotal = invoiceSummary.vatTotal;
  const invoiceDiscountAmount = invoiceSummary.discountAmount;
  const invoiceGrandTotal = invoiceSummary.grandTotal;

  const handleSubmitSupplierInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invSupplierId) {
      setErrorMsg('Please select a supplier.');
      return;
    }
    if (!invNumber.trim()) {
      setErrorMsg('Please enter the supplier invoice number.');
      return;
    }
    if (invItems.length === 0) {
      setErrorMsg('Please add at least one line item to the invoice.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const idempotencyKey = `INV-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const invoiceTotal = Number(invoiceGrandTotal.toFixed(4));
      const selectedPoObj = openPurchaseOrders.find(p => p.id === invSelectedPoId);
      const isPrRef = selectedPoObj?._source === 'purchasing_request';
      const prRefTag = isPrRef && selectedPoObj?.po_number ? `[Ref: ${selectedPoObj.po_number}]` : '';
      const finalNotes = prRefTag && !invNotes.includes(prRefTag)
        ? (invNotes ? `${invNotes} ${prRefTag}` : prRefTag)
        : invNotes;

      const payload = {
        branch_id: branchId,
        supplier_id: invSupplierId,
        invoice_number: invNumber.trim(),
        invoice_date: invDate,
        due_date: invDueDate || null,
        purchase_order_id: isPrRef ? null : (invSelectedPoId || null),
        currency: invCurrency,
        exchange_rate: invCurrency === 'LBP' ? invExchangeRateNum : 1.0,
        tax_rate: 0,
        discount_amount: Number(invoiceDiscountAmount.toFixed(4)),
        notes: finalNotes,
        user_id: cashierName,
        user_name: cashierName,
        confirm_received: invConfirmReceived,
        pay_now: invPayNow,
        payment_method: invPaymentMethod,
        shift_id: activeShiftId || null,
        paid_amount_usd: invPayNow ? (invCurrency === 'USD' ? invoiceTotal : 0) : 0,
        paid_amount_lbp: invPayNow ? (invCurrency === 'LBP' ? invoiceTotal : 0) : 0,
        amount_usd: invPayNow ? (invCurrency === 'USD' ? invoiceTotal : 0) : 0,
        amount_lbp: invPayNow ? (invCurrency === 'LBP' ? invoiceTotal : 0) : 0,
        idempotency_key: idempotencyKey,
        is_direct_purchase: false,
        items: invItems.map(it => {
          const qty = Number(it.quantity) || 1;
          const factor = Number(it.conversion_factor) || 1;
          const lineTaxRate = it.vat_enabled ? (Number(it.tax_rate) || systemVatRate) : 0;
          const lineCalc = calculateLineForward({
            quantity: qty,
            unitPrice: it.unit_price,
            discountMode: it.discount_type || '%',
            discountValue: it.discount_value || 0,
            taxRate: lineTaxRate
          });
          return {
            item_id: it.item_id,
            item_name: it.item_name,
            po_item_id: isPrRef ? null : (it.po_item_id || null),
            quantity: qty,
            purchase_quantity: qty,
            unit: it.unit || 'pcs',
            purchase_unit: it.unit || 'pcs',
            base_unit: it.base_unit || it.unit || 'pcs',
            conversion_factor: factor,
            base_quantity_per_purchase_unit: factor,
            base_quantity: Number((qty * factor).toFixed(4)),
            unit_price: Number(it.unit_price),
            discount_rate: lineCalc.discountRate,
            tax_rate: lineTaxRate,
            line_total: lineCalc.lineNet,
            location_id: it.location_id
          };
        })
      };

      const res = await api.postSupplierInvoice(payload);
      if (res && res.success) {
        if (isPrRef && invConfirmReceived && selectedPoObj?._purchasing_request_id) {
          await api.markPurchasingRequestReceived(
            selectedPoObj._purchasing_request_id,
            invItems.map(it => ({
              pr_item_id: it._pr_item_id,
              quantity: Number(it.quantity) || 0,
              unit_price: Number(it.unit_price) || 0
            })),
            cashierName || 'Cashier'
          );
        }
        setSuccessMsg(`Supplier invoice ${invNumber} recorded successfully!${invConfirmReceived ? ' Stock balances updated.' : ''}${invPayNow ? ' Drawer cash deducted.' : ''}`);
        // Reset form
        setInvNumber('');
        setInvItems([]);
        setInvSelectedPoId('');
        setInvNotes('');
        setInvDiscountValue('');
        setInvDiscountType('%');
        setInvPayNow(false);
        loadExpensesList();
        loadTodaysInvoices();
        api.getOpenPurchaseOrders(undefined, branchId).then(poRes => {
          if (poRes?.success && poRes.data) setOpenPurchaseOrders(poRes.data);
        });
        setInvoiceSubView('todays_list');
        setTimeout(() => setSuccessMsg(null), 4000);
      } else {
        setErrorMsg(res?.error || 'Failed to post supplier invoice.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error posting invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  // --------------------------------------------------------------------------
  // TAB 2 (SUPPLIER PAYMENT) HANDLERS
  // --------------------------------------------------------------------------
  const handleSupplierChangeForPayment = async (supplierId: string) => {
    setPaySupplierId(supplierId);
    setSupplierLedger(null);
    setUnpaidInvoices([]);
    setPayAllocations({});
    setPayAmountUsd('');
    setPayAmountLbp('');
    if (!supplierId) return;

    setLoadingLedger(true);
    try {
      const [ledgerRes, invRes] = await Promise.all([
        api.getSupplierPayableLedger(supplierId),
        api.getSupplierInvoices({ supplier_id: supplierId, status: 'UNPAID' })
      ]);

      if (ledgerRes.success && ledgerRes.data && ledgerRes.data.length > 0) {
        setSupplierLedger(ledgerRes.data[0]);
      }
      if (invRes.success && invRes.data) {
        // Also include PARTIALLY_PAID
        setUnpaidInvoices(invRes.data.filter((i: any) => i.payment_status !== 'PAID'));
      }
    } catch (e) {
      console.error('Error fetching supplier ledger:', e);
    }
    setLoadingLedger(false);
  };

  const handleAutoAllocatePayment = () => {
    const totalUsd = parseFloat(payAmountUsd) || 0;
    if (totalUsd <= 0) return;

    let remaining = totalUsd;
    const allocs: { [id: string]: number } = {};

    for (const inv of unpaidInvoices) {
      if (remaining <= 0) break;
      const outstanding = Number(inv.total_amount_usd) - Number(inv.paid_amount_usd || 0);
      const apply = Math.min(remaining, outstanding);
      allocs[inv.id] = Number(apply.toFixed(2));
      remaining -= apply;
    }

    setPayAllocations(allocs);
  };

  const handleSubmitSupplierPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySupplierId) {
      setErrorMsg('Please select a supplier.');
      return;
    }
    const usd = parseFloat(payAmountUsd) || 0;
    const lbp = parseFloat(payAmountLbp) || 0;

    if (usd === 0 && lbp === 0) {
      setErrorMsg('Please enter payment amount in USD or LBP.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const idempotencyKey = `PAY-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      // Build allocation array
      const allocationsArray = Object.entries(payAllocations)
        .filter(([_, amt]) => (Number(amt) || 0) > 0)
        .map(([invId, amt]) => ({
          invoice_id: invId,
          allocated_usd: Number(amt) || 0
        }));

      const payload = {
        branch_id: branchId,
        supplier_id: paySupplierId,
        payment_method: payPaymentMethod,
        paid_amount_usd: usd,
        paid_amount_lbp: lbp,
        exchange_rate: payExchangeRate,
        notes: payNotes,
        user_id: cashierName,
        user_name: cashierName,
        shift_id: activeShiftId || null,
        allocations: allocationsArray,
        idempotency_key: idempotencyKey
      };

      const res = await api.settleSupplierInvoices(payload);
      if (res && res.success) {
        setSuccessMsg(`Supplier payment settled successfully!${payPaymentMethod.startsWith('CASH') ? ' Drawer cash deducted.' : ''} Stock was not modified.`);
        setPayAmountUsd('');
        setPayAmountLbp('');
        setPayNotes('');
        setPayAllocations({});
        handleSupplierChangeForPayment(paySupplierId);
        loadExpensesList();
        loadTodaysSupplierPayments();
        setTimeout(() => setSuccessMsg(null), 4000);
      } else {
        setErrorMsg(res?.error || 'Failed to settle supplier payment.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error processing payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEditSupplierPayment = (p: any) => {
    setEditingSupplierPaymentId(p.id);
    const u = Number(p.amount_usd) || 0;
    const l = Math.round(Number(p.amount_lbp) || 0);
    setEditPayUsd(u > 0 ? String(u) : '');
    setEditPayLbp(l > 0 ? String(l) : '');
    const pm = String(p.payment_method || 'CASH').toUpperCase();
    if (pm.includes('BANK')) setEditPayMethod('BANK_TRANSFER');
    else if (pm.includes('CHEQUE') || pm.includes('CHECK')) setEditPayMethod('CHEQUE');
    else if (pm.includes('CARD')) setEditPayMethod('CREDIT_CARD');
    else setEditPayMethod((Number(p.amount_lbp) || 0) > 0 && (Number(p.amount_usd) || 0) === 0 ? 'CASH_LBP' : 'CASH_USD');
    setEditPayNotes(p.notes || '');
    setErrorMsg(null);
  };

  const handleSaveEditSupplierPayment = async () => {
    if (!editingSupplierPaymentId) return;
    const usd = parseFloat(editPayUsd) || 0;
    const lbp = parseFloat(editPayLbp) || 0;
    if (usd <= 0 && lbp <= 0) {
      setErrorMsg('Please enter a positive amount in USD or LBP.');
      return;
    }
    setSavingSupplierPaymentEdit(true);
    setErrorMsg(null);
    try {
      const res = await api.updateSupplierPayment({
        payment_id: editingSupplierPaymentId,
        amount_usd: usd,
        amount_lbp: lbp,
        payment_method: editPayMethod,
        notes: editPayNotes,
        exchange_rate: payExchangeRate || systemExchangeRate || 90000,
        updated_by: cashierName
      });
      if (res && res.success) {
        setSuccessMsg('Supplier payment updated successfully.');
        setEditingSupplierPaymentId(null);
        await loadTodaysSupplierPayments();
        await loadExpensesList();
        if (paySupplierId) handleSupplierChangeForPayment(paySupplierId);
        setTimeout(() => setSuccessMsg(null), 4000);
      } else {
        setErrorMsg(res?.error || 'Failed to update supplier payment.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error updating supplier payment.');
    } finally {
      setSavingSupplierPaymentEdit(false);
    }
  };

  const handleDeleteSupplierPayment = async (p: any) => {
    const confirmed = window.confirm(
      `Delete supplier payment to "${p.supplier?.name || 'Supplier'}" ($${(Number(p.amount_usd) || 0).toFixed(2)} / ${Math.round(Number(p.amount_lbp) || 0).toLocaleString()} L.L.)?\n\nThis will reverse the cash drawer deduction and any linked invoice allocations.`
    );
    if (!confirmed) return;
    setDeletingSupplierPaymentId(p.id);
    setErrorMsg(null);
    try {
      const res = await api.deleteSupplierPayment(p.id, cashierName);
      if (res && res.success) {
        setSuccessMsg('Supplier payment deleted and balances reversed.');
        if (editingSupplierPaymentId === p.id) setEditingSupplierPaymentId(null);
        await loadTodaysSupplierPayments();
        await loadExpensesList();
        if (paySupplierId) handleSupplierChangeForPayment(paySupplierId);
        setTimeout(() => setSuccessMsg(null), 4000);
      } else {
        setErrorMsg(res?.error || 'Failed to delete supplier payment.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error deleting supplier payment.');
    } finally {
      setDeletingSupplierPaymentId(null);
    }
  };

  // --------------------------------------------------------------------------
  // TAB 3 (DIRECT PURCHASE) HANDLERS
  // --------------------------------------------------------------------------
  const handleAddDirectItem = (itemId: string) => {
    const it = catalogItems.find(i => i.id === itemId);
    if (!it) return;
    const price = Number(it.price_usd) || 0;

    setDirItems(prev => [
      ...prev,
      {
        item_id: it.id,
        item_name: it.name,
        quantity: 1,
        unit: it.unit || 'Unit',
        unit_price: price,
        total: price
      }
    ]);
  };

  const handleUpdateDirectItem = (index: number, field: string, value: any) => {
    setDirItems(prev => {
      const updated = [...prev];
      const cur = { ...updated[index], [field]: value };
      if (field === 'quantity' || field === 'unit_price') {
        const q = Number(cur.quantity) || 0;
        const p = Number(cur.unit_price) || 0;
        cur.total = Number((q * p).toFixed(4));
      }
      updated[index] = cur;
      return updated;
    });
  };

  const handleRemoveDirectItem = (index: number) => {
    setDirItems(prev => prev.filter((_, idx) => idx !== index));
  };

  const directSubtotal = useMemo(() => {
    return dirItems.reduce((sum, it) => sum + (Number(it.total) || 0), 0);
  }, [dirItems]);

  // Sorted and filtered items for Direct Purchase (Vendor/Supplier items listed first if matched, then others)
  const directPurchaseItemsList = useMemo(() => {
    if (!catalogItems || catalogItems.length === 0) return { supplierItems: [], otherItems: [] };

    // Look for matching supplier if dirSupplierName matches a known supplier
    const matchedSupplier = suppliers.find(s => 
      s.name.toLowerCase() === dirSupplierName.trim().toLowerCase() || s.id === dirSupplierName
    );

    const supplierItemIds = new Set<string>();
    if (matchedSupplier) {
      catalogItems.forEach(it => {
        if (it.supplier_id === matchedSupplier.id) {
          supplierItemIds.add(it.id);
        }
      });
    }

    const q = dirItemSearch.trim().toLowerCase();
    const filtered = catalogItems.filter(it => {
      if (!q) return true;
      return (it.name || '').toLowerCase().includes(q) || (it.unit || '').toLowerCase().includes(q);
    });

    const supplierItems: any[] = [];
    const otherItems: any[] = [];

    filtered.forEach(it => {
      const isSupplierItem = supplierItemIds.has(it.id);
      const enhanced = {
        ...it,
        isSupplierItem,
        displayPrice: Number(it.price_usd) || 0,
        displayUnit: it.unit || 'Unit'
      };

      if (isSupplierItem) {
        supplierItems.push(enhanced);
      } else {
        otherItems.push(enhanced);
      }
    });

    return { supplierItems, otherItems };
  }, [catalogItems, dirSupplierName, suppliers, dirItemSearch]);

  const handleSubmitDirectPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirSupplierName.trim()) {
      setErrorMsg('Please enter a supplier or vendor name for the direct purchase.');
      return;
    }
    if (dirItems.length === 0) {
      setErrorMsg('Please add at least one purchased item.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const idempotencyKey = `DIR-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      // Find or pick a fallback supplier UUID for relational integrity
      const matchedSup = suppliers.find(s => s.name.toLowerCase() === dirSupplierName.trim().toLowerCase()) || suppliers[0];

      const payload = {
        branch_id: branchId,
        supplier_id: matchedSup?.id,
        invoice_number: `DIR-${Date.now().toString().slice(-6)}`,
        invoice_date: date,
        purchase_order_id: null,
        currency: dirPaymentMethod === 'CASH_LBP' ? 'LBP' : 'USD',
        exchange_rate: invExchangeRateNum || 90000,
        notes: `Direct Purchase: ${dirSupplierName.trim()}${dirNotes ? ` - ${dirNotes}` : ''}`,
        user_id: cashierName,
        user_name: cashierName,
        confirm_received: true,
        pay_now: true,
        payment_method: dirPaymentMethod,
        shift_id: activeShiftId || null,
        idempotency_key: idempotencyKey,
        is_direct_purchase: true,
        items: dirItems.map(it => ({
          item_id: it.item_id,
          item_name: it.item_name,
          quantity: Number(it.quantity),
          purchase_quantity: Number(it.quantity),
          unit: it.unit || 'pcs',
          purchase_unit: it.unit || 'pcs',
          base_unit: it.unit || 'pcs',
          unit_price: Number(it.unit_price),
          line_total: Number((Number(it.quantity) * Number(it.unit_price)).toFixed(4)),
          location_id: dirLocationId || locations[0]?.id
        }))
      };

      const res = await api.postSupplierInvoice(payload);
      if (res && res.success) {
        setSuccessMsg('Direct purchase processed successfully! Stock received into inventory and drawer cash deducted.');
        setDirSupplierName('');
        setDirItems([]);
        setDirNotes('');
        loadExpensesList();
        setTimeout(() => setSuccessMsg(null), 4000);
      } else {
        setErrorMsg(res?.error || 'Failed to record direct purchase.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error processing direct purchase.');
    } finally {
      setSubmitting(false);
    }
  };

  // --------------------------------------------------------------------------
  // TAB 4 (GENERAL EXPENSE) HANDLERS
  // --------------------------------------------------------------------------
  const handleSubmitGeneralExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const usd = parseFloat(expAmountUsd) || 0;
    const lbp = parseFloat(expAmountLbp) || 0;

    if (!expPayee.trim()) {
      setErrorMsg('Please enter a payee or description.');
      return;
    }
    if (usd === 0 && lbp === 0) {
      setErrorMsg('Please enter an amount in USD or LBP.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const idempotencyKey = `EXP-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const res = await api.postDrawerCashOutflow({
        shiftId: activeShiftId || '00000000-0000-0000-0000-000000000000',
        amountUsd: usd,
        amountLbp: lbp,
        outflowType: expCategory === 'Cash In / Float' ? 'FLOAT_TOPUP' : 'EXPENSE',
        expenseCategoryCode: expCategory,
        payee: expPayee.trim(),
        reason: expNotes.trim() || expCategory,
        authorizedBy: cashierName,
        createdBy: cashierName,
        idempotencyKey: idempotencyKey
      });

      if (res && res.success) {
        setSuccessMsg('Operational cash outflow recorded in cash drawer!');
        setExpPayee('');
        setExpAmountUsd('');
        setExpAmountLbp('');
        setExpNotes('');
        loadExpensesList();
        setTimeout(() => setSuccessMsg(null), 3000);
      } else {
        setErrorMsg(res?.error || 'Failed to record general expense.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error saving general expense.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteHistoricalDailyPayment = async (id: string) => {
    if (!isShiftActive) {
      alert('⚠️ Cannot delete record: Shift is closed. Historical payments from a closed shift are locked and cannot be deleted.');
      return;
    }
    if (!window.confirm('Delete this cash record?')) return;
    try {
      const res = await deleteDailyPayment(id);
      if (res.success) {
        loadExpensesList();
      } else {
        alert('Failed to delete payment: ' + res.error);
      }
    } catch (e: any) {
      alert('Error: ' + e.message);
    }
  };

  const renderTodaysInvoicesList = () => {
    const totalUsd = todaysInvoices.reduce((acc, inv) => {
      const u = Number(inv.total_amount_usd);
      if (!isNaN(u) && u > 0) return acc + u;
      if (inv.invoice_currency === 'USD') return acc + (Number(inv.total_amount) || 0);
      return acc;
    }, 0);

    const totalLbp = todaysInvoices.reduce((acc, inv) => {
      const l = Number(inv.total_amount_lbp);
      if (!isNaN(l) && l > 0) return acc + l;
      if (inv.invoice_currency === 'LBP') return acc + (Number(inv.total_amount) || 0);
      return acc;
    }, 0);

    const paidCount = todaysInvoices.filter(i => i.payment_status === 'PAID').length;
    const unpaidCount = todaysInvoices.length - paidCount;

    return (
      <div className="space-y-4">
        {/* SUMMARY STATS STRIP */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200">
          <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Today</span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-lg font-black text-slate-900">{todaysInvoices.length}</span>
              <span className="text-xs font-bold text-slate-500">invoices</span>
            </div>
          </div>

          <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Volume ($)</span>
            <span className="text-lg font-black text-emerald-800 block mt-0.5">
              ${totalUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>

          <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Volume (LBP)</span>
            <span className="text-lg font-black text-teal-800 block mt-0.5">
              {Math.round(totalLbp).toLocaleString()} L.L.
            </span>
          </div>

          <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Status</span>
              <div className="flex items-center gap-2 mt-1">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                  {paidCount} Paid
                </span>
                {unpaidCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
                    {unpaidCount} Unpaid
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={loadTodaysInvoices}
              disabled={loadingInvoices}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
              title="Refresh Invoices"
            >
              <RefreshCw size={14} className={loadingInvoices ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* INVOICES LIST / EMPTY STATE */}
        {todaysInvoices.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-2xl border border-dashed border-slate-300 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
              <Receipt size={24} />
            </div>
            <div>
              <span className="text-sm font-black text-slate-800 block">No Invoices Recorded Today</span>
              <span className="text-xs text-slate-500">There are no supplier invoices recorded for date: {date || 'today'}.</span>
            </div>
            <button
              type="button"
              onClick={() => setInvoiceSubView('form')}
              className="px-4 py-2 bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-xs rounded-xl transition cursor-pointer shadow-xs inline-flex items-center gap-2"
            >
              <Plus size={14} />
              <span>Record First Invoice</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {todaysInvoices.map((inv: any) => {
              const isExpanded = expandedInvoiceId === inv.id;
              const isPaid = inv.payment_status === 'PAID';
              const isPartiallyPaid = inv.payment_status === 'PARTIALLY_PAID';
              const isReceived = inv.receipt_status === 'FULLY_RECEIVED';
              const currency = inv.invoice_currency || 'USD';
              const totalAmountNum = Number(inv.total_amount) || 0;
              const rawRate = Number(inv.exchange_rate);
              const rate = (rawRate && rawRate > 1) ? rawRate : (invExchangeRateNum > 1 ? invExchangeRateNum : 90000);

              return (
                <div
                  key={inv.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs hover:border-slate-300 transition space-y-3"
                >
                  {/* HEADER ROW */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-900 font-mono font-black text-xs border border-slate-200">
                        #{inv.invoice_number}
                      </span>
                      <span className="font-black text-sm text-slate-900">
                        {inv.supplier?.name || 'Supplier'}
                      </span>
                      {inv.supplier?.phone && (
                        <span className="text-[11px] text-slate-400 font-medium">
                          ({inv.supplier.phone})
                        </span>
                      )}
                      <span className="text-[10px] font-bold text-slate-400">
                        • {inv.created_at ? new Date(inv.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                      {inv.created_by && (
                        <span className="text-[10px] bg-slate-50 text-slate-600 px-2 py-0.5 rounded-lg border border-slate-200">
                          By: {inv.created_by}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      {/* Payment Status Badge */}
                      <span className={`px-2.5 py-1 rounded-xl text-[11px] font-black border ${
                        isPaid
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : isPartiallyPaid
                          ? 'bg-blue-100 text-blue-800 border-blue-300'
                          : 'bg-amber-100 text-amber-800 border-amber-300'
                      }`}>
                        {inv.payment_status || 'UNPAID'}
                      </span>

                      {/* Stock Receiving Badge */}
                      <span className={`px-2.5 py-1 rounded-xl text-[11px] font-black border ${
                        isReceived
                          ? 'bg-teal-50 text-teal-800 border-teal-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}>
                        {isReceived ? '✓ Stock Received' : 'No Goods Recv'}
                      </span>
                    </div>
                  </div>

                  {/* DETAILS & AMOUNT ROW */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-3 text-xs text-slate-600">
                      <div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">Invoice Date</span>
                        <span className="font-bold text-slate-800">{String(inv.invoice_date).split('T')[0]}</span>
                      </div>
                      <div className="border-l border-slate-200 pl-3">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">Items</span>
                        <span className="font-bold text-slate-800">{inv.items?.length || 0} line items</span>
                      </div>
                      {inv.notes && (
                        <div className="border-l border-slate-200 pl-3 max-w-xs truncate">
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">Notes</span>
                          <span className="text-slate-600 truncate block">{inv.notes}</span>
                        </div>
                      )}
                    </div>

                    <div className="text-right self-end sm:self-auto">
                      <span className="text-base font-black text-slate-900 block">
                        {currency === 'USD' ? `$${totalAmountNum.toFixed(2)}` : `${Math.round(totalAmountNum).toLocaleString()} L.L.`}
                      </span>
                      {Number(inv.discount_amount) > 0 && (
                        <span className="text-[10px] font-bold text-rose-600 block">
                          Invoice Disc: -{currency === 'USD' ? `$${Number(inv.discount_amount).toFixed(2)}` : `${Math.round(Number(inv.discount_amount)).toLocaleString()} L.L.`}
                        </span>
                      )}
                      <span className="text-[11px] font-bold text-slate-400 block">
                        {currency === 'USD' 
                          ? `≈ ${Math.round(totalAmountNum * rate).toLocaleString()} L.L.`
                          : `≈ $${(totalAmountNum / rate).toFixed(2)}`}
                      </span>
                    </div>
                  </div>

                  {/* ACTION BAR */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setExpandedInvoiceId(isExpanded ? null : inv.id)}
                      className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border border-slate-200"
                    >
                      <ChevronDown size={14} className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      <span>{isExpanded ? 'Hide Items' : `View ${inv.items?.length || 0} Items`}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      {!isPaid && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('payment');
                            if (inv.supplier_id) handleSupplierChangeForPayment(inv.supplier_id);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                        >
                          <CreditCard size={13} />
                          <span>Settle / Pay Now</span>
                        </button>
                      )}

                      {isInvoiceLocked(inv) ? (
                        <div 
                          className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-400 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-not-allowed select-none"
                          title="The shift for this invoice is already closed. Invoices are official and locked once the shift is closed."
                        >
                          <Lock size={13} className="text-slate-400" />
                          <span>Locked</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleDeleteInvoice(inv)}
                          disabled={deletingInvoiceId === inv.id}
                          className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          title="Delete invoice (Allowed while shift is open)"
                        >
                          {deletingInvoiceId === inv.id ? (
                            <RefreshCw size={13} className="animate-spin text-rose-600" />
                          ) : (
                            <Trash2 size={13} className="text-rose-600" />
                          )}
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* EXPANDABLE ITEMS TABLE */}
                  {isExpanded && (
                    <div className="mt-2 bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-2">
                      <span className="text-[11px] font-black text-slate-800 uppercase tracking-wider block">
                        Line Items Breakdown
                      </span>
                      {(!inv.items || inv.items.length === 0) ? (
                        <p className="text-xs text-slate-400 italic">No line item details available.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 text-[10px] font-black text-slate-500 uppercase">
                                <th className="pb-1.5">Item</th>
                                <th className="pb-1.5 text-center">Invoiced Qty</th>
                                <th className="pb-1.5 text-right">Unit Price</th>
                                <th className="pb-1.5 text-right">Line Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/60 font-medium">
                              {inv.items.map((it: any, itIdx: number) => (
                                <tr key={it.id || itIdx}>
                                  <td className="py-1.5 font-bold text-slate-800">
                                    {it.item_name || 'Item'}
                                    {Number(it.conversion_factor || 1) > 1 && (
                                      <span className="block text-[10px] text-slate-400 font-normal">
                                        Factor: {it.conversion_factor} {it.base_unit || 'base'} / {it.purchase_unit || it.unit}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 text-center text-slate-700">
                                    {it.invoiced_quantity || it.quantity} {it.purchase_unit || it.unit || 'pcs'}
                                  </td>
                                  <td className="py-1.5 text-right text-slate-700">
                                    {currency === 'USD' ? `$${Number(it.unit_price).toFixed(2)}` : `${Math.round(Number(it.unit_price)).toLocaleString()} L.L.`}
                                    {Number(it.discount_rate) > 0 && (
                                      <span className="block text-[10px] font-bold text-rose-600">
                                        -{Number(it.discount_rate).toFixed(2).replace(/\.?0+$/, '')}% disc
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 text-right font-black text-slate-900">
                                    {currency === 'USD' ? `$${Number(it.line_total).toFixed(2)}` : `${Math.round(Number(it.line_total)).toLocaleString()} L.L.`}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderPaymentsList = () => (
    <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3 mt-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black text-slate-900 uppercase tracking-wider block">
          Recorded Shift Cash Flow &amp; Payments ({dailyPaymentsList.length})
        </span>
        <button
          type="button"
          onClick={loadExpensesList}
          className="text-[11px] font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1 transition cursor-pointer"
        >
          <RefreshCw size={12} className={loadingPayments ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {loadingPayments ? (
        <div className="py-6 text-center text-slate-500 text-xs">Loading payments...</div>
      ) : dailyPaymentsList.length === 0 ? (
        <div className="py-6 text-center text-slate-500 text-xs border border-dashed border-slate-300 rounded-xl">
          No payments or cash movements recorded for this shift yet.
        </div>
      ) : (
        <div className="space-y-2">
          {dailyPaymentsList.map(p => {
            const isCashIn = p.type === 'CashIn';
            const isCashOut = p.type === 'CashOut' || (typeof p.type === 'string' && p.type.startsWith('Cashout'));
            return (
              <div
                key={p.id}
                className={`p-3 bg-white border rounded-xl flex items-center justify-between text-xs shadow-xs ${
                  isCashIn ? 'border-emerald-200 bg-emerald-50/30' : isCashOut ? 'border-amber-200 bg-amber-50/20' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold ${
                    isCashIn ? 'bg-emerald-100 text-emerald-800' : isCashOut ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                  }`}>
                    {isCashIn ? <ArrowDownCircle size={16} /> : isCashOut ? <ArrowUpCircle size={16} /> : <Receipt size={14} />}
                  </div>
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-2">
                      <span>{p.supplier || p.reason || 'Payment'}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-black ${
                        isCashIn ? 'bg-emerald-100 text-emerald-800' : isCashOut ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                      }`}>
                        {p.type}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 font-medium">
                      Cashier: <span className="text-slate-700 font-semibold">{p.user_name}</span>
                      {p.created_at && (
                        <span className="ml-2 text-slate-400">
                          {new Date(p.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right font-mono font-bold">
                    {parseFloat(p.amount_usd) > 0 && (
                      <div className={isCashIn ? 'text-emerald-700' : 'text-slate-900'}>
                        {isCashIn ? '+' : isCashOut ? '-' : ''}${parseFloat(p.amount_usd).toFixed(2)}
                      </div>
                    )}
                    {parseFloat(p.amount_lbp) > 0 && (
                      <div className="text-emerald-800 text-[11px]">
                        {isCashIn ? '+' : isCashOut ? '-' : ''}{parseFloat(p.amount_lbp).toLocaleString()} LBP
                      </div>
                    )}
                  </div>

                  {isShiftActive && (!p.date || String(p.date).split('T')[0].split(' ')[0] >= ((activeShiftDate ? String(activeShiftDate).split('T')[0] : '') || date || new Date().toLocaleDateString('en-CA'))) ? (
                    <button
                      type="button"
                      onClick={() => handleDeleteHistoricalDailyPayment(p.id)}
                      className="text-slate-400 hover:text-rose-600 transition cursor-pointer p-1"
                      title="Delete record"
                    >
                      <Trash2 size={14} />
                    </button>
                  ) : (
                    <span
                      className="text-slate-300 p-1 cursor-not-allowed inline-flex items-center"
                      title="Shift is closed — payment records cannot be deleted"
                    >
                      <Lock size={13} />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-6xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden text-slate-900 animate-in fade-in zoom-in-95 duration-150">
        
        {/* HEADER */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-[#1e5c4f] border border-emerald-200 flex items-center justify-center text-xl font-black shadow-xs">
              💳
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">POS Payments &amp; Receiving Center</h2>
              <p className="text-xs text-slate-500 font-medium">
                Cash in/out, supplier invoices, payments &amp; expenses • <strong className="text-slate-700">{branchName}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600">
              <span>Shift: <strong className="text-emerald-700">{shift}</strong></span>
              <span className="mx-2 text-slate-300">•</span>
              <span>Cashier: <strong className="text-slate-900">{cashierName}</strong></span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 flex items-center justify-center transition cursor-pointer shadow-xs"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* 6 NAVIGATION TABS */}
        <div className="flex items-center border-b border-slate-200 bg-slate-50 px-6 gap-2 flex-shrink-0 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('cashin')}
            className={`py-3 px-4 text-xs font-black border-b-2 flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'cashin'
                ? 'border-emerald-600 text-emerald-800 bg-emerald-50/80'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowDownCircle size={15} className="text-emerald-600" />
            <span>1. Cash In</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cashout')}
            className={`py-3 px-4 text-xs font-black border-b-2 flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'cashout'
                ? 'border-amber-600 text-amber-800 bg-amber-50/80'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowUpCircle size={15} className="text-amber-600" />
            <span>2. Cash Out</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('invoice');
              loadTodaysInvoices();
              api.getOpenPurchaseOrders(undefined, branchId).then(poRes => {
                if (poRes?.success && poRes.data) setOpenPurchaseOrders(poRes.data);
              });
            }}
            className={`py-3 px-4 text-xs font-black border-b-2 flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'invoice'
                ? 'border-[#1e5c4f] text-[#1e5c4f] bg-emerald-50/80'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Receipt size={15} />
            <span>3. Supplier Invoice</span>
            {todaysInvoices.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                {todaysInvoices.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('payment');
              loadTodaysSupplierPayments();
            }}
            className={`py-3 px-4 text-xs font-black border-b-2 flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'payment'
                ? 'border-[#1e5c4f] text-[#1e5c4f] bg-emerald-50/80'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard size={15} />
            <span>4. Supplier Payment</span>
            {todaysSupplierPayments.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                {todaysSupplierPayments.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('expense')}
            className={`py-3 px-4 text-xs font-black border-b-2 flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'expense'
                ? 'border-[#1e5c4f] text-[#1e5c4f] bg-emerald-50/80'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <DollarSign size={15} />
            <span>5. Expenses</span>
          </button>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs font-bold flex items-center gap-2 shadow-xs">
              <AlertCircle size={16} className="text-rose-600 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-xs font-bold flex items-center gap-2 shadow-xs">
              <CheckCircle2 size={16} className="text-[#1e5c4f] flex-shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB: CASH IN */}
          {/* ================================================================ */}
          {activeTab === 'cashin' && (
            <form onSubmit={handleSubmitCashIn} className="space-y-4">
              <div className="p-5 bg-emerald-50/50 border border-emerald-200 rounded-2xl space-y-4">
                <div className="flex items-center gap-2">
                  <ArrowDownCircle size={20} className="text-emerald-700" />
                  <div>
                    <span className="text-xs font-black text-emerald-950 uppercase tracking-wider block">
                      Cash In Authorization &amp; Drawer Deposit
                    </span>
                    <span className="text-[11px] text-slate-600 font-medium">
                      Select authorizing staff member and enter their PIN to deposit cash into the active drawer.
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  {/* User Selection */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                      Authorizing Staff Member *
                    </label>
                    <select
                      value={cashInUserId}
                      onChange={(e) => handleSelectCashInUser(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                    >
                      <option value="">-- Select Staff Member --</option>
                      {branchUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.display_name || u.name} {u.role ? `(${u.role})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* PIN Entry & Verification */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                      Staff Member PIN Code *
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={8}
                          disabled={!cashInUserId || cashInPinVerified}
                          value={cashInPin}
                          onChange={(e) => {
                            setCashInPin(e.target.value);
                            setCashInPinVerified(false);
                            setCashInPinError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleVerifyCashInPin();
                            }
                          }}
                          placeholder={cashInUserId ? 'Enter PIN code' : 'Select user first'}
                          className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-400 shadow-2xs"
                        />
                        <Lock size={14} className="absolute right-3 top-3 text-slate-400 pointer-events-none" />
                      </div>

                      {!cashInPinVerified ? (
                        <button
                          type="button"
                          onClick={handleVerifyCashInPin}
                          disabled={!cashInUserId || !cashInPin.trim() || cashInPinVerifying}
                          className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 text-white disabled:text-slate-400 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 shadow-xs whitespace-nowrap"
                        >
                          {cashInPinVerifying ? (
                            <RefreshCw size={13} className="animate-spin" />
                          ) : (
                            <Check size={14} />
                          )}
                          <span>Verify PIN</span>
                        </button>
                      ) : (
                        <div className="px-3.5 py-2.5 bg-emerald-100 border border-emerald-300 text-emerald-800 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-2xs whitespace-nowrap">
                          <CheckCircle2 size={15} className="text-emerald-700" />
                          <span>PIN Accepted</span>
                        </div>
                      )}
                    </div>

                    {cashInPinError && (
                      <p className="text-[11px] text-rose-600 font-bold mt-1.5 flex items-center gap-1">
                        <AlertCircle size={12} />
                        {cashInPinError}
                      </p>
                    )}

                    {cashInPinVerified && (
                      <p className="text-[11px] text-emerald-700 font-bold mt-1.5 flex items-center gap-1">
                        <CheckCircle2 size={12} />
                        Authorized by {branchUsers.find(u => u.id === cashInUserId)?.display_name || branchUsers.find(u => u.id === cashInUserId)?.name}
                      </p>
                    )}
                  </div>
                </div>

                {/* Amount inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pt-2 border-t border-emerald-200/60">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Amount USD ($)</label>
                    <div className="relative">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        disabled={!cashInPinVerified}
                        value={cashInUsd}
                        onChange={(e) => setCashInUsd(sanitizeNumericInput(e.target.value))}
                        placeholder="0.00"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-400 shadow-2xs"
                      />
                      <span className="absolute right-3 top-2 text-xs font-bold text-slate-400">$</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Amount LBP (L.L.)</label>
                    <div className="relative">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        disabled={!cashInPinVerified}
                        value={cashInLbp}
                        onChange={(e) => setCashInLbp(sanitizeNumericInput(e.target.value))}
                        placeholder="0"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-400 shadow-2xs"
                      />
                      <span className="absolute right-3 top-2 text-[10px] font-bold text-slate-400">LBP</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Notes / Reason</label>
                    <input
                      type="text"
                      disabled={!cashInPinVerified}
                      value={cashInNotes}
                      onChange={(e) => setCashInNotes(e.target.value)}
                      placeholder="e.g. Float addition, handover, change"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-400 shadow-2xs"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={submitting || !cashInPinVerified || ((parseFloat(cashInUsd) || 0) <= 0 && (parseFloat(cashInLbp) || 0) <= 0)}
                    className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 text-white disabled:text-slate-400 font-black text-xs transition shadow-xs cursor-pointer flex items-center gap-2"
                  >
                    {submitting ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
                    <span>Record Cash In</span>
                  </button>
                </div>
              </div>

              {renderPaymentsList()}
            </form>
          )}

          {/* ================================================================ */}
          {/* TAB: CASH OUT */}
          {/* ================================================================ */}
          {activeTab === 'cashout' && (
            <form onSubmit={handleSubmitCashOut} className="space-y-4">
              <div className="p-5 bg-amber-50/50 border border-amber-200 rounded-2xl space-y-4">
                <div className="flex items-center gap-2">
                  <ArrowUpCircle size={20} className="text-amber-700" />
                  <div>
                    <span className="text-xs font-black text-amber-950 uppercase tracking-wider block">
                      Cash Out / Withdrawal
                    </span>
                    <span className="text-[11px] text-slate-600 font-medium">
                      Select reason (Bank, Salary, or Loan) and record money taken from drawer.
                    </span>
                  </div>
                </div>

                {/* Reason Selector (Bank, Salary, Loan) */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1.5">
                    Select Cash Out Reason *
                  </label>
                  <div className="grid grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => { setCashOutReason('Bank'); }}
                      className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition cursor-pointer text-xs font-black ${
                        cashOutReason === 'Bank'
                          ? 'bg-amber-100 border-amber-600 text-amber-950 shadow-xs ring-2 ring-amber-500/20'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Building size={18} className={cashOutReason === 'Bank' ? 'text-amber-700' : 'text-slate-400'} />
                      <span>🏦 Bank</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => { setCashOutReason('Salary'); }}
                      className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition cursor-pointer text-xs font-black ${
                        cashOutReason === 'Salary'
                          ? 'bg-amber-100 border-amber-600 text-amber-950 shadow-xs ring-2 ring-amber-500/20'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <User size={18} className={cashOutReason === 'Salary' ? 'text-amber-700' : 'text-slate-400'} />
                      <span>💼 Salary</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => { setCashOutReason('Loan'); }}
                      className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition cursor-pointer text-xs font-black ${
                        cashOutReason === 'Loan'
                          ? 'bg-amber-100 border-amber-600 text-amber-950 shadow-xs ring-2 ring-amber-500/20'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <CreditCard size={18} className={cashOutReason === 'Loan' ? 'text-amber-700' : 'text-slate-400'} />
                      <span>🤝 Loan</span>
                    </button>
                  </div>
                </div>

                {/* User Selection & PIN Verification (required for Bank, Salary, and Loan) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                      {cashOutReason === 'Bank'
                        ? 'Authorized By (Staff Member) *'
                        : `Employee Recipient (${cashOutReason}) *`}
                    </label>
                    <select
                      value={cashOutUserId}
                      onChange={(e) => handleSelectCashOutUser(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-2xs"
                    >
                      <option value="">-- Select Employee --</option>
                      {branchUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.display_name || u.name} {u.role ? `(${u.role})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* PIN Entry & Verification (matches Cash In) */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                      Staff Member PIN Code *
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={8}
                          disabled={!cashOutUserId || cashOutPinVerified}
                          value={cashOutPin}
                          onChange={(e) => {
                            setCashOutPin(e.target.value);
                            setCashOutPinVerified(false);
                            setCashOutPinError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleVerifyCashOutPin();
                            }
                          }}
                          placeholder={cashOutUserId ? 'Enter PIN code' : 'Select user first'}
                          className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-slate-100 disabled:text-slate-400 shadow-2xs"
                        />
                        <Lock size={14} className="absolute right-3 top-3 text-slate-400 pointer-events-none" />
                      </div>

                      {!cashOutPinVerified ? (
                        <button
                          type="button"
                          onClick={handleVerifyCashOutPin}
                          disabled={!cashOutUserId || !cashOutPin.trim() || cashOutPinVerifying}
                          className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-200 text-white disabled:text-slate-400 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 shadow-xs whitespace-nowrap"
                        >
                          {cashOutPinVerifying ? (
                            <RefreshCw size={13} className="animate-spin" />
                          ) : (
                            <Check size={14} />
                          )}
                          <span>Verify PIN</span>
                        </button>
                      ) : (
                        <div className="px-3.5 py-2.5 bg-emerald-100 border border-emerald-300 text-emerald-800 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-2xs whitespace-nowrap">
                          <CheckCircle2 size={15} className="text-emerald-700" />
                          <span>PIN Accepted</span>
                        </div>
                      )}
                    </div>

                    {cashOutPinError && (
                      <p className="text-[11px] text-rose-600 font-bold mt-1.5 flex items-center gap-1">
                        <AlertCircle size={12} />
                        {cashOutPinError}
                      </p>
                    )}

                    {cashOutPinVerified && (
                      <p className="text-[11px] text-emerald-700 font-bold mt-1.5 flex items-center gap-1">
                        <CheckCircle2 size={12} />
                        Authorized by {branchUsers.find(u => u.id === cashOutUserId)?.display_name || branchUsers.find(u => u.id === cashOutUserId)?.name}
                      </p>
                    )}
                  </div>
                </div>

                {/* Bank Name / Details (only for Bank cash out) */}
                {cashOutReason === 'Bank' && (
                  <div className="pt-1">
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                      Bank Name / Details *
                    </label>
                    <input
                      type="text"
                      disabled={!cashOutPinVerified}
                      value={cashOutBankName}
                      onChange={(e) => setCashOutBankName(e.target.value)}
                      placeholder="e.g. Bank, Petty Cash..."
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-slate-100 disabled:text-slate-400 shadow-2xs"
                    />
                    <div className="flex items-center gap-2 mt-2 flex-wrap">
                      {['Bank', 'Petty Cash'].map(bank => (
                        <button
                          key={bank}
                          type="button"
                          disabled={!cashOutPinVerified}
                          onClick={() => setCashOutBankName(bank)}
                          className={`px-3 py-1 border text-xs font-bold rounded-lg cursor-pointer transition shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed ${
                            cashOutBankName === bank
                              ? 'bg-amber-100 border-amber-600 text-amber-950 ring-1 ring-amber-500'
                              : 'bg-white hover:bg-amber-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          {bank}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Amount inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pt-2 border-t border-amber-200/60">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Amount USD ($)</label>
                    <div className="relative">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        disabled={!cashOutPinVerified}
                        value={cashOutUsd}
                        onChange={(e) => setCashOutUsd(sanitizeNumericInput(e.target.value))}
                        placeholder="0.00"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-slate-100 disabled:text-slate-400 shadow-2xs"
                      />
                      <span className="absolute right-3 top-2 text-xs font-bold text-slate-400">$</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Amount LBP (L.L.)</label>
                    <div className="relative">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        disabled={!cashOutPinVerified}
                        value={cashOutLbp}
                        onChange={(e) => setCashOutLbp(sanitizeNumericInput(e.target.value))}
                        placeholder="0"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-slate-100 disabled:text-slate-400 shadow-2xs"
                      />
                      <span className="absolute right-3 top-2 text-[10px] font-bold text-slate-400">LBP</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Notes / Description</label>
                    <input
                      type="text"
                      disabled={!cashOutPinVerified}
                      value={cashOutNotes}
                      onChange={(e) => setCashOutNotes(e.target.value)}
                      placeholder={`e.g. ${cashOutReason} withdrawal details`}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-slate-100 disabled:text-slate-400 shadow-2xs"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={submitting || !cashOutPinVerified || ((parseFloat(cashOutUsd) || 0) <= 0 && (parseFloat(cashOutLbp) || 0) <= 0)}
                    className="px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-200 text-white disabled:text-slate-400 font-black text-xs transition shadow-xs cursor-pointer flex items-center gap-2"
                  >
                    {submitting ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
                    <span>Record Cash Out ({cashOutReason})</span>
                  </button>
                </div>
              </div>

              {renderPaymentsList()}
            </form>
          )}

          {/* ================================================================ */}
          {/* TAB 3: SUPPLIER INVOICE (PHASE 4) */}
          {/* ================================================================ */}
          {activeTab === 'invoice' && (
            <div className="space-y-4">
              {/* Centralized Engine Quick Launcher */}
              <div className="p-3.5 bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#1e5c4f]/10 border border-[#1e5c4f]/20 flex items-center justify-center text-[#1e5c4f]">
                    <FileText size={20} />
                  </div>
                  <div>
                    <span className="text-xs font-black text-slate-900 block">FLOW Centralized Invoice Engine</span>
                    <span className="text-[11px] text-slate-600 font-medium">AI camera scan, PDF upload, catalog matching &amp; packaging conversion</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsFullInvoicesModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-[#1e5c4f] hover:bg-[#1e5c4f]/90 text-white font-black text-xs transition shadow-xs cursor-pointer flex items-center gap-2 whitespace-nowrap self-stretch sm:self-auto justify-center"
                >
                  <Plus size={14} /> Open Scanner &amp; History
                </button>
              </div>

              {/* Sub-view toggle: Enter / Scan Invoice vs Today's Invoices */}
              <div className="flex items-center justify-between bg-slate-100 p-1.5 rounded-2xl border border-slate-200 shadow-2xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInvoiceSubView('form')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-2 ${
                      invoiceSubView === 'form'
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Plus size={14} className={invoiceSubView === 'form' ? 'text-emerald-700' : ''} />
                    <span>Enter / Manual Invoice</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInvoiceSubView('todays_list')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-2 ${
                      invoiceSubView === 'todays_list'
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText size={14} className={invoiceSubView === 'todays_list' ? 'text-emerald-700' : ''} />
                    <span>Today's Invoices</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      invoiceSubView === 'todays_list'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    }`}>
                      {todaysInvoices.length}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-2 pr-1">
                  <span className="text-[11px] font-bold text-slate-500 hidden sm:inline">
                    {date || 'Today'}
                  </span>
                  <button
                    type="button"
                    onClick={loadTodaysInvoices}
                    disabled={loadingInvoices}
                    className="p-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 transition cursor-pointer"
                    title="Refresh Today's Invoices"
                  >
                    <RefreshCw size={13} className={loadingInvoices ? 'animate-spin' : ''} />
                  </button>
                </div>
              </div>

              {invoiceSubView === 'todays_list' ? (
                renderTodaysInvoicesList()
              ) : (
                <form onSubmit={handleSubmitSupplierInvoice} className="space-y-4">

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <span className="text-xs font-black text-slate-900 uppercase tracking-wider block">
                  Supplier &amp; Purchase Order Information
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
                  {/* Supplier selector */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Supplier *</label>
                    <select
                      value={invSupplierId}
                      onChange={(e) => handleSupplierChangeForInvoice(e.target.value)}
                      className="w-full bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-2 text-slate-900 text-xs font-bold outline-none shadow-xs cursor-pointer"
                      required
                    >
                      <option value="">-- Choose Supplier --</option>
                      {suppliers.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.name} {s.phone ? `(${s.phone})` : ''} [{s.default_currency || 'USD'}]
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Purchase order link */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                      Purchase Order Ref (Optional){filteredOpenPurchaseOrders.length > 0 ? ` (${filteredOpenPurchaseOrders.length})` : ''}
                    </label>
                    <select
                      value={invSelectedPoId}
                      onChange={(e) => handlePoSelectForInvoice(e.target.value)}
                      className="w-full bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-2 text-slate-900 text-xs font-bold outline-none shadow-xs cursor-pointer"
                    >
                      <option value="">No PO (Direct Invoice)</option>
                      {filteredOpenPurchaseOrders.map(po => {
                        const { displayName: supName } = getPoSupplierSummary(po);
                        const dateLabel = po.expected_delivery_date
                          ? `Due: ${po.expected_delivery_date}`
                          : (po.order_date ? po.order_date : '');
                        return (
                          <option key={po.id} value={po.id}>
                            {po.po_number}
                            {!invSupplierId && supName ? ` • ${supName}` : ''}
                            {po.department ? ` • ${po.department}` : ''}
                            {po.status ? ` [${po.status}]` : ''}
                            {dateLabel ? ` (${dateLabel})` : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* Invoice Number */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Invoice Number *</label>
                    <input
                      type="text"
                      value={invNumber}
                      onChange={(e) => setInvNumber(e.target.value)}
                      placeholder="e.g. INV-9042"
                      required
                      className="w-full bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-2 text-slate-900 text-xs font-bold outline-none shadow-xs"
                    />
                  </div>

                  {/* Invoice Date */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Invoice Date</label>
                    <input
                      type="date"
                      value={invDate}
                      onChange={(e) => setInvDate(e.target.value)}
                      className="w-full bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-2 text-slate-900 text-xs font-bold outline-none shadow-xs"
                    />
                  </div>

                  {/* Currency Toggle */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Currency *</label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setInvCurrency('USD')}
                        className={`flex-1 py-2 px-2 rounded-xl text-xs font-black transition cursor-pointer border ${
                          invCurrency === 'USD'
                            ? 'bg-[#1e5c4f] text-white border-[#1e5c4f] shadow-xs'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        USD ($)
                      </button>
                      <button
                        type="button"
                        onClick={() => setInvCurrency('LBP')}
                        className={`flex-1 py-2 px-2 rounded-xl text-xs font-black transition cursor-pointer border ${
                          invCurrency === 'LBP'
                            ? 'bg-[#1e5c4f] text-white border-[#1e5c4f] shadow-xs'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        LBP (L.L.)
                      </button>
                    </div>
                  </div>
                </div>

                {invCurrency === 'LBP' && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                    <div className="flex items-center gap-2">
                      <span className="font-bold">LBP Exchange Rate:</span>
                      <input
                        type="number"
                        min="1000"
                        step="500"
                        value={invExchangeRate}
                        onChange={(e) => setInvExchangeRate(sanitizeNumericInput(e.target.value))}
                        placeholder="90000"
                        className="w-32 bg-white border border-amber-300 rounded-lg px-2.5 py-1 text-slate-900 font-mono font-bold text-xs outline-none"
                      />
                      <span className="font-semibold text-slate-600">L.L. / $1</span>
                    </div>
                    <span className="text-[11px] text-amber-700">
                      Standard cost & balances will convert at {invExchangeRateNum.toLocaleString()} L.L. per USD
                    </span>
                  </div>
                )}
              </div>

              {/* Purchased Items Section */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-900 uppercase tracking-wider">
                    Purchased Items &amp; Stock Delivery
                  </span>
                  
                  {/* Search and item selection controls */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Item Search Input */}
                    <div className="relative">
                      <input
                        type="text"
                        value={invItemSearch}
                        onChange={(e) => setInvItemSearch(e.target.value)}
                        placeholder="🔍 Search items..."
                        className="bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 font-medium outline-none shadow-xs w-36 sm:w-48"
                      />
                      {invItemSearch && (
                        <button
                          type="button"
                          onClick={() => setInvItemSearch('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {/* Item Selector Dropdown */}
                    <select
                      id="pos-invoice-add-item"
                      defaultValue=""
                      className="bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-1.5 text-xs text-slate-900 font-bold outline-none shadow-xs max-w-xs cursor-pointer"
                    >
                      <option value="">+ Add item from catalog</option>
                      {supplierInvoiceItemsList.supplierItems.length > 0 && (
                        <optgroup label="⭐ Items from Selected Supplier">
                          {supplierInvoiceItemsList.supplierItems.map(it => (
                            <option key={it.id} value={it.id}>
                              ⭐ {it.name} ({it.displayPackDesc || it.displayUnit}) - ${it.displayPrice.toFixed(2)}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label={supplierInvoiceItemsList.supplierItems.length > 0 ? "Other Catalog Items" : "Catalog Items"}>
                        {supplierInvoiceItemsList.otherItems.map(it => (
                          <option key={it.id} value={it.id}>
                            {it.name} ({it.displayPackDesc || it.displayUnit || it.unit || 'Unit'}) - ${it.displayPrice.toFixed(2)}
                          </option>
                        ))}
                      </optgroup>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        const sel = document.getElementById('pos-invoice-add-item') as HTMLSelectElement;
                        if (sel && sel.value) {
                          handleAddManualItemToInvoice(sel.value);
                          sel.value = '';
                        }
                      }}
                      className="px-3 py-1.5 bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black rounded-xl text-xs transition cursor-pointer shadow-xs"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Direct quick-add matches bar when searching */}
                {invItemSearch.trim() && (
                  <div className="flex items-center gap-1.5 flex-wrap p-2.5 bg-slate-100 rounded-xl border border-slate-300 text-xs">
                    <span className="text-[10px] uppercase font-black text-slate-700 mr-1 flex items-center gap-1">
                      <span>⚡</span> Direct Matches:
                    </span>
                    {supplierInvoiceItemsList.supplierItems.slice(0, 6).map(it => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => {
                          handleAddManualItemToInvoice(it.id);
                          setInvItemSearch('');
                        }}
                        className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition shadow-2xs"
                      >
                        ⭐ {it.name} ({it.displayPackDesc || it.displayUnit}: ${it.displayPrice.toFixed(2)}) +
                      </button>
                    ))}
                    {supplierInvoiceItemsList.otherItems.slice(0, 6).map(it => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => {
                          handleAddManualItemToInvoice(it.id);
                          setInvItemSearch('');
                        }}
                        className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer transition shadow-2xs"
                      >
                        {it.name} ({it.displayPackDesc || it.displayUnit}: ${it.displayPrice.toFixed(2)}) +
                      </button>
                    ))}
                    {supplierInvoiceItemsList.supplierItems.length === 0 && supplierInvoiceItemsList.otherItems.length === 0 && (
                      <span className="text-slate-500 text-[11px] italic">No items match "{invItemSearch}"</span>
                    )}
                  </div>
                )}

                {invItems.length === 0 ? (
                  <div className="py-6 text-center text-slate-500 text-xs border border-dashed border-slate-300 rounded-xl">
                    No items selected. Select a Purchase Order above to auto-populate items or add manually.
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-[11px] text-emerald-800 bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-1.5 font-semibold">
                      Tip: Enter either <strong>Unit Price</strong> or row <strong>Total</strong> (incl. VAT) — entering Total automatically reverse-calculates Unit Price.
                    </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse min-w-[820px]">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-600 font-bold">
                          <th className="py-2 px-2">Item Name</th>
                          <th className="py-2 px-2 w-20">Qty Recv</th>
                          <th className="py-2 px-2 w-32">Unit / Packaging</th>
                          <th className="py-2 px-2 w-28">Unit Price ({invCurrency === 'USD' ? '$' : 'L.L.'})</th>
                          <th className="py-2 px-2 w-32">Discount</th>
                          <th className="py-2 px-2 w-20 text-center">VAT ({systemVatRate}%)</th>
                          <th className="py-2 px-2 w-32">Destination</th>
                          <th className="py-2 px-2 w-32 text-right">Total ({invCurrency === 'USD' ? '$' : 'L.L.'})</th>
                          <th className="py-2 px-2 w-8"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {invItems.map((it, idx) => {
                          const lineVatRate = it.vat_enabled ? (Number(it.tax_rate) || systemVatRate) : 0;
                          const lineCalc = calculateLineForward({
                            quantity: it.quantity,
                            unitPrice: it.unit_price,
                            discountMode: it.discount_type || '%',
                            discountValue: it.discount_value || 0,
                            taxRate: lineVatRate
                          });
                          const lineVatAmt = lineCalc.vatAmount;
                          const lineTotalWithVat = lineCalc.lineTotalWithVat;
                          const itemDiscMode: DiscountMode = it.discount_type || '%';
                          const totalDisplayVal = it.entry_mode === 'total'
                            ? (it.line_total_input ?? '')
                            : (lineTotalWithVat > 0
                                ? (invCurrency === 'LBP' ? String(Math.round(lineTotalWithVat)) : String(Number(lineTotalWithVat.toFixed(2))))
                                : '');
                          return (
                          <tr key={idx} className="border-b border-slate-200 hover:bg-slate-50">
                            <td className="py-2 px-2 font-bold text-slate-900">
                              {it.item_name}
                              {it.ordered_quantity !== undefined && (
                                <span className="block text-[10px] text-slate-500 font-normal">
                                  PO Ordered: {it.ordered_quantity} {it.unit}
                                </span>
                              )}
                              {it.conversion_factor && it.conversion_factor > 1 && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-semibold mt-0.5 border border-emerald-200">
                                  📦 1 {it.unit} = {it.conversion_factor} {it.base_unit || 'unit'} (Total: {((Number(it.quantity) || 1) * Number(it.conversion_factor)).toFixed(2)} {it.base_unit || 'unit'})
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                value={it.quantity}
                                onChange={(e) => handleUpdateInvoiceItem(idx, 'quantity', sanitizeNumericInput(e.target.value))}
                                placeholder="0"
                                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-slate-900 font-mono text-xs font-bold outline-none shadow-xs"
                              />
                            </td>
                            <td className="py-2 px-2">
                              {getItemPackagingOptions(it.item_id).length > 0 ? (
                                <select
                                  value={it.packaging_option_id || ''}
                                  onChange={(e) => {
                                    const chosenId = e.target.value;
                                    const opts = getItemPackagingOptions(it.item_id);
                                    const chosen = opts.find(o => o.id === chosenId);
                                    const q = Number(it.quantity) || 1;
                                    if (chosen) {
                                      const factor = Number(chosen.base_quantity_per_purchase_unit) || 1;
                                      const pPrice = Number(chosen.purchase_unit_price) || 0;
                                      handleUpdateInvoiceItem(idx, 'unit', chosen.purchase_unit);
                                      handleUpdateInvoiceItem(idx, 'conversion_factor', factor);
                                      handleUpdateInvoiceItem(idx, 'base_unit', chosen.base_unit || it.base_unit);
                                      handleUpdateInvoiceItem(idx, 'base_quantity', q * factor);
                                      handleUpdateInvoiceItem(idx, 'packaging_option_id', chosen.id);
                                      handleUpdateInvoiceItem(idx, 'unit_price', pPrice);
                                    } else {
                                      const cat = catalogItems.find(c => c.id === it.item_id);
                                      const bPrice = Number(cat?.price_usd) || 0;
                                      handleUpdateInvoiceItem(idx, 'unit', cat?.unit || 'Unit');
                                      handleUpdateInvoiceItem(idx, 'conversion_factor', 1);
                                      handleUpdateInvoiceItem(idx, 'base_unit', cat?.base_unit || cat?.unit || 'Unit');
                                      handleUpdateInvoiceItem(idx, 'base_quantity', q);
                                      handleUpdateInvoiceItem(idx, 'packaging_option_id', null);
                                      handleUpdateInvoiceItem(idx, 'unit_price', bPrice);
                                    }
                                  }}
                                  className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-slate-900 font-bold text-xs outline-none shadow-xs cursor-pointer"
                                >
                                  {getItemPackagingOptions(it.item_id).map(opt => (
                                    <option key={opt.id} value={opt.id}>
                                      {opt.purchase_unit} ({opt.base_quantity_per_purchase_unit} {opt.base_unit || 'unit'}) - ${Number(opt.purchase_unit_price).toFixed(2)}
                                    </option>
                                  ))}
                                  <option value="">Base ({catalogItems.find(c => c.id === it.item_id)?.unit || 'unit'})</option>
                                </select>
                              ) : (
                                <span className="text-slate-600 font-bold">{it.unit}</span>
                              )}
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={it.unit_price}
                                onChange={(e) => handleUpdateInvoiceItem(idx, 'unit_price', sanitizeNumericInput(e.target.value))}
                                placeholder="0.00"
                                className={`w-full rounded-lg px-2 py-1 text-slate-900 font-mono text-xs font-bold outline-none shadow-xs border ${
                                  it.entry_mode === 'total'
                                    ? 'bg-emerald-50/70 border-emerald-400 text-emerald-950'
                                    : 'bg-white border-slate-300'
                                }`}
                              />
                              {it.entry_mode === 'total' && (
                                <span className="block text-[9px] font-bold text-emerald-700 mt-0.5">
                                  ⇄ Auto from total
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2">
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  max={itemDiscMode === '%' ? 100 : undefined}
                                  step="any"
                                  value={it.discount_value ?? ''}
                                  onChange={(e) => handleUpdateInvoiceItem(idx, 'discount_value', sanitizeNumericInput(e.target.value))}
                                  placeholder="0"
                                  className="w-full min-w-[48px] bg-white border border-slate-300 rounded-lg px-1.5 py-1 text-slate-900 font-mono text-xs font-bold outline-none shadow-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleUpdateInvoiceItem(idx, 'discount_type', itemDiscMode === '%' ? 'amount' : '%')}
                                  title="Toggle item discount between percentage (%) and fixed amount"
                                  className="px-1.5 py-1 rounded-lg text-[10px] font-black border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer whitespace-nowrap"
                                >
                                  {itemDiscMode === '%' ? '%' : (invCurrency === 'USD' ? '$' : 'L.L.')}
                                </button>
                              </div>
                              {lineCalc.discountAmount > 0 && (
                                <span className="block text-[9px] font-bold text-rose-600 mt-0.5">
                                  -{invCurrency === 'LBP'
                                    ? `${Math.round(lineCalc.discountAmount).toLocaleString()} L.L.`
                                    : `$${lineCalc.discountAmount.toFixed(2)}`}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleUpdateInvoiceItem(idx, 'vat_enabled', !it.vat_enabled)}
                                title={it.vat_enabled ? `Remove ${lineVatRate}% VAT from this line` : `Add ${systemVatRate}% VAT to this line`}
                                className={`px-2 py-1 rounded-lg text-[11px] font-black border transition cursor-pointer ${
                                  it.vat_enabled
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                    : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'
                                }`}
                              >
                                {it.vat_enabled ? `✓ ${lineVatRate}%` : '0%'}
                              </button>
                            </td>
                            <td className="py-2 px-2">
                              <select
                                value={it.location_id}
                                onChange={(e) => handleUpdateInvoiceItem(idx, 'location_id', e.target.value)}
                                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-slate-900 text-[11px] font-bold outline-none shadow-xs cursor-pointer"
                              >
                                {locations.map(loc => (
                                  <option key={loc.id} value={loc.id}>{loc.name}</option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-bold text-slate-900">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={totalDisplayVal}
                                onChange={(e) => handleUpdateInvoiceItem(idx, 'line_total_input', sanitizeNumericInput(e.target.value))}
                                placeholder="0.00"
                                title="Enter product total (incl. VAT) to reverse-calculate unit price"
                                className={`w-full text-right rounded-lg px-2 py-1 font-mono text-xs font-black outline-none shadow-xs border ${
                                  it.entry_mode === 'total'
                                    ? 'bg-white border-emerald-500 ring-1 ring-emerald-500/30 text-[#1e5c4f]'
                                    : 'bg-white border-slate-300 text-slate-900'
                                }`}
                              />
                              {it.vat_enabled && lineVatAmt > 0 && (
                                <div className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                                  +{invCurrency === 'LBP'
                                    ? `${Math.round(lineVatAmt).toLocaleString()} L.L.`
                                    : `$${lineVatAmt.toFixed(2)}`} VAT
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveInvoiceItem(idx)}
                                className="text-slate-400 hover:text-rose-600 transition cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-slate-200 text-xs">
                          <td colSpan={7} className="py-1.5 px-2 text-right text-slate-600 font-semibold">
                            Subtotal (Excl. VAT)
                            {invoiceSummary.itemDiscountTotal > 0 && (
                              <span className="ml-1.5 text-[10px] font-bold text-rose-600">
                                (after -{invCurrency === 'LBP'
                                  ? `${Math.round(invoiceSummary.itemDiscountTotal).toLocaleString()} L.L.`
                                  : `$${invoiceSummary.itemDiscountTotal.toFixed(2)}`} item disc.)
                              </span>
                            )}
                            :
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-800 font-bold">
                            {invCurrency === 'LBP' ? `${Math.round(invoiceSubtotal).toLocaleString()} L.L.` : `$${invoiceSubtotal.toFixed(2)}`}
                          </td>
                          <td />
                        </tr>
                        <tr className="text-xs">
                          <td colSpan={7} className="py-1 px-2 text-right text-slate-600 font-semibold">Total VAT:</td>
                          <td className="py-1 px-2 text-right font-mono text-emerald-700 font-bold">
                            {invCurrency === 'LBP' ? `${Math.round(invoiceVatTotal).toLocaleString()} L.L.` : `$${invoiceVatTotal.toFixed(2)}`}
                          </td>
                          <td />
                        </tr>
                        <tr className="text-xs border-t border-slate-200/70">
                          <td colSpan={7} className="py-2 px-2">
                            <div className="flex items-center justify-end gap-2">
                              <span className="text-slate-600 font-semibold">Invoice Discount:</span>
                              <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden bg-white shadow-2xs">
                                <button
                                  type="button"
                                  onClick={() => setInvDiscountType('%')}
                                  className={`px-2 py-1 text-[10px] font-black transition cursor-pointer ${
                                    invDiscountType === '%'
                                      ? 'bg-[#1e5c4f] text-white'
                                      : 'bg-white text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  %
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInvDiscountType('amount')}
                                  className={`px-2 py-1 text-[10px] font-black transition cursor-pointer border-l border-slate-300 ${
                                    invDiscountType === 'amount'
                                      ? 'bg-[#1e5c4f] text-white'
                                      : 'bg-white text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  {invCurrency === 'USD' ? '$' : 'L.L.'}
                                </button>
                              </div>
                              <input
                                type="number"
                                min="0"
                                max={invDiscountType === '%' ? 100 : undefined}
                                step="any"
                                value={invDiscountValue}
                                onChange={(e) => setInvDiscountValue(sanitizeNumericInput(e.target.value))}
                                placeholder="0"
                                className="w-24 bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-lg px-2 py-1 text-right text-slate-900 font-mono text-xs font-bold outline-none shadow-2xs"
                              />
                            </div>
                          </td>
                          <td className={`py-2 px-2 text-right font-mono font-bold ${invoiceDiscountAmount > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                            {invoiceDiscountAmount > 0 ? '-' : ''}
                            {invCurrency === 'LBP'
                              ? `${Math.round(invoiceDiscountAmount).toLocaleString()} L.L.`
                              : `$${invoiceDiscountAmount.toFixed(2)}`}
                          </td>
                          <td />
                        </tr>
                        <tr className="border-t border-slate-300 font-bold text-xs">
                          <td colSpan={7} className="py-2.5 px-2 text-right text-slate-800">Invoice Total (Incl. VAT):</td>
                          <td className="py-2.5 px-2 text-right font-mono text-sm text-[#1e5c4f] font-black">
                            {invCurrency === 'LBP' ? `${Math.round(invoiceGrandTotal).toLocaleString()} L.L.` : `$${invoiceGrandTotal.toFixed(2)}`}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  </div>
                )}
              </div>

              {/* Physical Receiving & Payment Controls */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Physical Receipt Confirmation (Phase 4.3) */}
                <div className="p-3 bg-white rounded-xl border border-slate-300 flex items-start gap-3 shadow-xs">
                  <input
                    type="checkbox"
                    id="inv-confirm-received"
                    checked={invConfirmReceived}
                    onChange={(e) => setInvConfirmReceived(e.target.checked)}
                    className="w-4 h-4 mt-1 rounded bg-slate-100 border-slate-300 text-[#1e5c4f] focus:ring-0 cursor-pointer"
                  />
                  <div>
                    <label htmlFor="inv-confirm-received" className="text-xs font-black text-slate-900 cursor-pointer block">
                      Confirm Physical Stock Received
                    </label>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      When checked, goods receipt is posted and inventory stock balances increase immediately. If unchecked, registers financial invoice liability only.
                    </p>
                  </div>
                </div>

                {/* Pay Now Toggle (Phase 4.4) */}
                <div className="p-3 bg-white rounded-xl border border-slate-300 space-y-2 shadow-xs">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-900 cursor-pointer flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={invPayNow}
                        onChange={(e) => setInvPayNow(e.target.checked)}
                        className="w-4 h-4 rounded bg-slate-100 border-slate-300 text-[#1e5c4f] focus:ring-0 cursor-pointer"
                      />
                      <span>Pay Now (Immediate Settlement)</span>
                    </label>
                    <span className="text-[10px] text-slate-500 font-bold">
                      {invPayNow ? 'Paid at Drawer' : 'Save as Unpaid'}
                    </span>
                  </div>

                  {invPayNow && (
                    <div className="pt-2 border-t border-slate-200">
                      <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Payment Method</label>
                      <select
                        value={invPaymentMethod}
                        onChange={(e) => setInvPaymentMethod(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-bold outline-none shadow-xs cursor-pointer"
                      >
                        <option value="CASH_USD">Cash Drawer (USD)</option>
                        <option value="CASH_LBP">Cash Drawer (LBP)</option>
                        <option value="CREDIT_CARD">Credit Card / POS Machine</option>
                        <option value="BANK_TRANSFER">Bank Transfer</option>
                        <option value="CHEQUE">Company Cheque</option>
                      </select>
                      <p className="text-[10px] text-amber-800 bg-amber-50 p-2 rounded-lg border border-amber-200 mt-2 font-medium">
                        ⚠️ Cash payments deduct drawer cash via the authoritative cash reconciliation process.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Submit */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-xs rounded-xl transition flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {submitting ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>{submitting ? 'Recording Invoice...' : 'Post Supplier Invoice'}</span>
                </button>
              </div>
            </form>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 2: SUPPLIER PAYMENT (PHASE 5) */}
          {/* ================================================================ */}
          {activeTab === 'payment' && (
            <form onSubmit={handleSubmitSupplierPayment} className="space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <span className="text-xs font-black text-slate-900 uppercase tracking-wider block">
                  Select Supplier &amp; Check Outstanding Balance
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Supplier *</label>
                    <select
                      value={paySupplierId}
                      onChange={(e) => handleSupplierChangeForPayment(e.target.value)}
                      className="w-full bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-2 text-slate-900 text-xs font-bold outline-none shadow-xs cursor-pointer"
                      required
                    >
                      <option value="">-- Choose Supplier to Pay --</option>
                      {suppliers.map(s => (
                        <option key={s.id} value={s.id}>{s.name} {s.phone ? `(${s.phone})` : ''}</option>
                      ))}
                    </select>
                  </div>

                  {/* Real-time Ledger Summary */}
                  {loadingLedger ? (
                    <div className="flex items-center justify-center p-3 text-xs text-slate-500">
                      <RefreshCw size={14} className="animate-spin mr-2" /> Loading ledger...
                    </div>
                  ) : supplierLedger ? (
                    <div className="p-3 bg-white border border-slate-300 rounded-xl flex items-center justify-between shadow-xs">
                      <div>
                        <span className="text-[10px] text-slate-500 uppercase font-bold block">Payable Balance</span>
                        <span className="text-base font-black text-rose-700 font-mono">
                          ${Number(supplierLedger.outstanding_balance_usd).toFixed(2)}
                        </span>
                      </div>
                      <div className="text-right text-[11px] text-slate-600 font-mono">
                        <div>Invoiced: ${Number(supplierLedger.total_invoiced_usd).toFixed(2)}</div>
                        <div className="text-emerald-700 font-bold">Paid: ${Number(supplierLedger.total_paid_usd).toFixed(2)}</div>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Outstanding Invoices Table */}
              {paySupplierId && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-900 uppercase tracking-wider">
                      Outstanding Invoices ({unpaidInvoices.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleAutoAllocatePayment}
                      className="text-xs font-bold text-[#1e5c4f] hover:underline cursor-pointer"
                    >
                      Auto-allocate payment to invoices
                    </button>
                  </div>

                  {unpaidInvoices.length === 0 ? (
                    <div className="py-6 text-center text-slate-500 text-xs border border-dashed border-slate-300 rounded-xl">
                      No unpaid invoices found for this supplier.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[650px]">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-600 font-bold">
                            <th className="py-2 px-2">Invoice #</th>
                            <th className="py-2 px-2">Date</th>
                            <th className="py-2 px-2 text-right">Invoice Total</th>
                            <th className="py-2 px-2 text-right">Already Paid</th>
                            <th className="py-2 px-2 text-right">Outstanding</th>
                            <th className="py-2 px-2 w-32 text-right">Allocate ($)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {unpaidInvoices.map((inv) => {
                            const tot = Number(inv.total_amount_usd) || 0;
                            const pd = Number(inv.paid_amount_usd) || 0;
                            const rem = Math.max(0, tot - pd);

                            return (
                              <tr key={inv.id} className="border-b border-slate-200 hover:bg-slate-50">
                                <td className="py-2 px-2 font-bold text-slate-900">{inv.invoice_number}</td>
                                <td className="py-2 px-2 text-slate-600">{inv.invoice_date}</td>
                                <td className="py-2 px-2 text-right font-mono text-slate-900">${tot.toFixed(2)}</td>
                                <td className="py-2 px-2 text-right font-mono text-emerald-700">${pd.toFixed(2)}</td>
                                <td className="py-2 px-2 text-right font-mono text-rose-700 font-bold">${rem.toFixed(2)}</td>
                                <td className="py-2 px-2 text-right">
                                  <input
                                    type="number"
                                    min="0"
                                    max={rem}
                                    step="0.01"
                                    value={payAllocations[inv.id] ?? ''}
                                    placeholder="0.00"
                                    onChange={(e) => {
                                      const val = sanitizeNumericInput(e.target.value);
                                      setPayAllocations(prev => ({ ...prev, [inv.id]: val }));
                                    }}
                                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-slate-900 font-mono text-xs font-bold outline-none shadow-xs text-right"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Payment Method & Cash Drawer Settlement */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <span className="text-xs font-black text-slate-900 uppercase tracking-wider block">
                  Payment Settlement &amp; Drawer Payout
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Payment Method</label>
                    <select
                      value={payPaymentMethod}
                      onChange={(e) => setPayPaymentMethod(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 font-bold outline-none shadow-xs cursor-pointer"
                    >
                      <option value="CASH_USD">Cash Drawer (USD)</option>
                      <option value="CASH_LBP">Cash Drawer (LBP)</option>
                      <option value="CREDIT_CARD">Credit Card / POS</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="CHEQUE">Cheque</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Paid USD ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={payAmountUsd}
                      onChange={(e) => setPayAmountUsd(sanitizeNumericInput(e.target.value))}
                      placeholder="0.00"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono text-xs font-bold outline-none shadow-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Paid LBP (L.L.)</label>
                    <input
                      type="number"
                      min="0"
                      value={payAmountLbp}
                      onChange={(e) => setPayAmountLbp(sanitizeNumericInput(e.target.value))}
                      placeholder="0"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono text-xs font-bold outline-none shadow-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Notes / Reason</label>
                    <input
                      type="text"
                      value={payNotes}
                      onChange={(e) => setPayNotes(e.target.value)}
                      placeholder="e.g. Settle meat invoice"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 text-xs font-bold outline-none shadow-xs"
                    />
                  </div>
                </div>

                <div className="p-3 bg-white rounded-xl border border-slate-300 text-[11px] text-slate-600 leading-snug shadow-xs">
                  🛡️ <strong>Zero Inventory Duplication Guarantee:</strong> Recording a Supplier Payment only creates accounting settlements and drawer cash deductions. It <strong>never</strong> alters inventory quantities or creates duplicate receiving movements.
                </div>
              </div>

              {/* Submit */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-xs rounded-xl transition flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {submitting ? <RefreshCw size={14} className="animate-spin" /> : <CreditCard size={14} />}
                  <span>{submitting ? 'Settling Payment...' : 'Record Supplier Payment'}</span>
                </button>
              </div>

              {/* TODAY'S SUPPLIER PAYMENTS LIST */}
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-slate-800 uppercase tracking-wider">
                      Today&apos;s Supplier Payments
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                      {todaysSupplierPayments.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadTodaysSupplierPayments()}
                    disabled={loadingSupplierPayments}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                    title="Refresh Supplier Payments"
                  >
                    <RefreshCw size={13} className={loadingSupplierPayments ? 'animate-spin' : ''} />
                  </button>
                </div>

                {loadingSupplierPayments && todaysSupplierPayments.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                    Loading today&apos;s supplier payments...
                  </div>
                ) : todaysSupplierPayments.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-300">
                    No supplier payments recorded today yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {todaysSupplierPayments.map((p: any) => {
                      const amtUsd = Number(p.amount_usd) || 0;
                      const amtLbp = Number(p.amount_lbp) || 0;
                      const isEditing = editingSupplierPaymentId === p.id;
                      return (
                        <div
                          key={p.id}
                          className="p-3 bg-white border border-slate-200 rounded-xl space-y-2.5 shadow-2xs"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-black text-xs text-slate-900">
                                  {p.supplier?.name || 'Supplier'}
                                </span>
                                <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200 uppercase">
                                  {p.payment_method || 'CASH'}
                                </span>
                                {p.created_at && (
                                  <span className="text-[10px] font-bold text-slate-400">
                                    • {new Date(p.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                )}
                                {p.created_by && (
                                  <span className="text-[10px] bg-slate-50 text-slate-600 px-1.5 py-0.5 rounded border border-slate-200">
                                    By: {p.created_by}
                                  </span>
                                )}
                              </div>
                              {p.notes && !isEditing && (
                                <p className="text-[11px] text-slate-500 truncate">{p.notes}</p>
                              )}
                            </div>

                            <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
                              <div className="text-right">
                                {amtUsd > 0 && (
                                  <span className="text-sm font-black font-mono text-emerald-800 block">
                                    ${amtUsd.toFixed(2)}
                                  </span>
                                )}
                                {amtLbp > 0 && (
                                  <span className="text-xs font-black font-mono text-teal-700 block">
                                    {Math.round(amtLbp).toLocaleString()} L.L.
                                  </span>
                                )}
                              </div>

                              {isShiftActive && !isEditing && (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditSupplierPayment(p)}
                                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold border border-slate-300 transition cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSupplierPayment(p)}
                                    disabled={deletingSupplierPaymentId === p.id}
                                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold border border-rose-200 transition cursor-pointer flex items-center gap-1 disabled:opacity-50"
                                  >
                                    <Trash2 size={12} />
                                    <span>{deletingSupplierPaymentId === p.id ? '...' : 'Delete'}</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          {isEditing && (
                            <div className="pt-2.5 border-t border-slate-200 space-y-2.5">
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Method</label>
                                  <select
                                    value={editPayMethod}
                                    onChange={(e) => setEditPayMethod(e.target.value)}
                                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900"
                                  >
                                    <option value="CASH_USD">Cash Drawer (USD)</option>
                                    <option value="CASH_LBP">Cash Drawer (LBP)</option>
                                    <option value="BANK_TRANSFER">Bank Transfer</option>
                                    <option value="CHEQUE">Cheque</option>
                                    <option value="CREDIT_CARD">Card</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Paid USD ($)</label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={editPayUsd}
                                    onChange={(e) => setEditPayUsd(sanitizeNumericInput(e.target.value))}
                                    placeholder="0.00"
                                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Paid LBP (L.L.)</label>
                                  <input
                                    type="number"
                                    min="0"
                                    value={editPayLbp}
                                    onChange={(e) => setEditPayLbp(sanitizeNumericInput(e.target.value))}
                                    placeholder="0"
                                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Notes</label>
                                  <input
                                    type="text"
                                    value={editPayNotes}
                                    onChange={(e) => setEditPayNotes(e.target.value)}
                                    placeholder="Optional notes"
                                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900"
                                  />
                                </div>
                              </div>
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingSupplierPaymentId(null)}
                                  disabled={savingSupplierPaymentEdit}
                                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-300 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={handleSaveEditSupplierPayment}
                                  disabled={savingSupplierPaymentEdit}
                                  className="px-3.5 py-1.5 rounded-lg bg-[#1e5c4f] hover:bg-[#16473D] text-white text-xs font-black cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                                >
                                  {savingSupplierPaymentEdit ? <RefreshCw size={12} className="animate-spin" /> : <Check size={12} />}
                                  <span>Save Changes</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </form>
          )}

          {/* ================================================================ */}
          {/* TAB 3: DIRECT PURCHASE (PHASE 6) */}
          {/* ================================================================ */}
          {activeTab === 'direct' && (
            <form onSubmit={handleSubmitDirectPurchase} className="space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <span className="text-xs font-black text-slate-900 uppercase tracking-wider block">
                  Direct Spot Purchase (Immediate Stock &amp; Cash Deduction)
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Vendor / Store Name *</label>
                    <input
                      type="text"
                      list="pos-direct-supplier-list"
                      value={dirSupplierName}
                      onChange={(e) => setDirSupplierName(e.target.value)}
                      placeholder="Select supplier or enter store name..."
                      required
                      className="w-full bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-2 text-slate-900 text-xs font-bold outline-none shadow-xs"
                    />
                    <datalist id="pos-direct-supplier-list">
                      {suppliers.map(s => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Destination Storage Location</label>
                    <select
                      value={dirLocationId}
                      onChange={(e) => setDirLocationId(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 text-xs font-bold outline-none shadow-xs cursor-pointer"
                    >
                      {locations.map(loc => (
                        <option key={loc.id} value={loc.id}>{loc.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Cash Outflow Currency</label>
                    <select
                      value={dirPaymentMethod}
                      onChange={(e) => setDirPaymentMethod(e.target.value as any)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 text-xs font-bold outline-none shadow-xs cursor-pointer"
                    >
                      <option value="CASH_USD">Drawer Cash (USD)</option>
                      <option value="CASH_LBP">Drawer Cash (LBP)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-900 uppercase tracking-wider">
                    Purchased Catalog Items
                  </span>

                  {/* Search and item selection controls */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Direct Search Input */}
                    <div className="relative">
                      <input
                        type="text"
                        value={dirItemSearch}
                        onChange={(e) => setDirItemSearch(e.target.value)}
                        placeholder="🔍 Search items..."
                        className="bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 font-medium outline-none shadow-xs w-36 sm:w-48"
                      />
                      {dirItemSearch && (
                        <button
                          type="button"
                          onClick={() => setDirItemSearch('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    <select
                      id="pos-direct-add-item"
                      defaultValue=""
                      className="bg-white border border-slate-300 focus:border-[#1e5c4f] rounded-xl px-3 py-1.5 text-xs text-slate-900 font-bold outline-none shadow-xs max-w-xs cursor-pointer"
                    >
                      <option value="">+ Add item to receive</option>
                      {directPurchaseItemsList.supplierItems.length > 0 && (
                        <optgroup label="⭐ Items from this Vendor">
                          {directPurchaseItemsList.supplierItems.map(it => (
                            <option key={it.id} value={it.id}>
                              ⭐ {it.name} ({it.displayUnit}) - ${it.displayPrice.toFixed(2)}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label={directPurchaseItemsList.supplierItems.length > 0 ? "Other Catalog Items" : "Catalog Items"}>
                        {directPurchaseItemsList.otherItems.map(it => (
                          <option key={it.id} value={it.id}>
                            {it.name} ({it.unit || 'Unit'}) {it.price_usd ? `- $${Number(it.price_usd).toFixed(2)}` : ''}
                          </option>
                        ))}
                      </optgroup>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        const sel = document.getElementById('pos-direct-add-item') as HTMLSelectElement;
                        if (sel && sel.value) {
                          handleAddDirectItem(sel.value);
                          sel.value = '';
                        }
                      }}
                      className="px-3 py-1.5 bg-[#1e5c4f] hover:bg-[#16473D] text-white font-bold rounded-xl text-xs transition cursor-pointer shadow-xs"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Direct quick-add matches bar when searching */}
                {dirItemSearch.trim() && (
                  <div className="flex items-center gap-1.5 flex-wrap p-2.5 bg-slate-100 rounded-xl border border-slate-300 text-xs">
                    <span className="text-[10px] uppercase font-black text-slate-700 mr-1 flex items-center gap-1">
                      <span>⚡</span> Direct Matches:
                    </span>
                    {directPurchaseItemsList.supplierItems.slice(0, 6).map(it => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => {
                          handleAddDirectItem(it.id);
                          setDirItemSearch('');
                        }}
                        className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition shadow-2xs"
                      >
                        ⭐ {it.name} (${it.displayPrice.toFixed(2)}) +
                      </button>
                    ))}
                    {directPurchaseItemsList.otherItems.slice(0, 6).map(it => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => {
                          handleAddDirectItem(it.id);
                          setDirItemSearch('');
                        }}
                        className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer transition shadow-2xs"
                      >
                        {it.name} +
                      </button>
                    ))}
                    {directPurchaseItemsList.supplierItems.length === 0 && directPurchaseItemsList.otherItems.length === 0 && (
                      <span className="text-slate-500 text-[11px] italic">No items match "{dirItemSearch}"</span>
                    )}
                  </div>
                )}

                {dirItems.length === 0 ? (
                  <div className="py-6 text-center text-slate-500 text-xs border border-dashed border-slate-300 rounded-xl">
                    No items selected. Add items above to receive into stock.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse min-w-[650px]">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-600 font-bold">
                          <th className="py-2 px-2">Item</th>
                          <th className="py-2 px-2 w-28">Quantity</th>
                          <th className="py-2 px-2 w-24">Unit</th>
                          <th className="py-2 px-2 w-32">Unit Price ($)</th>
                          <th className="py-2 px-2 w-28 text-right">Total ($)</th>
                          <th className="py-2 px-2 w-10"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {dirItems.map((it, idx) => (
                          <tr key={idx} className="border-b border-slate-200 hover:bg-slate-50">
                            <td className="py-2 px-2 font-bold text-slate-900">{it.item_name}</td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                value={it.quantity}
                                onChange={(e) => handleUpdateDirectItem(idx, 'quantity', sanitizeNumericInput(e.target.value))}
                                placeholder="0"
                                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-slate-900 font-mono text-xs font-bold outline-none shadow-xs"
                              />
                            </td>
                            <td className="py-2 px-2 text-slate-600 font-bold">{it.unit}</td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={it.unit_price}
                                onChange={(e) => handleUpdateDirectItem(idx, 'unit_price', sanitizeNumericInput(e.target.value))}
                                placeholder="0.00"
                                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-slate-900 font-mono text-xs font-bold outline-none shadow-xs"
                              />
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-bold text-slate-900">
                              ${Number(it.total).toFixed(2)}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveDirectItem(idx)}
                                className="text-slate-400 hover:text-rose-600 transition cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-slate-300 font-bold text-xs">
                          <td colSpan={4} className="py-2.5 px-2 text-right text-slate-700">Total Purchase:</td>
                          <td className="py-2.5 px-2 text-right font-mono text-sm text-[#1e5c4f] font-black">
                            ${directSubtotal.toFixed(2)}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

              {/* Submit */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-xs rounded-xl transition flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {submitting ? <RefreshCw size={14} className="animate-spin" /> : <ShoppingCart size={14} />}
                  <span>{submitting ? 'Receiving Goods...' : 'Record Direct Purchase'}</span>
                </button>
              </div>
            </form>
          )}

          {/* ================================================================ */}
          {/* TAB 4: GENERAL EXPENSE (PHASE 7 & CASH AUDIT) */}
          {/* ================================================================ */}
          {activeTab === 'expense' && (
            <div className="space-y-4">
              <form onSubmit={handleSubmitGeneralExpense} className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <span className="text-xs font-black text-slate-900 uppercase tracking-wider block">
                  Record Operational Expense / Cash Outflow
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Category</label>
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 font-bold outline-none shadow-xs cursor-pointer"
                    >
                      <option value="Operating Expense">Operating Expense</option>
                      <option value="Delivery Expense">Delivery Expense</option>
                      <option value="Cleaning & Supplies">Cleaning &amp; Supplies</option>
                      <option value="Maintenance & Gas">Maintenance &amp; Gas</option>
                      <option value="Staff Advance / Loan">Staff Advance / Loan</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Payee / Description *</label>
                    <input
                      type="text"
                      value={expPayee}
                      onChange={(e) => setExpPayee(e.target.value)}
                      placeholder="e.g. Delivery rider, Taxi, Gas cylinder"
                      required
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 font-bold outline-none shadow-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Amount USD ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={expAmountUsd}
                      onChange={(e) => setExpAmountUsd(sanitizeNumericInput(e.target.value))}
                      placeholder="0.00"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono text-xs font-bold outline-none shadow-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Amount LBP (L.L.)</label>
                    <input
                      type="number"
                      min="0"
                      value={expAmountLbp}
                      onChange={(e) => setExpAmountLbp(sanitizeNumericInput(e.target.value))}
                      placeholder="0"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-mono text-xs font-bold outline-none shadow-xs"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span className="text-[11px] text-slate-500 font-medium">
                    Deducted from drawer for shift: <strong className="text-slate-800">{shift}</strong>
                  </span>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2 bg-[#1e5c4f] hover:bg-[#16473D] text-white font-black text-xs rounded-xl transition flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />}
                    <span>{submitting ? 'Recording...' : 'Add Cash Record'}</span>
                  </button>
                </div>
              </form>

              {renderPaymentsList()}
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="px-6 py-3 border-t border-slate-200 bg-white flex items-center justify-between flex-shrink-0">
          <span className="text-xs text-slate-500 font-medium">
            💡 Authoritative daily cash reconciliation active: Cash movements sync automatically into shift drawer sessions.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 font-bold text-xs rounded-xl border border-slate-300 transition cursor-pointer shadow-xs"
          >
            Close
          </button>
        </div>

      </div>

      {/* FULL SUPPLIER INVOICES MODAL */}
      <SupplierInvoicesModal
        isOpen={isFullInvoicesModalOpen}
        onClose={() => setIsFullInvoicesModalOpen(false)}
        branchName={branchName}
        branchId={branchId}
        restaurantId={restaurantId}
        cashierName={cashierName}
      />
    </div>
  );
};
