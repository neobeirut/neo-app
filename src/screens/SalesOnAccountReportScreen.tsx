import React, { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  RefreshCw,
  Search,
  Users,
  Utensils,
  DollarSign,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Printer,
  Receipt,
  Wallet,
  Clock,
} from 'lucide-react';
import { getRestaurantId } from '../api/supabase';
import {
  fetchSalesOnAccount,
  daysSince,
  type AccountSummary,
  type AccountType,
  type SalesOnAccountData,
} from '../services/salesOnAccountService';

const fmtUsd = (v: number) =>
  `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const esc = (v: any) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const STATUS_BADGE: Record<string, string> = {
  unpaid: 'bg-amber-100 text-amber-800',
  partial: 'bg-blue-100 text-blue-800',
  settled: 'bg-emerald-100 text-emerald-800',
};

export default function SalesOnAccountReportScreen({ user }: { user?: any; permissions?: any }) {
  const restaurantId = getRestaurantId(user);
  const [data, setData] = useState<SalesOnAccountData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const monthStart = useMemo(() => {
    const d = new Date();
    return ymd(new Date(d.getFullYear(), d.getMonth(), 1));
  }, []);
  const [startDate, setStartDate] = useState(monthStart);
  const [endDate, setEndDate] = useState(ymd(new Date()));
  const [filterBalancesByDate, setFilterBalancesByDate] = useState(true);
  const [branchId, setBranchId] = useState('ALL');
  const [accountType, setAccountType] = useState<'all' | AccountType>('all');
  const [selectedAccountKey, setSelectedAccountKey] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'open' | 'all' | 'settled'>('open');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'accounts' | 'orders' | 'payments'>('accounts');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchSalesOnAccount(restaurantId));
    } catch (e: any) {
      setError(e?.message || 'Failed to load Sales on Account report');
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    void load();
  }, [load]);

  const q = search.trim().toLowerCase();
  const matchesSearch = (name: string, phone: string) =>
    !q || name.toLowerCase().includes(q) || (phone || '').toLowerCase().includes(q);
  const branchName = data?.branches.find((b) => b.id === branchId)?.name;

  const matchesType = (t: AccountType) => accountType === 'all' || t === accountType;
  const matchesSelectedAccount = (key: string) => selectedAccountKey === 'ALL' || key === selectedAccountKey;

  // Dropdown options for Client / Staff picker
  const accountOptions = useMemo(() => {
    if (!data) return [];
    return data.accounts
      .filter((a) => matchesType(a.accountType))
      .slice()
      .sort((a, b) => a.customerName.localeCompare(b.customerName));
  }, [data, accountType]);

  // Accounts — respects Date Range when filterBalancesByDate is on, plus Branch & Client/Staff filters
  const accounts = useMemo<AccountSummary[]>(() => {
    if (!data) return [];
    return data.accounts
      .filter((a) => matchesType(a.accountType) && matchesSelectedAccount(a.accountKey) && matchesSearch(a.customerName, a.customerPhone))
      .map((a) => {
        const orders = a.orders.filter(
          (o) =>
            (branchId === 'ALL' || o.branchId === branchId) &&
            (!filterBalancesByDate || (o.dateYmd >= startDate && o.dateYmd <= endDate))
        );
        const settlements = a.settlements.filter(
          (s) =>
            (branchId === 'ALL' || s.branchName === branchName) &&
            (!filterBalancesByDate || (s.settlementDate >= startDate && s.settlementDate <= endDate))
        );
        if (orders.length === 0 && settlements.length === 0) return null;
        const billed = orders.reduce((s, o) => s + o.totalUsd, 0);
        const paid = orders.reduce((s, o) => s + o.paidUsd, 0);
        const open = orders.filter((o) => o.remainingUsd > 0.009);
        return {
          ...a,
          orders,
          settlements,
          totalBilledUsd: billed,
          totalPaidUsd: paid,
          outstandingUsd: Math.max(0, billed - paid),
          openOrderCount: open.length,
          totalOrderCount: orders.length,
          oldestUnpaidDate: open.length ? open.map((o) => o.dateYmd).sort()[0] : null,
          lastOrderDate: orders.length ? orders.map((o) => o.dateYmd).sort().slice(-1)[0] : a.lastOrderDate,
        } as AccountSummary;
      })
      .filter((a): a is AccountSummary => Boolean(a))
      .filter((a) =>
        statusFilter === 'all' ? true : statusFilter === 'open' ? a.outstandingUsd > 0.009 : a.outstandingUsd <= 0.009
      );
  }, [data, accountType, selectedAccountKey, branchId, branchName, filterBalancesByDate, startDate, endDate, statusFilter, q]);

  // Period orders & payments
  const periodOrders = useMemo(() => {
    if (!data) return [];
    return data.orders
      .filter(
        (o) =>
          matchesType(o.accountType) &&
          matchesSelectedAccount(o.accountKey) &&
          o.dateYmd >= startDate &&
          o.dateYmd <= endDate &&
          (branchId === 'ALL' || o.branchId === branchId) &&
          matchesSearch(o.customerName, o.customerPhone) &&
          (statusFilter === 'all' ? true : statusFilter === 'open' ? o.remainingUsd > 0.009 : o.status === 'settled')
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data, accountType, selectedAccountKey, startDate, endDate, branchId, statusFilter, q]);

  const periodPayments = useMemo(() => {
    if (!data) return [];
    return data.settlements.filter(
      (s) =>
        matchesType(s.accountType) &&
        matchesSelectedAccount(s.accountKey) &&
        s.settlementDate >= startDate &&
        s.settlementDate <= endDate &&
        (branchId === 'ALL' || s.branchName === branchName) &&
        matchesSearch(s.customerName, s.customerPhone)
    );
  }, [data, accountType, selectedAccountKey, startDate, endDate, branchId, branchName, q]);

  // KPIs
  const kpis = useMemo(() => {
    if (!data) return null;
    const typeOrders = data.orders.filter(
      (o) =>
        matchesType(o.accountType) &&
        matchesSelectedAccount(o.accountKey) &&
        (branchId === 'ALL' || o.branchId === branchId) &&
        matchesSearch(o.customerName, o.customerPhone)
    );
    const billedInPeriod = typeOrders
      .filter((o) => o.dateYmd >= startDate && o.dateYmd <= endDate)
      .reduce((s, o) => s + o.totalUsd, 0);
    const collectedInPeriod = data.settlements
      .filter(
        (s) =>
          matchesType(s.accountType) &&
          matchesSelectedAccount(s.accountKey) &&
          s.settlementDate >= startDate &&
          s.settlementDate <= endDate &&
          (branchId === 'ALL' || s.branchName === branchName) &&
          matchesSearch(s.customerName, s.customerPhone)
      )
      .reduce((s, p) => s + p.amountUsd, 0);
    const scopedOrders = filterBalancesByDate
      ? typeOrders.filter((o) => o.dateYmd >= startDate && o.dateYmd <= endDate)
      : typeOrders;
    const openOrders = scopedOrders.filter((o) => o.remainingUsd > 0.009);
    const outstanding = openOrders.reduce((s, o) => s + o.remainingUsd, 0);
    const debtors = new Set(openOrders.map((o) => o.accountKey)).size;
    const aging = { d30: 0, d60: 0, d90: 0, d90p: 0 };
    openOrders.forEach((o) => {
      const d = daysSince(o.dateYmd);
      if (d <= 30) aging.d30 += o.remainingUsd;
      else if (d <= 60) aging.d60 += o.remainingUsd;
      else if (d <= 90) aging.d90 += o.remainingUsd;
      else aging.d90p += o.remainingUsd;
    });
    return { billedInPeriod, collectedInPeriod, outstanding, debtors, aging };
  }, [data, accountType, selectedAccountKey, branchId, branchName, filterBalancesByDate, startDate, endDate, q]);

  const exportCsv = () => {
    const tag = accountType === 'all' ? 'all-accounts' : accountType === 'client' ? 'client-accounts' : 'staff-meals';
    if (view === 'accounts') {
      downloadCsv(
        `sales-on-account_${tag}_balances_${ymd(new Date())}.csv`,
        ['Account', 'Phone', 'Orders', 'Open Orders', 'Total Billed', 'Total Paid', 'Balance Due', 'Oldest Unpaid', 'Days Overdue', 'Last Order'],
        accounts.map((a) => [
          a.customerName,
          a.customerPhone,
          a.totalOrderCount,
          a.openOrderCount,
          a.totalBilledUsd.toFixed(2),
          a.totalPaidUsd.toFixed(2),
          a.outstandingUsd.toFixed(2),
          a.oldestUnpaidDate || '',
          a.oldestUnpaidDate ? daysSince(a.oldestUnpaidDate) : '',
          a.lastOrderDate || '',
        ])
      );
    } else if (view === 'orders') {
      downloadCsv(
        `sales-on-account_${tag}_orders_${startDate}_to_${endDate}.csv`,
        ['Date', 'Order', 'Branch', 'Account', 'Phone', 'Items', 'Cashier', 'Total', 'Paid', 'Due', 'Status'],
        periodOrders.map((o) => [
          o.createdAt.replace('T', ' ').slice(0, 16),
          o.orderNumber,
          o.branchName,
          o.customerName,
          o.customerPhone,
          o.itemsSummary,
          o.cashierName,
          o.totalUsd.toFixed(2),
          o.paidUsd.toFixed(2),
          o.remainingUsd.toFixed(2),
          o.status,
        ])
      );
    } else {
      downloadCsv(
        `sales-on-account_${tag}_payments_${startDate}_to_${endDate}.csv`,
        ['Date', 'Account', 'Phone', 'Amount USD', 'Method', 'Tendered', 'Currency', 'Branch', 'Shift', 'Collected By', 'Reference', 'Orders Applied', 'Notes'],
        periodPayments.map((s) => [
          s.settlementDate,
          s.customerName,
          s.customerPhone,
          s.amountUsd.toFixed(2),
          s.paymentMethod,
          s.tenderedAmount ?? '',
          s.currency,
          s.branchName,
          s.shiftLabel,
          s.collectedBy,
          s.referenceNo,
          s.allocations.map((a) => a.orderNumber).join(' '),
          s.notes,
        ])
      );
    }
  };

  const printStatement = (acc: AccountSummary) => {
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) return;
    const orderRows = acc.orders
      .map(
        (o) =>
          `<tr><td>${o.dateYmd}</td><td>${o.orderNumber}</td><td>${o.branchName}</td><td>${o.itemsSummary}</td><td class="r">${fmtUsd(o.totalUsd)}</td><td class="r">${fmtUsd(o.paidUsd)}</td><td class="r b">${fmtUsd(o.remainingUsd)}</td></tr>`
      )
      .join('');
    const payRows = acc.settlements
      .map(
        (s) =>
          `<tr><td>${s.settlementDate}</td><td>${s.paymentMethod}</td><td>${s.collectedBy}</td><td>${s.referenceNo || ''}</td><td class="r b">${fmtUsd(s.amountUsd)}</td></tr>`
      )
      .join('');
    win.document.write(`<html><head><title>Statement — ${acc.customerName}</title>
      <style>body{font-family:Arial,sans-serif;padding:28px;color:#111;font-size:12px}h1{font-size:20px;margin:0}
      table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left}
      th{background:#f3f4f6}.r{text-align:right}.b{font-weight:bold}.box{display:flex;gap:24px;margin:14px 0}
      .box div{border:1px solid #ddd;border-radius:8px;padding:10px 14px}</style></head><body>
      <h1>Account Statement</h1>
      <div>${acc.customerName}${acc.customerPhone ? ' • ' + acc.customerPhone : ''}</div>
      <div style="color:#666">Generated ${new Date().toLocaleString()}</div>
      <div class="box"><div>Total Billed<br><b>${fmtUsd(acc.totalBilledUsd)}</b></div>
      <div>Total Paid<br><b>${fmtUsd(acc.totalPaidUsd)}</b></div>
      <div>Balance Due<br><b style="font-size:16px">${fmtUsd(acc.outstandingUsd)}</b></div></div>
      <h3>Orders on Account</h3><table><thead><tr><th>Date</th><th>Order</th><th>Branch</th><th>Items</th><th class="r">Total</th><th class="r">Paid</th><th class="r">Due</th></tr></thead><tbody>${orderRows}</tbody></table>
      <h3 style="margin-top:22px">Payments Received</h3><table><thead><tr><th>Date</th><th>Method</th><th>Collected By</th><th>Reference</th><th class="r">Amount</th></tr></thead><tbody>${payRows || '<tr><td colspan="5">No payments yet</td></tr>'}</tbody></table>
      <script>window.onload=function(){window.print()}</script></body></html>`);
    win.document.close();
  };

  return (
    <div className="p-4 sm:p-6 space-y-5">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
            <Wallet className="text-amber-600" /> Sales on Account
          </h1>
          <p className="text-sm text-slate-500">
            Client credit and staff meal balances, orders billed on account, and dues collected at the POS.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void load()}
            disabled={loading}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold flex items-center gap-1.5"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button
            onClick={exportCsv}
            disabled={!data}
            className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center gap-1.5"
          >
            <Download size={15} /> Export CSV
          </button>
        </div>
      </div>

      {data?.settlementsTableMissing && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-center gap-2">
          <AlertTriangle size={16} className="shrink-0" />
          Payment tracking is not installed yet. Run <code className="font-mono bg-amber-100 px-1 rounded">database/migrations/20261219_account_settlements.sql</code> in Supabase. Until then every On Account order shows as unpaid.
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">{error}</div>
      )}

      {/* ACCOUNT TYPE TABS */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {([
            { key: 'all', label: 'All (Clients & Staff)', icon: <Wallet size={15} /> },
            { key: 'client', label: 'Client Accounts', icon: <Users size={15} /> },
            { key: 'staff_meal', label: 'Staff Meals', icon: <Utensils size={15} /> },
          ] as const).map((t) => (
            <button
              key={t.key}
              onClick={() => {
                setAccountType(t.key);
                setSelectedAccountKey('ALL');
                setExpanded({});
              }}
              className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-1.5 border ${
                accountType === t.key
                  ? 'bg-amber-500 border-amber-500 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={filterBalancesByDate}
            onChange={(e) => setFilterBalancesByDate(e.target.checked)}
            className="rounded border-slate-300"
          />
          Filter balances by selected date range
        </label>
      </div>

      {/* KPIs */}
      {kpis && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Outstanding Balance" value={fmtUsd(kpis.outstanding)} sub={`${kpis.debtors} account(s) owing`} tone="amber" icon={<DollarSign size={16} />} />
          <Kpi label="Billed on Account (period)" value={fmtUsd(kpis.billedInPeriod)} sub={`${startDate} → ${endDate}`} tone="blue" icon={<Receipt size={16} />} />
          <Kpi label="Collected (period)" value={fmtUsd(kpis.collectedInPeriod)} sub="Dues paid at POS" tone="emerald" icon={<Wallet size={16} />} />
          <div className="p-4 rounded-xl border border-slate-200 bg-white">
            <div className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
              <Clock size={14} /> Aging of Balance
            </div>
            <div className="grid grid-cols-4 gap-1 mt-2 text-center">
              {[
                ['0–30d', kpis.aging.d30, 'text-slate-700'],
                ['31–60d', kpis.aging.d60, 'text-amber-600'],
                ['61–90d', kpis.aging.d90, 'text-orange-600'],
                ['90d+', kpis.aging.d90p, 'text-rose-600'],
              ].map(([l, v, c]) => (
                <div key={l as string}>
                  <div className="text-[10px] text-slate-400 font-bold">{l}</div>
                  <div className={`text-xs font-black ${c}`}>{fmtUsd(v as number)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* FILTERS */}
      <div className="flex flex-wrap items-end gap-3 p-3 rounded-xl bg-white border border-slate-200">
        <label className="text-xs font-bold text-slate-600">
          From
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="block mt-1 px-2 py-1.5 border border-slate-300 rounded-lg text-sm" />
        </label>
        <label className="text-xs font-bold text-slate-600">
          To
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="block mt-1 px-2 py-1.5 border border-slate-300 rounded-lg text-sm" />
        </label>
        <label className="text-xs font-bold text-slate-600">
          {accountType === 'staff_meal' ? 'Staff Member' : accountType === 'client' ? 'Client' : 'Client / Staff'}
          <select
            value={selectedAccountKey}
            onChange={(e) => setSelectedAccountKey(e.target.value)}
            className="block mt-1 px-2 py-1.5 border border-slate-300 rounded-lg text-sm max-w-[220px]"
          >
            <option value="ALL">
              {accountType === 'staff_meal' ? 'All Staff' : accountType === 'client' ? 'All Clients' : 'All Clients & Staff'}
            </option>
            {accountOptions.map((a) => (
              <option key={a.accountKey} value={a.accountKey}>
                {a.customerName}{a.accountType === 'staff_meal' && accountType === 'all' ? ' (Staff)' : ''}{a.customerPhone ? ` · ${a.customerPhone}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">
          Branch
          <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="block mt-1 px-2 py-1.5 border border-slate-300 rounded-lg text-sm">
            <option value="ALL">All Branches</option>
            {data?.branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">
          Status
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} className="block mt-1 px-2 py-1.5 border border-slate-300 rounded-lg text-sm">
            <option value="open">Unpaid / Partial</option>
            <option value="settled">Settled</option>
            <option value="all">All</option>
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600 flex-1 min-w-[200px]">
          Search
          <div className="relative mt-1">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or phone..." className="w-full pl-8 pr-2 py-1.5 border border-slate-300 rounded-lg text-sm" />
          </div>
        </label>
        <div className="flex rounded-lg border border-slate-300 overflow-hidden">
          {([
            ['accounts', 'Balances'],
            ['orders', 'Orders'],
            ['payments', 'Payments'],
          ] as const).map(([k, l]) => (
            <button
              key={k}
              onClick={() => setView(k)}
              className={`px-3 py-1.5 text-sm font-bold ${view === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {/* BODY */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        {loading && !data ? (
          <div className="p-10 text-center text-slate-500 text-sm">Loading Sales on Account…</div>
        ) : view === 'accounts' ? (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="p-3 w-8"></th>
                <th className="p-3 text-left">Account</th>
                <th className="p-3 text-right">Orders</th>
                <th className="p-3 text-right">Billed</th>
                <th className="p-3 text-right">Paid</th>
                <th className="p-3 text-right">Balance Due</th>
                <th className="p-3 text-left">Oldest Unpaid</th>
                <th className="p-3 text-left">Last Order</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {accounts.length === 0 ? (
                <tr><td colSpan={9} className="p-8 text-center text-slate-400">No accounts match the filters.</td></tr>
              ) : (
                accounts.map((a) => {
                  const open = !!expanded[a.accountKey];
                  const age = a.oldestUnpaidDate ? daysSince(a.oldestUnpaidDate) : 0;
                  return (
                    <Fragment key={a.accountKey}>
                      <tr className="border-t border-slate-100 hover:bg-slate-50 cursor-pointer" onClick={() => setExpanded((p) => ({ ...p, [a.accountKey]: !p[a.accountKey] }))}>
                        <td className="p-3 text-slate-400">{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{a.customerName}</div>
                          {a.customerPhone && <div className="text-xs text-slate-500 font-mono">{a.customerPhone}</div>}
                        </td>
                        <td className="p-3 text-right">{a.openOrderCount} / {a.totalOrderCount}</td>
                        <td className="p-3 text-right">{fmtUsd(a.totalBilledUsd)}</td>
                        <td className="p-3 text-right text-emerald-700">{fmtUsd(a.totalPaidUsd)}</td>
                        <td className={`p-3 text-right font-black ${a.outstandingUsd > 0.009 ? 'text-amber-700' : 'text-emerald-600'}`}>
                          {a.outstandingUsd > 0.009 ? fmtUsd(a.outstandingUsd) : 'Settled'}
                        </td>
                        <td className="p-3">
                          {a.oldestUnpaidDate ? (
                            <span className={age > 60 ? 'text-rose-600 font-bold' : age > 30 ? 'text-amber-600 font-bold' : ''}>
                              {a.oldestUnpaidDate} <span className="text-xs">({age}d)</span>
                            </span>
                          ) : '—'}
                        </td>
                        <td className="p-3">{a.lastOrderDate || '—'}</td>
                        <td className="p-3 text-right">
                          <button
                            onClick={(e) => { e.stopPropagation(); printStatement(a); }}
                            className="px-2 py-1 rounded-md border border-slate-300 text-xs font-semibold hover:bg-slate-100 flex items-center gap-1"
                          >
                            <Printer size={13} /> Statement
                          </button>
                        </td>
                      </tr>
                      {open && (
                        <tr className="bg-slate-50/70">
                          <td></td>
                          <td colSpan={8} className="p-3">
                            <div className="grid lg:grid-cols-2 gap-4">
                              <div>
                                <div className="text-xs font-black uppercase text-slate-500 mb-1">Orders</div>
                                <table className="w-full text-xs bg-white rounded-lg border border-slate-200">
                                  <tbody>
                                    {a.orders.slice().reverse().map((o) => (
                                      <tr key={o.id} className="border-t border-slate-100">
                                        <td className="p-2">{o.dateYmd}</td>
                                        <td className="p-2 font-semibold">{o.orderNumber}</td>
                                        <td className="p-2 text-slate-500 max-w-[220px] truncate" title={o.itemsSummary}>{o.itemsSummary}</td>
                                        <td className="p-2 text-right">{fmtUsd(o.totalUsd)}</td>
                                        <td className="p-2 text-right font-bold text-amber-700">{o.remainingUsd > 0.009 ? fmtUsd(o.remainingUsd) : ''}</td>
                                        <td className="p-2"><span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black uppercase ${STATUS_BADGE[o.status]}`}>{o.status}</span></td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                              <div>
                                <div className="text-xs font-black uppercase text-slate-500 mb-1">Payments Received</div>
                                {a.settlements.length === 0 ? (
                                  <div className="text-xs text-slate-400 p-3 bg-white rounded-lg border border-slate-200">No payments recorded.</div>
                                ) : (
                                  <table className="w-full text-xs bg-white rounded-lg border border-slate-200">
                                    <tbody>
                                      {a.settlements.map((s) => (
                                        <tr key={s.id} className="border-t border-slate-100">
                                          <td className="p-2">{s.settlementDate}</td>
                                          <td className="p-2 font-bold text-emerald-700">{fmtUsd(s.amountUsd)}</td>
                                          <td className="p-2">{s.paymentMethod}</td>
                                          <td className="p-2 text-slate-500">{s.collectedBy}{s.branchName ? ` • ${s.branchName}` : ''}</td>
                                          <td className="p-2 text-slate-500">{s.referenceNo}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        ) : view === 'orders' ? (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="p-3 text-left">Date</th>
                <th className="p-3 text-left">Order</th>
                <th className="p-3 text-left">Branch</th>
                <th className="p-3 text-left">Account</th>
                <th className="p-3 text-left">Items</th>
                <th className="p-3 text-left">Cashier</th>
                <th className="p-3 text-right">Total</th>
                <th className="p-3 text-right">Paid</th>
                <th className="p-3 text-right">Due</th>
                <th className="p-3 text-left">Status</th>
              </tr>
            </thead>
            <tbody>
              {periodOrders.length === 0 ? (
                <tr><td colSpan={10} className="p-8 text-center text-slate-400">No On Account orders in this period.</td></tr>
              ) : (
                periodOrders.map((o) => (
                  <tr key={o.id} className="border-t border-slate-100">
                    <td className="p-3 whitespace-nowrap">{o.createdAt.replace('T', ' ').slice(0, 16)}</td>
                    <td className="p-3 font-semibold">{o.orderNumber}</td>
                    <td className="p-3">{o.branchName}</td>
                    <td className="p-3">
                      <div className="font-semibold">{o.customerName}</div>
                      {o.customerPhone && <div className="text-xs text-slate-500 font-mono">{o.customerPhone}</div>}
                    </td>
                    <td className="p-3 text-xs text-slate-500 max-w-[260px] truncate" title={o.itemsSummary}>{o.itemsSummary}</td>
                    <td className="p-3 text-xs">{o.cashierName}</td>
                    <td className="p-3 text-right">{fmtUsd(o.totalUsd)}</td>
                    <td className="p-3 text-right text-emerald-700">{fmtUsd(o.paidUsd)}</td>
                    <td className="p-3 text-right font-bold text-amber-700">{fmtUsd(o.remainingUsd)}</td>
                    <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${STATUS_BADGE[o.status]}`}>{o.status}</span></td>
                  </tr>
                ))
              )}
            </tbody>
            {periodOrders.length > 0 && (
              <tfoot className="bg-slate-50 font-black">
                <tr>
                  <td colSpan={6} className="p-3 text-right">Totals ({periodOrders.length} orders)</td>
                  <td className="p-3 text-right">{fmtUsd(periodOrders.reduce((s, o) => s + o.totalUsd, 0))}</td>
                  <td className="p-3 text-right text-emerald-700">{fmtUsd(periodOrders.reduce((s, o) => s + o.paidUsd, 0))}</td>
                  <td className="p-3 text-right text-amber-700">{fmtUsd(periodOrders.reduce((s, o) => s + o.remainingUsd, 0))}</td>
                  <td></td>
                </tr>
              </tfoot>
            )}
          </table>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="p-3 text-left">Date</th>
                <th className="p-3 text-left">Account</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3 text-left">Method</th>
                <th className="p-3 text-left">Branch / Shift</th>
                <th className="p-3 text-left">Collected By</th>
                <th className="p-3 text-left">Reference</th>
                <th className="p-3 text-left">Applied To</th>
              </tr>
            </thead>
            <tbody>
              {periodPayments.length === 0 ? (
                <tr><td colSpan={8} className="p-8 text-center text-slate-400">No dues collected in this period.</td></tr>
              ) : (
                periodPayments.map((s) => (
                  <tr key={s.id} className="border-t border-slate-100">
                    <td className="p-3 whitespace-nowrap">{s.settlementDate}</td>
                    <td className="p-3">
                      <div className="font-semibold">{s.customerName}</div>
                      {s.customerPhone && <div className="text-xs text-slate-500 font-mono">{s.customerPhone}</div>}
                    </td>
                    <td className="p-3 text-right font-bold text-emerald-700">
                      {fmtUsd(s.amountUsd)}
                      {s.currency === 'LBP' && s.tenderedAmount ? (
                        <div className="text-[10px] text-slate-500 font-normal">{Math.round(s.tenderedAmount).toLocaleString()} L.L.</div>
                      ) : null}
                    </td>
                    <td className="p-3">
                      {s.paymentMethod}
                      {s.drawerCashIn && <div className="text-[10px] text-emerald-700 font-bold">✓ Drawer Cash-In</div>}
                    </td>
                    <td className="p-3 text-xs">{s.branchName}{s.shiftLabel ? ` (${s.shiftLabel})` : ''}</td>
                    <td className="p-3 text-xs">{s.collectedBy}</td>
                    <td className="p-3 text-xs">{s.referenceNo}</td>
                    <td className="p-3 text-xs text-slate-500">{s.allocations.map((a) => a.orderNumber).join(', ')}</td>
                  </tr>
                ))
              )}
            </tbody>
            {periodPayments.length > 0 && (
              <tfoot className="bg-slate-50 font-black">
                <tr>
                  <td colSpan={2} className="p-3 text-right">Total Collected</td>
                  <td className="p-3 text-right text-emerald-700">{fmtUsd(periodPayments.reduce((s, p) => s + p.amountUsd, 0))}</td>
                  <td colSpan={5}></td>
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, tone, icon }: { label: string; value: string; sub: string; tone: 'amber' | 'blue' | 'emerald'; icon: React.ReactNode }) {
  const tones = {
    amber: 'bg-amber-50 border-amber-200 text-amber-900',
    blue: 'bg-blue-50 border-blue-200 text-blue-900',
    emerald: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  };
  return (
    <div className={`p-4 rounded-xl border ${tones[tone]}`}>
      <div className="text-xs font-bold uppercase opacity-80 flex items-center gap-1.5">{icon} {label}</div>
      <div className="text-2xl font-black mt-1">{value}</div>
      <div className="text-xs opacity-70 mt-0.5">{sub}</div>
    </div>
  );
}
