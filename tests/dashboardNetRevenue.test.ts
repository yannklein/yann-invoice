import { describe, expect, it } from 'vitest';
import { estimateYear, irpfOn } from '@/lib/dashboard/netRevenue';
import { DEFAULT_SETTINGS } from '@/lib/invoice/types';
import { FX, inv } from './fixtures/dashboard';

const settings = { ...DEFAULT_SETTINGS, expensesPerYear: 2000, socialSecurityMonthly: 300 };

describe('irpfOn', () => {
  it('applies the state and Catalonia scales above the personal minimum', () => {
    expect(irpfOn(32400)).toBe(6927.25); // state 3415.50 + Catalonia 3511.75
    expect(irpfOn(5580)).toBe(5.7);
  });
  it('is never negative', () => {
    expect(irpfOn(5000)).toBe(0);
    expect(irpfOn(-100)).toBe(0);
  });
});

describe('estimateYear', () => {
  it('estimates a past year in full', () => {
    const rows = [inv('a', { number: '202506001', subtotal: 40000, vatRate: 0.21 })];
    expect(estimateYear(rows, 2025, '2026-12-09', FX, settings)).toEqual({
      year: 2025, months: 12, partial: false, revenue: 40000, socialSecurity: 3600, expenses: 2000,
      taxBase: 32400, irpf: 6927.25, tax: 10527.25, net: 29472.75,
    });
  });
  it('counts only the months elapsed in the current year', () => {
    const rows = [inv('a', { number: '202602001', subtotal: 10000 })];
    const e = estimateYear(rows, 2026, '2026-03-15', FX, settings);
    expect(e).toMatchObject({ months: 3, partial: true, revenue: 10000, socialSecurity: 900, expenses: 500 });
    // 10000 − 900 − 500 = 8600, minus 7% (602) = 7998
    expect(e.taxBase).toBe(7998);
  });
  it('gives no IRPF and a negative net when there is no revenue', () => {
    const e = estimateYear([], 2026, '2026-03-15', FX, settings);
    expect(e).toMatchObject({ revenue: 0, irpf: 0, socialSecurity: 900, tax: 900, net: -900 });
  });
  it('caps the 7% allowance at 2,000 €', () => {
    const rows = [inv('a', { number: '202506001', subtotal: 100000 })];
    const e = estimateYear(rows, 2025, '2026-12-09', FX, { ...settings, socialSecurityMonthly: 0, expensesPerYear: 0 });
    expect(e.taxBase).toBe(98000);
  });
});
