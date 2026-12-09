# Estimated tax and net revenue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Estimate the year's Social Security + IRPF from the invoices and show "Est. tax" and "Net revenue" on the dashboard and in the Claude snapshot.

**Architecture:** Two new settings (expenses per year, monthly cuota) are stored in the Index sheet's Settings tab. A pure function in `src/lib/dashboard/netRevenue.ts` computes the year's estimate from the existing tax sums (`taxQuarters`). The dashboard and the snapshot render it.

**Tech Stack:** Next.js (app router, server components), TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-09-net-revenue-design.md`

## Global Constraints

- All money is in EUR internally, rounded with `roundMoney(x, 'EUR')`. The dashboard converts with `convert(eur, 'EUR', ccy, now, fx)`.
- State scale (upper bound → rate): 12,450 → 9.5%, 20,200 → 12%, 35,200 → 15%, 60,000 → 18.5%, 300,000 → 22.5%, above → 24.5%.
- Catalonia scale (DL 5/2025, valid 2025–2026): 12,500 → 9.5%, 22,000 → 12.5%, 33,000 → 16%, 53,000 → 19%, 90,000 → 21.5%, 120,000 → 23.5%, 175,000 → 24.5%, above → 25.5%.
- Personal minimum 5,550 €. IRPF = Σ over both scales of (scale(base) − scale(5,550)), floored at 0.
- Gastos de difícil justificación: 7% of (revenue − SS − expenses), capped at 2,000 €/year, not applied when that figure is ≤ 0.
- Net revenue = revenue − (SS + IRPF). Expenses are **not** subtracted.
- Default settings: `expensesPerYear: 2000`, `socialSecurityMonthly: 0`.

## Review Focus

- Cuota not set (0): the card still works and says "set your cuota in Settings" instead of silently showing no Social Security.
- Revenue below the cost base (an early January): the taxable base is negative, so IRPF is 0, never negative.
- Old Settings sheets with only the 2 original keys: the new fields fall back to their defaults.
- The current year is labeled "so far", and the months and prorated expenses use the months elapsed (e.g. 3 in March).
- The ¥ view: the figures are converted, not shown as EUR numbers with a ¥ sign.

---

### Task 1: Settings fields

**Files:**
- Modify: `src/lib/invoice/types.ts` (Settings, DEFAULT_SETTINGS)
- Modify: `src/lib/index/rows.ts` (settingsFromValues, settingsFromForm, settingsToValues)
- Modify: `src/lib/index/store.ts:39` (range `Settings!A2:B5`), `src/lib/setup.ts:60` (range `Settings!A1:B5`)
- Modify: `src/app/settings/actions.ts`, `src/app/settings/page.tsx`
- Modify tests that build a `Settings` literal: `tests/advisorSnapshot.test.ts:36`, `tests/mcpServer.test.ts:9` (spread `DEFAULT_SETTINGS`)
- Test: `tests/rows.test.ts`

**Interfaces:**
- Produces: `Settings { irpfRate: number; defaultTerms: string; expensesPerYear: number; socialSecurityMonthly: number }` (EUR amounts).
- Produces: `settingsFromForm(f: { irpfPercent: string; defaultTerms: string; expensesPerYear: string; socialSecurityMonthly: string }): Settings | null`. The two new amounts must be finite and ≥ 0. Empty means 0.

- [ ] **Step 1: Update the tests in `tests/rows.test.ts`.** `settingsFromValues` reads `expensesPerYear`/`socialSecurityMonthly` and defaults to 2000/0 when they are missing; the round trip through `settingsToValues` keeps all 4 fields; `settingsFromForm({ irpfPercent: '7', defaultTerms: 'X', expensesPerYear: '2000', socialSecurityMonthly: '310.5' })` → `{ irpfRate: 0.07, defaultTerms: 'X', expensesPerYear: 2000, socialSecurityMonthly: 310.5 }`; `expensesPerYear: '-1'` → null; `socialSecurityMonthly: ''` → 0.
- [ ] **Step 2:** `npx vitest run tests/rows.test.ts` → FAIL.
- [ ] **Step 3: Implement it.** Settings page: two new number inputs, "Business expenses per year (€)" and "Social Security cuota per month (€)". The action passes all 4 form fields.
- [ ] **Step 4:** `npx vitest run && npx tsc --noEmit` → all pass, no type errors.
- [ ] **Step 5: Commit** `feat(settings): yearly business expenses and monthly Social Security cuota`.

### Task 2: Yearly estimate

**Files:**
- Create: `src/lib/dashboard/netRevenue.ts`
- Test: `tests/dashboardNetRevenue.test.ts`

**Interfaces:**
- Consumes: `taxQuarters(rows, year, today, fx).total.base` from `src/lib/dashboard/tax.ts`; `Settings` from Task 1.
- Produces:
  - `irpfOn(base: number): number`: state + Catalonia minus the personal minimum, ≥ 0.
  - `estimateYear(rows: IndexRow[], year: number, today: string, fx: Fx, s: Settings): YearEstimate`
  - `interface YearEstimate { year: number; months: number; partial: boolean; revenue: number; socialSecurity: number; expenses: number; taxBase: number; irpf: number; tax: number; net: number }`
  - `months` = 12 for a past year, the month number of `today` for the current year, 0 for a future year; `partial` = months < 12. SS = cuota × months, expenses = expensesPerYear × months / 12.

- [ ] **Step 1: Write the tests.**
  - `irpfOn(32400)` → 6927.25 (state 3415.50 + Catalonia 3511.75); `irpfOn(5000)` → 0; `irpfOn(-100)` → 0; `irpfOn(5580)` → 5.70.
  - `estimateYear` with one 2025 invoice of 40,000 EUR (fixture `inv` from `tests/fixtures/dashboard.ts`), today `2026-12-09`, settings cuota 300 and expenses 2000 → `{ year: 2025, months: 12, partial: false, revenue: 40000, socialSecurity: 3600, expenses: 2000, taxBase: 32400, irpf: 6927.25, tax: 10527.25, net: 29472.75 }`.
  - Current year with today `2026-03-15` → months 3, partial true, SS = 3 × cuota, expenses = 500.
  - Revenue 0 with a cuota → irpf 0, net = −SS.
- [ ] **Step 2:** `npx vitest run tests/dashboardNetRevenue.test.ts` → FAIL.
- [ ] **Step 3: Implement it.** Each scale is a list of `[upTo, rate]` brackets; `scale(x)` sums the slices.
- [ ] **Step 4:** Run again → PASS.
- [ ] **Step 5: Commit** `feat(tax): estimate yearly Social Security, IRPF and net revenue`.

### Task 3: Dashboard and snapshot

**Files:**
- Modify: `src/app/dashboard/page.tsx` (read settings with `readSettings(g.sheets, ids.indexId)`, two Stat cards, grid `md:grid-cols-4`)
- Modify: `src/lib/advisor/snapshot.ts` (`renderTaxSection`: one line per year, current and previous)
- Test: `tests/advisorSnapshot.test.ts`

**Interfaces:**
- Consumes: `estimateYear`, `taxYearOf(period, now)` from `src/lib/dashboard/period.ts`.

- [ ] **Step 1: Write the test.** The snapshot's tax section contains `Estimated net revenue` with the revenue, SS, IRPF and net for the current year, and states that the cuota and expenses come from Settings and that it is an estimate.
- [ ] **Step 2:** Run it → FAIL.
- [ ] **Step 3: Implement it.** Cards:
  - **"Est. tax {year}"**: value = tax. Sub = `SS {x} · IRPF {y}`, plus ` so far` when partial; when the cuota is 0, sub = a link to `/settings` reading "set your cuota".
  - **"Net revenue {year}"**: value = net, good when > 0. Sub = `{pct}% of revenue kept` (plus ` so far`).
- [ ] **Step 4:** `npx vitest run && npx tsc --noEmit && npm run lint` → clean.
- [ ] **Step 5: Commit** `feat(dashboard): estimated tax and net revenue cards`.
