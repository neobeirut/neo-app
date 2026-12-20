import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  RefreshCw,
  DollarSign,
  CreditCard,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Receipt,
  Users,
  Utensils,
  History,
  Printer,
} from 'lucide-react';
import {
  loadAccountLedgers,
  recordAccountSettlement,
  type AccountLedgerSummary,
  type AccountType,
  type AllocationMode,
  type SettlementPaymentMethod,
} from '../services/accountSettlementService';

export interface AccountDuesModalProps {
  isOpen: boolean;
  onClose: () => void;
  restaurantId?: string | null;
  branchId?: string | null;
  branchName: string;
  conceptId?: string | null;
  shiftId?: string | null;
  shiftLabel?: string | null;
  shiftDate?: string;
  exchangeRate?: number;
  cashierName: string;
  cashierId?: string | null;
  isShiftOpen: boolean;
  onSettlementRecorded?: () => void;
}

const fmtUsd = (v: number) =>
  `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtLbp = (v: number) => `${Math.round(Number(v || 0)).toLocaleString('en-US')} L.L.`;

const PAYMENT_METHODS: Array<{
  value: SettlementPaymentMethod;
  label: string;
  sub: string;
  icon: string;
  isCash: boolean;
}> = [
  { value: 'Cash USD', label: 'Cash USD', sub: 'Drawer Cash-In', icon: '💵', isCash: true },
  { value: 'Cash LBP', label: 'Cash LBP', sub: 'Drawer Cash-In', icon: '🇱🇧', isCash: true },
  { value: 'Credit Card', label: 'Card', sub: 'Terminal', icon: '💳', isCash: false },
  { value: 'Whish', label: 'Whish', sub: 'Transfer', icon: '🟣', isCash: false },
  { value: 'Bank Transfer', label: 'Bank', sub: 'Wire / Transfer', icon: '🏦', isCash: false },
];

export const AccountDuesModal: React.FC<AccountDuesModalProps> = ({
  isOpen,
  onClose,
  restaurantId,
  branchId,
  branchName,
  conceptId,
  shiftId,
  shiftLabel,
  shiftDate,
  exchangeRate = 90000,
  cashierName,
  cashierId,
  isShiftOpen,
  onSettlementRecorded,
}) => {
  const [loading, setLoading] = useState(false);
  const [accounts, setAccounts] = useState<AccountLedgerSummary[]>([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [accountTypeTab, setAccountTypeTab] = useState<AccountType>('client');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSettled, setShowSettled] = useState(false);
  const [selectedAccountKey, setSelectedAccountKey] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'collect' | 'orders' | 'history'>('collect');

  // Collection form state
  const [allocationMode, setAllocationMode] = useState<AllocationMode>('fifo');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<SettlementPaymentMethod>('Cash USD');
  const [amountInput, setAmountInput] = useState<string>('');
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [successBanner, setSuccessBanner] = useState<{
    customerName: string;
    amountUsd: number;
    paymentMethod: string;
    remainingUsd: number;
    cashInRecorded: boolean;
    allocatedCount: number;
    timestamp: string;
  } | null>(null);

  const rate = Number(exchangeRate) || 90000;

  const fetchLedgers = async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await loadAccountLedgers({
      restaurantId,
      branchId: 'ALL', // Show all branch dues for the restaurant so a client can settle at any branch
      conceptId: 'ALL',
    });
    setAccounts(res.accounts);
    setTableMissing(res.tableMissing);
    if (res.error) setErrorMsg(res.error);
    setLoading(false);
  };

  useEffect(() => {
    if (isOpen) {
      setSuccessBanner(null);
      void fetchLedgers();
    }
  }, [isOpen, restaurantId]);

  // Tab summaries
  const tabTotals = useMemo(() => {
    let clientDue = 0;
    let clientCount = 0;
    let staffDue = 0;
    let staffCount = 0;
    accounts.forEach((a) => {
      if (a.accountType === 'client') {
        if (a.outstandingUsd > 0.009) {
          clientDue += a.outstandingUsd;
          clientCount += 1;
        }
      } else {
        if (a.outstandingUsd > 0.009) {
          staffDue += a.outstandingUsd;
          staffCount += 1;
        }
      }
    });
    return {
      clientDue: Math.round(clientDue * 100) / 100,
      clientCount,
      staffDue: Math.round(staffDue * 100) / 100,
      staffCount,
    };
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((a) => {
      if (a.accountType !== accountTypeTab) return false;
      if (!showSettled && a.outstandingUsd <= 0.009) return false;
      if (q) {
        const nameHit = a.customerName.toLowerCase().includes(q);
        const phoneHit = (a.customerPhone || '').toLowerCase().includes(q);
        if (!nameHit && !phoneHit) return false;
      }
      return true;
    });
  }, [accounts, accountTypeTab, showSettled, searchQuery]);

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.accountKey === selectedAccountKey) || null,
    [accounts, selectedAccountKey]
  );

  // Auto-select first matching account when switching tabs or loading
  useEffect(() => {
    if (!selectedAccount || selectedAccount.accountType !== accountTypeTab) {
      const first = filteredAccounts[0];
      setSelectedAccountKey(first ? first.accountKey : null);
    }
  }, [accountTypeTab, filteredAccounts, selectedAccount]);

  const openOrders = useMemo(
    () => (selectedAccount ? selectedAccount.orders.filter((o) => o.remainingUsd > 0.009) : []),
    [selectedAccount]
  );

  // Reset collection form when switching selected account
  useEffect(() => {
    if (!selectedAccount) return;
    setAllocationMode('fifo');
    setSelectedOrderIds([]);
    setReferenceNo('');
    setNotes('');
    setErrorMsg(null);
    if (selectedAccount.outstandingUsd > 0.009) {
      setAmountInput(
        paymentMethod === 'Cash LBP'
          ? String(Math.round(selectedAccount.outstandingUsd * rate))
          : selectedAccount.outstandingUsd.toFixed(2)
      );
    } else {
      setAmountInput('');
    }
  }, [selectedAccountKey]);

  const selectedOrdersTotalUsd = useMemo(() => {
    if (allocationMode !== 'specific') return selectedAccount?.outstandingUsd || 0;
    const setIds = new Set(selectedOrderIds);
    return Math.round(
      openOrders.filter((o) => setIds.has(o.id)).reduce((s, o) => s + o.remainingUsd, 0) * 100
    ) / 100;
  }, [allocationMode, selectedOrderIds, openOrders, selectedAccount]);

  // Update amount input when payment method changes between USD and LBP
  const handleMethodChange = (nextMethod: SettlementPaymentMethod) => {
    const wasLbp = paymentMethod === 'Cash LBP';
    const nextLbp = nextMethod === 'Cash LBP';
    setPaymentMethod(nextMethod);
    const cur = parseFloat(amountInput) || 0;
    if (cur > 0) {
      if (!wasLbp && nextLbp) {
        setAmountInput(String(Math.round(cur * rate)));
      } else if (wasLbp && !nextLbp) {
        setAmountInput((cur / rate).toFixed(2));
      }
    }
  };

  const toggleOrderSelection = (orderId: string) => {
    setSelectedOrderIds((prev) => {
      const next = prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId];
      const nextSumUsd =
        Math.round(
          openOrders.filter((o) => next.includes(o.id)).reduce((s, o) => s + o.remainingUsd, 0) * 100
        ) / 100;
      if (nextSumUsd > 0) {
        setAmountInput(
          paymentMethod === 'Cash LBP' ? String(Math.round(nextSumUsd * rate)) : nextSumUsd.toFixed(2)
        );
      } else {
        setAmountInput('');
      }
      return next;
    });
  };

  const enteredNumeric = parseFloat(amountInput) || 0;
  const effectiveUsdAmount =
    paymentMethod === 'Cash LBP'
      ? Math.round((enteredNumeric / rate) * 100) / 100
      : Math.round(enteredNumeric * 100) / 100;

  const isCashMethod = paymentMethod === 'Cash USD' || paymentMethod === 'Cash LBP';
  const maxAllowedUsd = selectedOrdersTotalUsd;
  const canSubmit =
    !submitting &&
    !tableMissing &&
    Boolean(selectedAccount) &&
    effectiveUsdAmount > 0.009 &&
    effectiveUsdAmount <= Math.round((maxAllowedUsd + 0.02) * 100) / 100 &&
    (allocationMode === 'fifo' || selectedOrderIds.length > 0) &&
    (!isCashMethod || isShiftOpen);

  const handleCollect = async () => {
    if (!selectedAccount || !canSubmit) return;
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessBanner(null);

    const res = await recordAccountSettlement({
      restaurantId,
      conceptId,
      branchId,
      branchName,
      shiftId,
      shiftLabel,
      settlementDate: shiftDate,
      accountType: selectedAccount.accountType,
      accountKey: selectedAccount.accountKey,
      customerId: selectedAccount.customerId,
      customerName: selectedAccount.customerName,
      customerPhone: selectedAccount.customerPhone,
      paymentMethod,
      amountUsd: Math.min(effectiveUsdAmount, maxAllowedUsd),
      tenderedAmount: paymentMethod === 'Cash LBP' ? Math.round(enteredNumeric) : Math.min(effectiveUsdAmount, maxAllowedUsd),
      exchangeRate: rate,
      referenceNo,
      notes,
      allocationMode,
      selectedOrderIds,
      openOrders,
      collectedBy: cashierName,
      collectedById: cashierId,
    });

    setSubmitting(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Failed to record due payment');
      return;
    }

    const newRemaining = Math.max(0, Math.round((selectedAccount.outstandingUsd - Math.min(effectiveUsdAmount, maxAllowedUsd)) * 100) / 100);
    setSuccessBanner({
      customerName: selectedAccount.customerName,
      amountUsd: Math.min(effectiveUsdAmount, maxAllowedUsd),
      paymentMethod,
      remainingUsd: newRemaining,
      cashInRecorded: Boolean(res.cashInRecorded),
      allocatedCount: res.allocatedCount || 0,
      timestamp: new Date().toLocaleString(),
    });
    setReferenceNo('');
    setNotes('');
    setSelectedOrderIds([]);
    await fetchLedgers();
    onSettlementRecorded?.();
  };

  const handlePrintReceipt = () => {
    if (!successBanner) return;
    const win = window.open('', '_blank', 'width=360,height=520');
    if (!win) return;
    win.document.write(`
      <html>
        <head>
          <title>Account Payment Receipt</title>
          <style>
            body { font-family: monospace; width: 280px; margin: 0 auto; padding: 12px; color: #000; font-size: 12px; }
            .center { text-align: center; }
            .bold { font-weight: bold; }
            .hr { border-top: 1px dashed #000; margin: 10px 0; }
            .row { display: flex; justify-content: space-between; margin: 4px 0; }
          </style>
        </head>
        <body>
          <div class="center bold" style="font-size:15px;">ACCOUNT PAYMENT RECEIPT</div>
          <div class="center">${branchName}</div>
          <div class="center">${successBanner.timestamp}</div>
          <div class="hr"></div>
          <div class="row"><span>Account:</span><span class="bold">${successBanner.customerName}</span></div>
          <div class="row"><span>Method:</span><span>${successBanner.paymentMethod}</span></div>
          <div class="row"><span>Orders Applied:</span><span>${successBanner.allocatedCount}</span></div>
          <div class="row"><span>Cashier:</span><span>${cashierName}</span></div>
          <div class="hr"></div>
          <div class="row bold" style="font-size:14px;"><span>AMOUNT PAID:</span><span>${fmtUsd(successBanner.amountUsd)}</span></div>
          <div class="row"><span>REMAINING DUE:</span><span class="bold">${fmtUsd(successBanner.remainingUsd)}</span></div>
          <div class="hr"></div>
          <div class="center">Thank you!</div>
          <script>window.onload = function(){ window.print(); setTimeout(function(){ window.close(); }, 300); }</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 select-none">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* HEADER */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
              <DollarSign size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black tracking-tight truncate">
                On Account Dues & Settlements
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Collect full or partial payments against client credit or staff meal balances • {branchName}
                {shiftLabel ? ` • ${shiftLabel} Shift` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchLedgers()}
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white transition cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* MIGRATION WARNING IF NEEDED */}
        {tableMissing && (
          <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle size={16} className="shrink-0 text-amber-600" />
            <span>
              Settlement tables are not installed yet. Run{' '}
              <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">
                database/migrations/20261219_account_settlements.sql
              </code>{' '}
              in Supabase to enable recording payments.
            </span>
          </div>
        )}

        {/* MAIN SPLIT BODY */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
          {/* LEFT: ACCOUNTS LIST */}
          <div className="md:col-span-5 border-r border-slate-200 flex flex-col min-h-0 bg-slate-50">
            {/* Account Type Tabs */}
            <div className="p-3 bg-white border-b border-slate-200 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAccountTypeTab('client')}
                  className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                    accountTypeTab === 'client'
                      ? 'bg-amber-50 border-amber-500 text-amber-950 ring-2 ring-amber-500/20'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black flex items-center gap-1.5">
                      <Users size={14} /> Client Accounts
                    </span>
                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      {tabTotals.clientCount}
                    </span>
                  </div>
                  <div className="text-sm font-black mt-0.5 text-amber-700">{fmtUsd(tabTotals.clientDue)}</div>
                </button>

                <button
                  type="button"
                  onClick={() => setAccountTypeTab('staff_meal')}
                  className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                    accountTypeTab === 'staff_meal'
                      ? 'bg-indigo-50 border-indigo-500 text-indigo-950 ring-2 ring-indigo-500/20'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black flex items-center gap-1.5">
                      <Utensils size={14} /> Staff Meals
                    </span>
                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                      {tabTotals.staffCount}
                    </span>
                  </div>
                  <div className="text-sm font-black mt-0.5 text-indigo-700">{fmtUsd(tabTotals.staffDue)}</div>
                </button>
              </div>

              {/* Search & Settled Toggle */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search client name or phone..."
                    className="w-full pl-8 pr-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showSettled}
                    onChange={(e) => setShowSettled(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Settled
                </label>
              </div>
            </div>

            {/* Accounts Scroll List */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {loading && accounts.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 font-semibold">
                  Loading On Account balances...
                </div>
              ) : filteredAccounts.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400 font-semibold">
                  No {showSettled ? '' : 'open '}
                  {accountTypeTab === 'client' ? 'client accounts' : 'staff meal accounts'} found.
                </div>
              ) : (
                filteredAccounts.map((acc) => {
                  const isSelected = acc.accountKey === selectedAccountKey;
                  const isPaidOff = acc.outstandingUsd <= 0.009;
                  return (
                    <button
                      key={acc.accountKey}
                      type="button"
                      onClick={() => {
                        setSelectedAccountKey(acc.accountKey);
                        setSuccessBanner(null);
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                        isSelected
                          ? 'bg-white border-amber-500 ring-2 ring-amber-500/20 shadow-sm'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-black text-sm text-slate-900 truncate">{acc.customerName}</div>
                          {acc.customerPhone && (
                            <div className="text-[11px] text-slate-500 font-mono">{acc.customerPhone}</div>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <div
                            className={`text-sm font-black ${
                              isPaidOff ? 'text-emerald-600' : 'text-amber-700'
                            }`}
                          >
                            {isPaidOff ? 'SETTLED' : fmtUsd(acc.outstandingUsd)}
                          </div>
                          <div className="text-[10px] text-slate-500 font-semibold">
                            {acc.openOrderCount} open / {acc.totalOrderCount} total
                          </div>
                        </div>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400 font-semibold">
                        <span>Billed: {fmtUsd(acc.totalBilledUsd)} • Paid: {fmtUsd(acc.totalPaidUsd)}</span>
                        {acc.oldestUnpaidDate && !isPaidOff && (
                          <span className="text-amber-600 flex items-center gap-0.5">
                            <Clock size={10} /> Since {acc.oldestUnpaidDate}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT: SELECTED ACCOUNT & SETTLEMENT FORM */}
          <div className="md:col-span-7 flex flex-col min-h-0 bg-white">
            {!selectedAccount ? (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-8 text-center">
                <DollarSign size={40} className="mb-2 opacity-30" />
                <div className="text-sm font-bold text-slate-600">Select an account on the left</div>
                <div className="text-xs mt-1">View open orders and collect full or partial payments.</div>
              </div>
            ) : (
              <>
                {/* Account Header */}
                <div className="p-4 border-b border-slate-200 bg-slate-50/70">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-black text-slate-900">{selectedAccount.customerName}</h3>
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                            selectedAccount.accountType === 'staff_meal'
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {selectedAccount.accountType === 'staff_meal' ? 'Staff Meal' : 'Client Account'}
                        </span>
                      </div>
                      {selectedAccount.customerPhone && (
                        <div className="text-xs text-slate-500 font-mono mt-0.5">{selectedAccount.customerPhone}</div>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-right">
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-400">Total Billed</div>
                        <div className="text-xs font-black text-slate-700">{fmtUsd(selectedAccount.totalBilledUsd)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-400">Paid</div>
                        <div className="text-xs font-black text-emerald-700">{fmtUsd(selectedAccount.totalPaidUsd)}</div>
                      </div>
                      <div className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200">
                        <div className="text-[10px] uppercase font-black text-amber-700">Balance Due</div>
                        <div className="text-base font-black text-amber-900">{fmtUsd(selectedAccount.outstandingUsd)}</div>
                      </div>
                    </div>
                  </div>

                  {/* Detail Sub-Tabs */}
                  <div className="flex items-center gap-2 mt-3">
                    <button
                      type="button"
                      onClick={() => setDetailTab('collect')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                        detailTab === 'collect'
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <CreditCard size={13} /> Collect Payment
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('orders')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                        detailTab === 'orders'
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Receipt size={13} /> Orders ({selectedAccount.orders.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('history')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                        detailTab === 'history'
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <History size={13} /> Payments ({selectedAccount.settlements.length})
                    </button>
                  </div>
                </div>

                {/* Detail Body */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {/* Success Banner */}
                  {successBanner && (
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
                        <div className="text-xs">
                          <div className="font-black text-sm">
                            Payment Collected: {fmtUsd(successBanner.amountUsd)} ({successBanner.paymentMethod})
                          </div>
                          <div className="text-emerald-800 mt-0.5">
                            Applied to {successBanner.allocatedCount} order{successBanner.allocatedCount === 1 ? '' : 's'} •
                            Remaining Balance: <strong>{fmtUsd(successBanner.remainingUsd)}</strong>
                            {successBanner.cashInRecorded && ' • Cash-In logged to active shift drawer'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handlePrintReceipt}
                        className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer size={13} /> Print Receipt
                      </button>
                    </div>
                  )}

                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
                      <AlertTriangle size={15} className="shrink-0" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {detailTab === 'collect' && (
                    <>
                      {selectedAccount.outstandingUsd <= 0.009 ? (
                        <div className="p-8 text-center rounded-xl bg-emerald-50/70 border border-emerald-200">
                          <CheckCircle2 size={32} className="mx-auto text-emerald-600 mb-2" />
                          <div className="text-sm font-black text-emerald-900">This account is fully settled!</div>
                          <div className="text-xs text-emerald-700 mt-1">
                            No remaining balance due. Check the Orders or Payments tab for full history.
                          </div>
                        </div>
                      ) : (
                        <>
                          {/* Allocation Mode */}
                          <div>
                            <div className="text-[11px] font-black uppercase text-slate-500 mb-1.5">
                              1. How to apply payment
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setAllocationMode('fifo');
                                  setSelectedOrderIds([]);
                                  setAmountInput(
                                    paymentMethod === 'Cash LBP'
                                      ? String(Math.round(selectedAccount.outstandingUsd * rate))
                                      : selectedAccount.outstandingUsd.toFixed(2)
                                  );
                                }}
                                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                                  allocationMode === 'fifo'
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <div className="text-xs font-black">Oldest Orders First (FIFO)</div>
                                <div className={`text-[10px] mt-0.5 ${allocationMode === 'fifo' ? 'text-slate-300' : 'text-slate-500'}`}>
                                  Pay any full or partial amount on account
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setAllocationMode('specific');
                                  setSelectedOrderIds([]);
                                  setAmountInput('');
                                }}
                                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                                  allocationMode === 'specific'
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <div className="text-xs font-black">Select Specific Orders</div>
                                <div className={`text-[10px] mt-0.5 ${allocationMode === 'specific' ? 'text-slate-300' : 'text-slate-500'}`}>
                                  Choose which unpaid receipts to settle
                                </div>
                              </button>
                            </div>
                          </div>

                          {/* Specific Order Picker */}
                          {allocationMode === 'specific' && (
                            <div className="border border-slate-200 rounded-xl overflow-hidden">
                              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-black text-slate-600">
                                <span>Select Open Orders ({selectedOrderIds.length} selected)</span>
                                <span>Selected Due: {fmtUsd(selectedOrdersTotalUsd)}</span>
                              </div>
                              <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                                {openOrders.map((ord) => {
                                  const checked = selectedOrderIds.includes(ord.id);
                                  return (
                                    <label
                                      key={ord.id}
                                      className={`flex items-center justify-between gap-2 px-3 py-2 cursor-pointer text-xs ${
                                        checked ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => toggleOrderSelection(ord.id)}
                                          className="w-4 h-4 rounded border-slate-300"
                                        />
                                        <div className="min-w-0">
                                          <div className="font-bold text-slate-900 truncate">
                                            {ord.orderNumber} • {ord.dateYmd}
                                          </div>
                                          <div className="text-[10px] text-slate-500 truncate">{ord.itemsSummary}</div>
                                        </div>
                                      </div>
                                      <div className="text-right shrink-0">
                                        <div className="font-black text-amber-700">{fmtUsd(ord.remainingUsd)}</div>
                                        {ord.paidUsd > 0 && (
                                          <div className="text-[10px] text-emerald-600">
                                            Paid {fmtUsd(ord.paidUsd)} / {fmtUsd(ord.totalUsd)}
                                          </div>
                                        )}
                                      </div>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Payment Method */}
                          <div>
                            <div className="text-[11px] font-black uppercase text-slate-500 mb-1.5">
                              2. Payment Method
                            </div>
                            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                              {PAYMENT_METHODS.map((pm) => {
                                const active = paymentMethod === pm.value;
                                return (
                                  <button
                                    key={pm.value}
                                    type="button"
                                    onClick={() => handleMethodChange(pm.value)}
                                    className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                                      active
                                        ? 'bg-emerald-50 border-emerald-600 text-emerald-950 ring-2 ring-emerald-500/20'
                                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    <div className="text-base leading-none">{pm.icon}</div>
                                    <div className="text-xs font-black mt-1">{pm.label}</div>
                                    <div className="text-[9px] text-slate-500 font-semibold">{pm.sub}</div>
                                  </button>
                                );
                              })}
                            </div>
                            {isCashMethod && !isShiftOpen && (
                              <div className="mt-2 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-bold flex items-center gap-1.5">
                                <AlertTriangle size={14} />
                                Open a POS shift before collecting Cash USD / Cash LBP dues.
                              </div>
                            )}
                            {isCashMethod && isShiftOpen && (
                              <div className="mt-1.5 text-[11px] text-emerald-700 font-semibold">
                                ✓ Automatically logs a Cash-In on your open shift drawer (will not double-count sales).
                              </div>
                            )}
                          </div>

                          {/* Amount Input & Presets */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">
                                3. Amount Collected ({paymentMethod === 'Cash LBP' ? 'LBP' : 'USD'})
                              </label>
                              <input
                                type="number"
                                step={paymentMethod === 'Cash LBP' ? '10000' : '0.01'}
                                min="0"
                                value={amountInput}
                                onChange={(e) => setAmountInput(e.target.value)}
                                placeholder={paymentMethod === 'Cash LBP' ? 'e.g. 900000' : '0.00'}
                                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-emerald-600 focus:outline-none text-lg font-black text-slate-900"
                              />
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAmountInput(
                                      paymentMethod === 'Cash LBP'
                                        ? String(Math.round(maxAllowedUsd * rate))
                                        : maxAllowedUsd.toFixed(2)
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-black cursor-pointer"
                                >
                                  Full ({fmtUsd(maxAllowedUsd)})
                                </button>
                                {maxAllowedUsd >= 10 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const half = Math.round((maxAllowedUsd / 2) * 100) / 100;
                                      setAmountInput(
                                        paymentMethod === 'Cash LBP' ? String(Math.round(half * rate)) : half.toFixed(2)
                                      );
                                    }}
                                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black cursor-pointer"
                                  >
                                    50%
                                  </button>
                                )}
                                {[10, 20, 50, 100]
                                  .filter((v) => v < maxAllowedUsd)
                                  .map((v) => (
                                    <button
                                      key={v}
                                      type="button"
                                      onClick={() =>
                                        setAmountInput(
                                          paymentMethod === 'Cash LBP' ? String(Math.round(v * rate)) : String(v)
                                        )
                                      }
                                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black cursor-pointer"
                                    >
                                      ${v}
                                    </button>
                                  ))}
                              </div>
                              {paymentMethod === 'Cash LBP' && enteredNumeric > 0 && (
                                <div className="mt-1 text-[11px] font-bold text-slate-500">
                                  ≈ {fmtUsd(effectiveUsdAmount)} at {rate.toLocaleString()} LBP/$
                                </div>
                              )}
                            </div>

                            <div className="space-y-2">
                              <div>
                                <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">
                                  Reference # (Optional)
                                </label>
                                <input
                                  type="text"
                                  value={referenceNo}
                                  onChange={(e) => setReferenceNo(e.target.value)}
                                  placeholder="Card slip / Whish ref / Receipt #"
                                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-none focus:border-slate-600"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">
                                  Notes (Optional)
                                </label>
                                <input
                                  type="text"
                                  value={notes}
                                  onChange={(e) => setNotes(e.target.value)}
                                  placeholder="e.g. Partial payment, paid by spouse..."
                                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-none focus:border-slate-600"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Confirm Button */}
                          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
                            <div className="text-xs text-slate-600">
                              Remaining after payment:{' '}
                              <strong className="text-slate-900">
                                {fmtUsd(Math.max(0, selectedAccount.outstandingUsd - Math.min(effectiveUsdAmount, maxAllowedUsd)))}
                              </strong>
                            </div>
                            <button
                              type="button"
                              disabled={!canSubmit}
                              onClick={() => void handleCollect()}
                              className={`px-6 py-3 rounded-xl font-black text-sm flex items-center gap-2 transition ${
                                canSubmit
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md cursor-pointer active:scale-98'
                                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                              }`}
                            >
                              <CheckCircle2 size={17} />
                              {submitting
                                ? 'Recording Payment...'
                                : `Collect ${effectiveUsdAmount > 0 ? fmtUsd(Math.min(effectiveUsdAmount, maxAllowedUsd)) : ''}`}
                            </button>
                          </div>
                        </>
                      )}
                    </>
                  )}

                  {detailTab === 'orders' && (
                    <div className="space-y-2">
                      {selectedAccount.orders
                        .slice()
                        .reverse()
                        .map((ord) => (
                          <div
                            key={ord.id}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-black text-xs text-slate-900">{ord.orderNumber}</span>
                                <span className="text-[11px] text-slate-500">{ord.dateYmd}</span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-bold">
                                  {ord.branchName}
                                </span>
                                <span
                                  className={`text-[10px] px-2 py-0.5 rounded-full font-black uppercase ${
                                    ord.settlementStatus === 'settled'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : ord.settlementStatus === 'partial'
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {ord.settlementStatus}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 mt-1 truncate">{ord.itemsSummary}</div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-black text-slate-900">Total: {fmtUsd(ord.totalUsd)}</div>
                              <div className="text-[11px] font-bold text-emerald-700">Paid: {fmtUsd(ord.paidUsd)}</div>
                              {ord.remainingUsd > 0.009 && (
                                <div className="text-[11px] font-black text-amber-700">Due: {fmtUsd(ord.remainingUsd)}</div>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>
                  )}

                  {detailTab === 'history' && (
                    <div className="space-y-2">
                      {selectedAccount.settlements.length === 0 ? (
                        <div className="py-10 text-center text-xs text-slate-400 font-semibold">
                          No payments recorded yet for this account.
                        </div>
                      ) : (
                        selectedAccount.settlements.map((s) => (
                          <div
                            key={s.id}
                            className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-black text-xs text-emerald-900">
                                  {fmtUsd(s.amount_usd)}
                                  {s.currency === 'LBP' && s.tendered_amount
                                    ? ` (${fmtLbp(s.tendered_amount)})`
                                    : ''}
                                </span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-black">
                                  {s.payment_method}
                                </span>
                                <span className="text-[11px] text-slate-500">{s.settlement_date}</span>
                              </div>
                              <div className="text-[11px] text-slate-600 mt-1">
                                Collected by <strong>{s.collected_by}</strong>
                                {s.branch_name ? ` • ${s.branch_name}` : ''}
                                {s.shift_label ? ` (${s.shift_label})` : ''}
                                {s.reference_no ? ` • Ref: ${s.reference_no}` : ''}
                              </div>
                              {s.notes && <div className="text-[11px] text-slate-500 italic mt-0.5">“{s.notes}”</div>}
                            </div>
                            <div className="text-right text-[10px] text-slate-500 shrink-0">
                              {s.allocations && s.allocations.length > 0 && (
                                <div>
                                  Applied to {s.allocations.length} order{s.allocations.length === 1 ? '' : 's'}
                                </div>
                              )}
                              {s.daily_payment_id && (
                                <div className="text-emerald-700 font-bold mt-0.5">✓ Drawer Cash-In</div>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
