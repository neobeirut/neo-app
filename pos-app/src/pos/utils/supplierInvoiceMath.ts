export type DiscountMode = '%' | 'amount';

export interface LineCalcInput {
  quantity: number | string;
  unitPrice: number | string;
  discountMode?: DiscountMode;
  discountValue?: number | string;
  taxRate?: number | string;
}

export interface LineCalcResult {
  grossLine: number;
  discountAmount: number;
  discountRate: number;
  lineNet: number;
  vatAmount: number;
  lineTotalWithVat: number;
}

/**
 * Forward line calculation:
 *   grossLine = qty * unitPrice
 *   lineNet = grossLine - discountAmount  (excl. VAT)
 *   vatAmount = lineNet * (taxRate / 100)
 *   lineTotalWithVat = lineNet + vatAmount
 */
export function calculateLineForward(input: LineCalcInput): LineCalcResult {
  const qty = Math.max(0, Number(input.quantity) || 0);
  const price = Math.max(0, Number(input.unitPrice) || 0);
  const grossLine = qty * price;

  const mode: DiscountMode = input.discountMode === 'amount' ? 'amount' : '%';
  const rawDisc = Math.max(0, Number(input.discountValue) || 0);

  let discountAmount = 0;
  let discountRate = 0;

  if (mode === '%') {
    discountRate = Math.min(100, rawDisc);
    discountAmount = grossLine * (discountRate / 100);
  } else {
    discountAmount = Math.min(grossLine, rawDisc);
    discountRate = grossLine > 0 ? (discountAmount / grossLine) * 100 : 0;
  }

  const lineNet = Math.max(0, grossLine - discountAmount);
  const vatRate = Math.max(0, Number(input.taxRate) || 0);
  const vatAmount = lineNet * (vatRate / 100);
  const lineTotalWithVat = lineNet + vatAmount;

  return {
    grossLine: Number(grossLine.toFixed(4)),
    discountAmount: Number(discountAmount.toFixed(4)),
    discountRate: Number(discountRate.toFixed(6)),
    lineNet: Number(lineNet.toFixed(4)),
    vatAmount: Number(vatAmount.toFixed(4)),
    lineTotalWithVat: Number(lineTotalWithVat.toFixed(4))
  };
}

export interface ReverseLineCalcInput {
  totalWithVat: number | string;
  quantity: number | string;
  discountMode?: DiscountMode;
  discountValue?: number | string;
  taxRate?: number | string;
}

export interface ReverseLineCalcResult {
  unitPrice: number;
  lineNet: number;
  vatAmount: number;
  discountAmount: number;
  discountRate: number;
  lineTotalWithVat: number;
}

/**
 * Reverse line calculation from product total (incl. VAT):
 *   lineNet = totalWithVat / (1 + taxRate / 100)
 *   If % discount D: unitPrice = lineNet / (qty * (1 - D / 100))
 *   If fixed discount A: unitPrice = (lineNet + A) / qty
 */
export function calculateUnitPriceFromTotal(input: ReverseLineCalcInput): ReverseLineCalcResult {
  const totalWithVat = Math.max(0, Number(input.totalWithVat) || 0);
  const qty = Math.max(0, Number(input.quantity) || 0);
  const vatRate = Math.max(0, Number(input.taxRate) || 0);
  const vatFactor = 1 + vatRate / 100;

  const lineNet = vatFactor > 0 ? totalWithVat / vatFactor : totalWithVat;
  const vatAmount = totalWithVat - lineNet;

  const mode: DiscountMode = input.discountMode === 'amount' ? 'amount' : '%';
  const rawDisc = Math.max(0, Number(input.discountValue) || 0);

  if (qty <= 0) {
    return {
      unitPrice: 0,
      lineNet: 0,
      vatAmount: 0,
      discountAmount: 0,
      discountRate: mode === '%' ? Math.min(100, rawDisc) : 0,
      lineTotalWithVat: Number(totalWithVat.toFixed(4))
    };
  }

  let unitPrice = 0;
  let discountAmount = 0;
  let discountRate = 0;

  if (mode === '%') {
    discountRate = Math.min(100, rawDisc);
    const discFactor = 1 - discountRate / 100;
    if (discFactor > 0) {
      unitPrice = lineNet / (qty * discFactor);
      const grossLine = qty * unitPrice;
      discountAmount = grossLine * (discountRate / 100);
    }
  } else {
    discountAmount = rawDisc;
    const grossLine = lineNet + discountAmount;
    unitPrice = grossLine / qty;
    discountRate = grossLine > 0 ? (discountAmount / grossLine) * 100 : 0;
  }

  return {
    unitPrice: Number(unitPrice.toFixed(4)),
    lineNet: Number(lineNet.toFixed(4)),
    vatAmount: Number(vatAmount.toFixed(4)),
    discountAmount: Number(discountAmount.toFixed(4)),
    discountRate: Number(discountRate.toFixed(6)),
    lineTotalWithVat: Number(totalWithVat.toFixed(4))
  };
}

export interface InvoiceTotalsInput {
  subtotal: number;
  vatTotal: number;
  discountMode?: DiscountMode;
  discountValue?: number | string;
}

export interface InvoiceTotalsResult {
  subtotal: number;
  vatTotal: number;
  totalBeforeDiscount: number;
  discountAmount: number;
  discountPercent: number;
  grandTotal: number;
}

/**
 * Invoice-level totals calculation matching post_pos_supplier_invoice:
 *   totalBeforeDiscount = subtotal + vatTotal
 *   grandTotal = max(0, totalBeforeDiscount - discountAmount)
 */
export function calculateInvoiceTotals(input: InvoiceTotalsInput): InvoiceTotalsResult {
  const subtotal = Math.max(0, Number(input.subtotal) || 0);
  const vatTotal = Math.max(0, Number(input.vatTotal) || 0);
  const totalBeforeDiscount = subtotal + vatTotal;

  const mode: DiscountMode = input.discountMode === 'amount' ? 'amount' : '%';
  const rawDisc = Math.max(0, Number(input.discountValue) || 0);

  let discountAmount = 0;
  let discountPercent = 0;

  if (mode === '%') {
    discountPercent = Math.min(100, rawDisc);
    discountAmount = totalBeforeDiscount * (discountPercent / 100);
  } else {
    discountAmount = Math.min(totalBeforeDiscount, rawDisc);
    discountPercent = totalBeforeDiscount > 0 ? (discountAmount / totalBeforeDiscount) * 100 : 0;
  }

  const grandTotal = Math.max(0, totalBeforeDiscount - discountAmount);

  return {
    subtotal: Number(subtotal.toFixed(4)),
    vatTotal: Number(vatTotal.toFixed(4)),
    totalBeforeDiscount: Number(totalBeforeDiscount.toFixed(4)),
    discountAmount: Number(discountAmount.toFixed(4)),
    discountPercent: Number(discountPercent.toFixed(4)),
    grandTotal: Number(grandTotal.toFixed(4))
  };
}
