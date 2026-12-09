# Estimated tax and net revenue on the dashboard — design

## Intent

Yann is a freelancer (autónomo) in Barcelona. He wants a rough idea of his **yearly net revenue**: what is left of
what he invoiced once Social Security and income tax are paid. The dashboard gets two new figures: the estimated
tax for the year and the revenue after tax.

## Goals

- Estimate, per calendar year, Social Security (RETA cuota) + IRPF (income tax) on the year's invoices.
- Show **Est. tax {year}** (with the Social Security / IRPF split) and **Net revenue {year}** on the dashboard.
- Add the same figures to the Claude finance snapshot (`src/lib/advisor/snapshot.ts`).

## Non-goals

- Tracking individual business expenses. One yearly figure stands in for them.
- Projecting the current year to December. The figures cover what has been invoiced so far.
- Family situation, other income, pension plans, regional deductions beyond the personal minimum.
- Replacing the quarterly Modelo 303/130 figures, which stay as they are.

## Anti-goals

- Looking more precise than it is: the card must read as an estimate ("est.", "so far" for the running year).
- Counting VAT as revenue or as tax. VAT passes through and stays out of both figures.

## Approaches

- **A. The app calculates everything**: the RETA bracket table plus the IRPF scales. No input, but two tables to
  update each year, and the cuota assumes the year-end regularización has happened.
- **B. Monthly cuota in Settings, the app calculates IRPF** ← **picked**. The Social Security figure is exactly what
  he pays (tarifa plana or a base he chose are handled for free), and there is only one table to keep up to date.
- **C. A flat rate in Settings**: trivial to build, but it isn't a calculation, so it doesn't meet the request.

## Decided

- **Settings**: two new fields, *Business expenses per year* (default €2,000) and *Social Security cuota per month*
  (EUR). They are stored with the existing settings (same place as the IRPF rate).
- **Revenue**: Σ invoice subtotals (no VAT) for invoices dated in the year, in EUR at each invoice month's rate,
  the same as the existing tax sums in `src/lib/dashboard/tax.ts`.
- **Calculation**, per calendar year, all in EUR:
  1. months = 12 for a past year, the months elapsed so far for the current year.
  2. Social Security = cuota × months. Expenses = yearly expenses × months / 12.
  3. Net activity income = revenue − Social Security − expenses; then minus 7% for gastos de difícil
     justificación (capped at €2,000/year).
  4. IRPF = state scale + Catalonia scale applied to that base, minus the same scales applied to the personal minimum
     (€5,550), floored at 0.
  5. Tax = Social Security + IRPF. **Net revenue = revenue − tax.**
- Withholding (IRPF withheld by Spanish clients, tax withheld abroad) is an advance payment of that IRPF, not an
  extra cost, so it does not change the totals.
- **Dashboard**: two `Stat` cards in the existing grid. In the "Last 12 months" view they show the current calendar
  year (`taxYearOf`). The current year is labeled "so far". Displayed in the selected currency (€/¥).
- Pure calculation in `src/lib/dashboard/tax.ts` (or a sibling file), unit-tested like `dashboardTax.test.ts`.

## Builder's calls (Claude's, open to correction)

- Net revenue does **not** subtract the expenses figure. It is "revenue after tax", as asked; the expenses figure
  only lowers the tax base.
- The IRPF scale figures (state + Catalonia, the year's values) must be checked against official sources when
  implementing. Only one scale is kept (the current one) and applied to every year.
- The small-income reduction for activity income (art. 32.2 LIRPF) is left out, because at freelance income levels it
  is usually zero.
