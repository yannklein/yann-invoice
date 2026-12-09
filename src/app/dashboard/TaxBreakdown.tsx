import Link from 'next/link';
import type { ReactNode } from 'react';
import type { YearEstimate } from '@/lib/dashboard/netRevenue';

type Row = { label: ReactNode; amount: number; sign?: '−' | '+'; total?: boolean };

function Rows({ rows, fmt }: { rows: Row[]; fmt: (eur: number) => string }) {
  return (
    <dl className="text-sm tabular-nums">
      {rows.map((r, i) => (
        <div key={i} className={`flex justify-between gap-4 py-1 ${r.total ? 'border-t border-foreground/15 font-semibold' : 'text-foreground/70'}`}>
          <dt>{r.total ? '= ' : r.sign ? `${r.sign} ` : ''}{r.label}</dt>
          <dd>{fmt(r.amount)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Revenue → taxable income → IRPF and Social Security → what is already paid → what is left for the annual return. */
export function TaxBreakdown({ e, cuotaSet, fmt }: { e: YearEstimate; cuotaSet: boolean; fmt: (eur: number) => string }) {
  const quarters = e.modelo130.map((x, i) => `Q${i + 1} ${fmt(x)}`).join(' · ');
  const refund = e.leftToPay < 0;
  return (
    <div className="grid gap-6 md:grid-cols-3">
      <div>
        <h3 className="mb-2 text-xs font-semibold tracking-[0.12em] text-foreground/40 uppercase">Taxable income</h3>
        <Rows
          fmt={fmt}
          rows={[
            { label: 'Revenue (subtotals, no VAT)', amount: e.revenue },
            { label: cuotaSet ? `Social Security (${e.months} months)` : <>Social Security · <Link className="underline" href="/settings">set your cuota</Link></>, amount: e.socialSecurity, sign: '−' },
            { label: 'Business expenses', amount: e.expenses, sign: '−' },
            { label: '7% hard-to-justify allowance', amount: e.allowance, sign: '−' },
            { label: 'Taxable income', amount: e.taxBase, total: true },
          ]}
        />
      </div>
      <div>
        <h3 className="mb-2 text-xs font-semibold tracking-[0.12em] text-foreground/40 uppercase">Tax</h3>
        <Rows
          fmt={fmt}
          rows={[
            { label: 'IRPF · state scale', amount: e.irpfState },
            { label: 'IRPF · Catalonia scale', amount: e.irpfCatalonia, sign: '+' },
            { label: 'IRPF for the year', amount: e.irpf, total: true },
            { label: 'Social Security', amount: e.socialSecurity, sign: '+' },
            { label: 'Est. tax', amount: e.tax, total: true },
          ]}
        />
      </div>
      <div>
        <h3 className="mb-2 text-xs font-semibold tracking-[0.12em] text-foreground/40 uppercase">IRPF already paid</h3>
        <Rows
          fmt={fmt}
          rows={[
            { label: 'IRPF for the year', amount: e.irpf },
            { label: 'Withheld by Spanish clients', amount: e.withheld, sign: '−' },
            { label: 'Withheld abroad', amount: e.withheldAbroad, sign: '−' },
            { label: 'Modelo 130 (estimated)', amount: e.modelo130Total, sign: '−' },
            { label: refund ? 'Refund expected in the renta' : 'Left for the June renta', amount: Math.abs(e.leftToPay), total: true },
          ]}
        />
        {quarters && <p className="mt-2 text-xs text-foreground/40">Modelo 130 at 20% of net income so far: {quarters}</p>}
      </div>
    </div>
  );
}
