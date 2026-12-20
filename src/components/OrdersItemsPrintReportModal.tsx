import React, { useMemo, useState } from 'react';
import { X, Printer, Download, Calendar, Package, Users, ArrowUpDown } from 'lucide-react';
import type { UnifiedOrder } from '../services/unifiedOrdersService';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  orders: UnifiedOrder[];
  loading: boolean;
  filterSummary: string;
  isPreorderedMode: boolean;
}

interface OrderLineRef {
  orderId: string | number;
  customerName: string;
  customerPhone: string;
  orderType: string;
  scheduledDateKey: string; // YYYY-MM-DD (Asia/Beirut) or 'Unscheduled'
  scheduledDateLabel: string;
  scheduledTimeLabel: string;
  qty: number;
  customizations: string;
  itemComment: string;
  orderNote: string;
}

interface AggregatedItem {
  key: string;
  name: string;
  totalQty: number;
  totalRevenue: number;
  byDate: Map<string, { label: string; qty: number }>;
  lines: OrderLineRef[];
}

function getBeirutDateKey(iso?: string | null): string {
  if (!iso) return 'Unscheduled';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'Unscheduled';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Beirut',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(d);
  const y = parts.find(p => p.type === 'year')?.value;
  const m = parts.find(p => p.type === 'month')?.value;
  const day = parts.find(p => p.type === 'day')?.value;
  return y && m && day ? `${y}-${m}-${day}` : 'Unscheduled';
}

function formatBeirutDateLabel(iso?: string | null): string {
  if (!iso) return 'Unscheduled';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'Unscheduled';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Beirut',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(d);
}

function formatBeirutShortDate(iso?: string | null): string {
  if (!iso) return 'Unscheduled';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'Unscheduled';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Beirut',
    month: 'short',
    day: 'numeric'
  }).format(d);
}

function formatBeirutTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Beirut',
    hour: 'numeric',
    minute: '2-digit'
  }).format(d);
}

