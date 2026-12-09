import type { IndexRow } from '@/lib/invoice/derive';
import { roundMoney } from '@/lib/invoice/totals';
import type { Settings } from '@/lib/invoice/types';
import type { Fx } from './convert';
import { taxQuarters } from './tax';

/** [upper bound of the bracket, rate]. The last bracket is open-ended. */
type Scale = [number, number][];

/** IRPF state scale (LIRPF art. 63), unchanged in 2026. */
const STATE: Scale = [[12450, 0.095], [20200, 0.12], [35200, 0.15], [60000, 0.185], [300000, 0.225], [Infinity, 0.245]];
/** Catalonia's regional scale (DL 5/2025, from 2025). */
const CATALONIA: Scale = [[12500, 0.095], [22000, 0.125], [33000, 0.16], [53000, 0.19], [90000, 0.215], [120000, 0.235], [175000, 0.245], [Infinity, 0.255]];
const PERSONAL_MINIMUM = 5550;
/** Gastos de difícil justificación (estimación directa simplificada): 7% of net income, at most 2,000 € a year. */
const HARD_TO_JUSTIFY = { rate: 0.07, cap: 2000 };

function onScale(scale: Scale, x: number): number {
  let tax = 0, from = 0;
  for (const [upTo, rate] of scale) {
    if (x <= from) break;
    tax += (Math.min(x, upTo) - from) * rate;
    from = upTo;
  }
  return tax;
}

/** Yearly IRPF (state + Catalonia) on a taxable base, after the personal minimum. Never negative. */
export function irpfOn(base: number): number {
  const part = (s: Scale) => Math.max(0, onScale(s, base) - onScale(s, PERSONAL_MINIMUM));
  return roundMoney(part(STATE) + part(CATALONIA), 'EUR');
}

/** All in EUR. */
export interface YearEstimate {
  year: number;
  months: number; // months of the year counted (12, or elapsed so far)
  partial: boolean;
  revenue: number; // invoice subtotals, no VAT
  socialSecurity: number;
  expenses: number;
  taxBase: number;
  irpf: number;
  tax: number; // socialSecurity + irpf
  net: number; // revenue − tax
}

/** A rough estimate of the year's Social Security and IRPF for an autónomo in Catalonia, from the year's invoices. */
export function estimateYear(rows: IndexRow[], year: number, today: string, fx: Fx, s: Settings): YearEstimate {
  const thisYear = Number(today.slice(0, 4));
  const months = year < thisYear ? 12 : year === thisYear ? Number(today.slice(5, 7)) : 0;
  const r = (x: number) => roundMoney(x, 'EUR');
  const revenue = taxQuarters(rows, year, today, fx).total.base;
  const socialSecurity = r(s.socialSecurityMonthly * months);
  const expenses = r((s.expensesPerYear * months) / 12);
  const net = revenue - socialSecurity - expenses;
  const allowance = net > 0 ? Math.min(net * HARD_TO_JUSTIFY.rate, HARD_TO_JUSTIFY.cap) : 0;
  const taxBase = r(net - allowance);
  const irpf = irpfOn(taxBase);
  const tax = r(socialSecurity + irpf);
  return { year, months, partial: months < 12, revenue, socialSecurity, expenses, taxBase, irpf, tax, net: r(revenue - tax) };
}
