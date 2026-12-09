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

/** Yearly IRPF on a taxable base, after the personal minimum, split by scale. Never negative. */
export function irpfParts(base: number): { state: number; catalonia: number } {
  const part = (sc: Scale) => roundMoney(Math.max(0, onScale(sc, base) - onScale(sc, PERSONAL_MINIMUM)), 'EUR');
  return { state: part(STATE), catalonia: part(CATALONIA) };
}

/** Yearly IRPF (state + Catalonia) on a taxable base, after the personal minimum. Never negative. */
export function irpfOn(base: number): number {
  const { state, catalonia } = irpfParts(base);
  return roundMoney(state + catalonia, 'EUR');
}

/** Modelo 130: each quarter pays 20% of the net income since January, minus IRPF withheld by clients and earlier payments. */
const MODELO_130_RATE = 0.2;

/** All in EUR. */
export interface YearEstimate {
  year: number;
  months: number; // months of the year counted (12, or elapsed so far)
  partial: boolean;
  revenue: number; // invoice subtotals, no VAT
  socialSecurity: number;
  expenses: number;
  allowance: number; // 7% hard-to-justify expenses
  taxBase: number;
  irpfState: number;
  irpfCatalonia: number;
  irpf: number;
  tax: number; // socialSecurity + irpf
  net: number; // revenue − tax
  withheld: number; // IRPF withheld by Spanish clients
  withheldAbroad: number; // tax withheld abroad (credited against the IRPF)
  modelo130: number[]; // estimated payment per quarter reached so far
  modelo130Total: number;
  leftToPay: number; // irpf − withholdings − Modelo 130; negative = refund
}

/** Net income and taxable base after `months` months, from revenue so far. */
function base(revenue: number, months: number, s: Settings) {
  const socialSecurity = roundMoney(s.socialSecurityMonthly * months, 'EUR');
  const expenses = roundMoney((s.expensesPerYear * months) / 12, 'EUR');
  const net = revenue - socialSecurity - expenses;
  const allowance = roundMoney(net > 0 ? Math.min(net * HARD_TO_JUSTIFY.rate, HARD_TO_JUSTIFY.cap) : 0, 'EUR');
  return { socialSecurity, expenses, allowance, taxBase: roundMoney(net - allowance, 'EUR') };
}

/** A rough estimate of the year's Social Security and IRPF for an autónomo in Catalonia, from the year's invoices. */
export function estimateYear(rows: IndexRow[], year: number, today: string, fx: Fx, s: Settings): YearEstimate {
  const thisYear = Number(today.slice(0, 4));
  const months = year < thisYear ? 12 : year === thisYear ? Number(today.slice(5, 7)) : 0;
  const r = (x: number) => roundMoney(x, 'EUR');
  const { quarters, total } = taxQuarters(rows, year, today, fx);
  const revenue = total.base;
  const { socialSecurity, expenses, allowance, taxBase } = base(revenue, months, s);
  const { state: irpfState, catalonia: irpfCatalonia } = irpfParts(taxBase);
  const irpf = r(irpfState + irpfCatalonia);
  const tax = r(socialSecurity + irpf);

  const modelo130: number[] = [];
  let cumRevenue = 0, cumWithheld = 0, paid = 0;
  for (const q of quarters.slice(0, Math.ceil(months / 3))) {
    cumRevenue += q.base;
    cumWithheld += q.irpf;
    const due = r(Math.max(0, base(cumRevenue, Math.min(q.q * 3, months), s).taxBase * MODELO_130_RATE - cumWithheld - paid));
    modelo130.push(due);
    paid += due;
  }
  const modelo130Total = r(paid);
  return {
    year, months, partial: months < 12, revenue, socialSecurity, expenses, allowance, taxBase, irpfState, irpfCatalonia, irpf, tax,
    net: r(revenue - tax), withheld: total.irpf, withheldAbroad: total.withholding, modelo130, modelo130Total,
    leftToPay: r(irpf - total.irpf - total.withholding - modelo130Total),
  };
}