function formatCustomizations(raw: any): string {
  if (!raw) return '';
  if (Array.isArray(raw)) {
    return raw
      .map(c => (typeof c === 'string' ? c : c?.name || c?.ingredient || c?.label || ''))
      .filter(Boolean)
      .join(', ');
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '[]' || trimmed === '{}') return '';
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return formatCustomizations(parsed);
    } catch {
      // plain string
    }
    return trimmed;
  }
  return '';
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function OrdersItemsPrintReportModal({
  isOpen,
  onClose,
  orders,
  loading,
  filterSummary,
  isPreorderedMode
}: Props) {
  const [groupMode, setGroupMode] = useState<'by_item' | 'by_date'>('by_item');
  const [sortBy, setSortBy] = useState<'qty' | 'name'>('qty');
  const [showDetails, setShowDetails] = useState<boolean>(true);

  const activeOrders = useMemo(
    () => orders.filter(o => !o.is_canceled && o.status !== 'cancelled'),
    [orders]
  );

  const { aggregatedItems, groupedByDate, totalUnits } = useMemo(() => {
    const itemMap = new Map<string, AggregatedItem>();
    const dateMap = new Map<string, { dateKey: string; dateLabel: string; ordersCount: number; items: Map<string, AggregatedItem> }>();
    let units = 0;

    for (const o of activeOrders) {
      const refIso = o.scheduled_for || o.created_at;
      const dateKey = getBeirutDateKey(refIso);
      const dateLabel = formatBeirutDateLabel(refIso);
      const shortDate = formatBeirutShortDate(refIso);
      const timeLabel = formatBeirutTime(refIso);
      const orderNote = [o.scheduled_notes, o.special_instructions]
        .filter(Boolean)
        .map(s => String(s).trim())
        .filter((v, idx, arr) => v && arr.indexOf(v) === idx)
        .join(' • ');

      if (!dateMap.has(dateKey)) {
        dateMap.set(dateKey, { dateKey, dateLabel, ordersCount: 0, items: new Map() });
      }
      const dateBucket = dateMap.get(dateKey)!;
      dateBucket.ordersCount += 1;

      for (const it of (o.items || [])) {
        const name = (it.product_name || 'Item').trim();
        if (!name || name.toUpperCase() === 'HOLD' || name.toUpperCase() === '--- HOLD ---') continue;
        const qty = Number(it.quantity || 1);
        const rev = Number(it.total_price || (Number(it.unit_price || 0) * qty));
        units += qty;

        const key = name.toLowerCase();
        const lineRef: OrderLineRef = {
          orderId: o.id,
          customerName: o.customer_name || 'Walk-in',
          customerPhone: o.customer_phone || '',
          orderType: o.order_type || 'pickup',
          scheduledDateKey: dateKey,
          scheduledDateLabel: shortDate,
          scheduledTimeLabel: timeLabel,
          qty,
          customizations: formatCustomizations(it.customizations),
          itemComment: (it.comment || '').trim(),
          orderNote
        };

        // Global by-item aggregation
        if (!itemMap.has(key)) {
          itemMap.set(key, { key, name, totalQty: 0, totalRevenue: 0, byDate: new Map(), lines: [] });
        }
        const agg = itemMap.get(key)!;
        agg.totalQty += qty;
        agg.totalRevenue += rev;
        const prevDate = agg.byDate.get(dateKey);
        agg.byDate.set(dateKey, { label: shortDate, qty: (prevDate?.qty || 0) + qty });
        agg.lines.push(lineRef);

        // Per-date aggregation
        if (!dateBucket.items.has(key)) {
          dateBucket.items.set(key, { key, name, totalQty: 0, totalRevenue: 0, byDate: new Map(), lines: [] });
        }
        const dAgg = dateBucket.items.get(key)!;
        dAgg.totalQty += qty;
        dAgg.totalRevenue += rev;
        dAgg.lines.push(lineRef);
      }
    }

    const sortItems = (list: AggregatedItem[]) =>
      list.sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (b.totalQty !== a.totalQty) return b.totalQty - a.totalQty;
        return a.name.localeCompare(b.name);
      });

    const itemsList = sortItems(Array.from(itemMap.values())).map(item => ({
      ...item,
      lines: [...item.lines].sort((a, b) => a.scheduledDateKey.localeCompare(b.scheduledDateKey))
    }));

    const datesList = Array.from(dateMap.values())
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
      .map(d => ({
        dateKey: d.dateKey,
        dateLabel: d.dateLabel,
        ordersCount: d.ordersCount,
        totalUnits: Array.from(d.items.values()).reduce((s, x) => s + x.totalQty, 0),
        items: sortItems(Array.from(d.items.values()))
      }));

    return { aggregatedItems: itemsList, groupedByDate: datesList, totalUnits: units };
  }, [activeOrders, sortBy]);

  if (!isOpen) return null;

  const handleExportCsv = () => {
    const headers = [
      'Item Name',
      'Total Item Qty',
      'Scheduled Date',
      'Time',
      'Order #',
      'Customer',
      'Phone',
      'Type',
      'Order Qty',
      'Customizations / Notes'
    ];
    const rows: string[][] = [];
    for (const item of aggregatedItems) {
      for (const l of item.lines) {
        const notes = [l.customizations, l.itemComment, l.orderNote].filter(Boolean).join(' | ');
        rows.push([
          item.name,
          String(item.totalQty),
          l.scheduledDateKey,
          l.scheduledTimeLabel,
          `#${l.orderId}`,
          l.customerName,
          l.customerPhone,
          l.orderType,
          String(l.qty),
          notes
        ]);
      }
    }
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const csv = [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orders-by-items-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    const win = window.open('', '_blank', 'width=960,height=800');
    if (!win) {
      alert('Please allow pop-ups to print the report.');
      return;
    }

    const generatedAt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Beirut',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date());

    const title = isPreorderedMode
      ? 'Pre-Scheduled Orders — Production Report by Items'
      : 'Orders Production Report by Items';

    let bodyHtml = '';

    if (groupMode === 'by_item') {
      if (!showDetails) {
        bodyHtml = `
          <table>
            <thead>
              <tr>
                <th style="width:45%">Item</th>
                <th style="width:15%;text-align:center">Total Qty</th>
                <th style="width:40%">Breakdown by Date</th>
              </tr>
            </thead>
            <tbody>
              ${aggregatedItems.map(item => {
                const datePills = Array.from(item.byDate.entries())
                  .sort((a, b) => a[0].localeCompare(b[0]))
                  .map(([, v]) => `${escapeHtml(v.label)}: <strong>${v.qty}</strong>`)
                  .join(' &nbsp;|&nbsp; ');
                return `
                  <tr>
                    <td><strong>${escapeHtml(item.name)}</strong></td>
                    <td style="text-align:center;font-size:15px;font-weight:800">${item.totalQty}</td>
                    <td>${datePills}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        `;
      } else {
        bodyHtml = aggregatedItems.map(item => {
          const datePills = Array.from(item.byDate.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([, v]) => `${escapeHtml(v.label)}: ${v.qty}`)
            .join(' • ');
          return `
            <div class="block">
              <div class="block-header">
                <div>
                  <span class="item-name">${escapeHtml(item.name)}</span>
                  <span class="sub">${escapeHtml(datePills)}</span>
                </div>
                <div class="qty-badge">Total: ${item.totalQty}</div>
              </div>
              <table>
                <thead>
                  <tr>
                    <th style="width:18%">Due Date / Time</th>
                    <th style="width:10%">Order #</th>
                    <th style="width:26%">Customer</th>
                    <th style="width:8%;text-align:center">Qty</th>
                    <th style="width:38%">Notes / Customizations</th>
                  </tr>
                </thead>
                <tbody>
                  ${item.lines.map(l => {
                    const notes = [l.customizations, l.itemComment, l.orderNote].filter(Boolean).join(' • ');
                    return `
                      <tr>
                        <td><strong>${escapeHtml(l.scheduledDateLabel)}</strong>${l.scheduledTimeLabel ? ` • ${escapeHtml(l.scheduledTimeLabel)}` : ''}</td>
                        <td>#${escapeHtml(String(l.orderId))}</td>
                        <td>${escapeHtml(l.customerName)}${l.customerPhone ? `<div class="muted">${escapeHtml(l.customerPhone)}</div>` : ''}</td>
                        <td style="text-align:center;font-weight:700">${l.qty}</td>
                        <td>${notes ? escapeHtml(notes) : '<span class="muted">—</span>'}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          `;
        }).join('');
      }
    } else {
      bodyHtml = groupedByDate.map(d => `
        <div class="block">
          <div class="date-header">
            <span>📅 ${escapeHtml(d.dateLabel)}</span>
            <span>${d.ordersCount} order${d.ordersCount === 1 ? '' : 's'} • ${d.totalUnits} total items</span>
          </div>
          <table>
            <thead>
              <tr>
                <th style="width:${showDetails ? '32%' : '75%'}">Item</th>
                <th style="width:${showDetails ? '10%' : '25%'};text-align:center">Qty</th>
                ${showDetails ? '<th style="width:58%">Orders / Customers & Notes</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${d.items.map(item => `
                <tr>
                  <td><strong>${escapeHtml(item.name)}</strong></td>
                  <td style="text-align:center;font-size:15px;font-weight:800">${item.totalQty}</td>
                  ${showDetails ? `
                    <td>
                      ${item.lines.map(l => {
                        const notes = [l.customizations, l.itemComment, l.orderNote].filter(Boolean).join(' • ');
                        return `<div class="line-row"><strong>${l.qty}x</strong> #${escapeHtml(String(l.orderId))} — ${escapeHtml(l.customerName)}${l.scheduledTimeLabel ? ` (${escapeHtml(l.scheduledTimeLabel)})` : ''}${notes ? ` <span class="note">[${escapeHtml(notes)}]</span>` : ''}</div>`;
                      }).join('')}
                    </td>
                  ` : ''}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `).join('');
    }

    win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #111827; font-size: 12px; line-height: 1.4; margin: 0; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111827; padding-bottom: 10px; margin-bottom: 16px; }
    .header h1 { margin: 0; font-size: 18px; }
    .meta { font-size: 11px; color: #4b5563; margin-top: 4px; }
    .summary { display: flex; gap: 16px; font-size: 12px; font-weight: 700; }
    .block { margin-bottom: 16px; page-break-inside: avoid; }
    .block-header { display: flex; justify-content: space-between; align-items: center; background: #f3f4f6; border: 1px solid #d1d5db; border-bottom: none; padding: 7px 10px; }
    .date-header { display: flex; justify-content: space-between; align-items: center; background: #111827; color: #ffffff; padding: 7px 10px; font-weight: 700; font-size: 13px; }
    .item-name { font-size: 14px; font-weight: 800; margin-right: 10px; }
    .sub { font-size: 11px; color: #4b5563; }
    .qty-badge { font-size: 14px; font-weight: 800; padding: 2px 10px; border: 1.5px solid #111827; border-radius: 4px; background: #ffffff; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #d1d5db; padding: 5px 8px; text-align: left; vertical-align: top; }
    th { background: #f9fafb; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #374151; }
    .muted { color: #6b7280; font-size: 10px; }
    .line-row { margin-bottom: 3px; }
    .line-row:last-child { margin-bottom: 0; }
    .note { color: #92400e; font-weight: 600; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(title)}</h1>
      <div class="meta">${escapeHtml(filterSummary)} • Printed ${escapeHtml(generatedAt)} (Beirut)</div>
    </div>
    <div class="summary">
      <span>Orders: ${activeOrders.length}</span>
      <span>Distinct Items: ${aggregatedItems.length}</span>
      <span>Total Units: ${totalUnits}</span>
    </div>
  </div>
  ${bodyHtml || '<p>No items found for the selected orders.</p>'}
  <script>window.onload = function() { window.focus(); window.print(); };</script>
</body>
</html>`);
    win.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-5xl max-h-[90vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/80">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Package size={18} className="text-amber-600" />
              {isPreorderedMode ? 'Pre-Scheduled Orders — Report by Items' : 'Orders Report by Items'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {filterSummary} • <strong>{activeOrders.length}</strong> orders • <strong>{aggregatedItems.length}</strong> distinct items • <strong>{totalUnits}</strong> total units
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={loading || aggregatedItems.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-200 text-xs font-semibold shadow-xs"
            >
              <Download size={14} />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={loading || aggregatedItems.length === 0}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
            >
              <Printer size={14} />
              <span>Print Report</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-slate-200/70 text-slate-500"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* View Controls */}
        <div className="px-5 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setGroupMode('by_item')}
                className={`px-3 py-1 rounded-md font-semibold flex items-center gap-1.5 transition-colors ${
                  groupMode === 'by_item' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Package size={13} />
                <span>By Item</span>
              </button>
              <button
                type="button"
                onClick={() => setGroupMode('by_date')}
                className={`px-3 py-1 rounded-md font-semibold flex items-center gap-1.5 transition-colors ${
                  groupMode === 'by_date' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Calendar size={13} />
                <span>By Date → Item</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSortBy(s => (s === 'qty' ? 'name' : 'qty'))}
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold flex items-center gap-1.5"
            >
              <ArrowUpDown size={13} />
              <span>Sort: {sortBy === 'qty' ? 'Highest Qty' : 'A–Z'}</span>
            </button>
          </div>

          <label className="flex items-center gap-2 text-slate-700 font-medium cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showDetails}
              onChange={(e) => setShowDetails(e.target.checked)}
              className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            <Users size={13} className="text-slate-500" />
            <span>Include Customer &amp; Notes Breakdown</span>
          </label>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/40">
          {loading ? (
            <div className="py-16 text-center text-slate-500 text-sm">Loading order items...</div>
          ) : aggregatedItems.length === 0 ? (
            <div className="py-16 text-center text-slate-500 text-sm">No items found for the current filters.</div>
          ) : groupMode === 'by_item' ? (
            aggregatedItems.map(item => (
              <div key={item.key} className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900 text-sm">{item.name}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {Array.from(item.byDate.entries())
                        .sort((a, b) => a[0].localeCompare(b[0]))
                        .map(([dk, v]) => (
                          <span key={dk} className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                            {v.label}: {v.qty}
                          </span>
                        ))}
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-extrabold">
                    Total Qty: {item.totalQty}
                  </span>
                </div>

                {showDetails && (
                  <div className="divide-y divide-slate-100 text-xs">
                    {item.lines.map((l, idx) => {
                      const notes = [l.customizations, l.itemComment, l.orderNote].filter(Boolean).join(' • ');
                      return (
                        <div key={`${l.orderId}-${idx}`} className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50/60">
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="font-bold text-slate-900 min-w-[36px]">{l.qty}x</span>
                            <span className="text-amber-800 font-semibold min-w-[130px]">
                              {l.scheduledDateLabel}{l.scheduledTimeLabel ? ` • ${l.scheduledTimeLabel}` : ''}
                            </span>
                            <span className="font-mono text-slate-500">#{l.orderId}</span>
                            <span className="font-semibold text-slate-800">{l.customerName}</span>
                            {l.customerPhone && <span className="text-slate-400">{l.customerPhone}</span>}
                          </div>
                          {notes && (
                            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-medium">
                              📝 {notes}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))
          ) : (
            groupedByDate.map(d => (
              <div key={d.dateKey} className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between text-xs font-bold">
                  <span className="flex items-center gap-2 text-sm">
                    <Calendar size={14} className="text-amber-400" />
                    {d.dateLabel}
                  </span>
                  <span>
                    {d.ordersCount} order{d.ordersCount === 1 ? '' : 's'} • {d.totalUnits} items
                  </span>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {d.items.map(item => (
                    <div key={item.key} className="px-4 py-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 text-sm">{item.name}</span>
                        <span className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-950 font-extrabold">
                          {item.totalQty}x
                        </span>
                      </div>
                      {showDetails && (
                        <div className="mt-1.5 pl-3 border-l-2 border-slate-200 space-y-1">
                          {item.lines.map((l, idx) => {
                            const notes = [l.customizations, l.itemComment, l.orderNote].filter(Boolean).join(' • ');
                            return (
                              <div key={`${l.orderId}-${idx}`} className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                                <span className="font-bold text-slate-800">{l.qty}x</span>
                                <span className="font-mono">#{l.orderId}</span>
                                <span className="font-semibold text-slate-800">{l.customerName}</span>
                                {l.scheduledTimeLabel && <span className="text-slate-500">({l.scheduledTimeLabel})</span>}
                                {notes && <span className="text-amber-800 font-medium">📝 {notes}</span>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
