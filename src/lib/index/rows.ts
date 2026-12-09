import { sortNewest, type IndexRow, type InvoiceMeta } from '@/lib/invoice/derive';
import { DEFAULT_SETTINGS, type Settings } from '@/lib/invoice/types';

export const INDEX_HEADER = ['fileId', 'title', 'modifiedTime', 'number', 'client', 'issueDate', 'currency', 'total', 'meta', 'invoice'];

export function rowToValues(r: IndexRow): (string | number)[] {
  return [
    r.fileId, r.title, r.modifiedTime, r.invoice.number ?? '', r.invoice.clientName, r.invoice.issueDate ?? '',
    r.invoice.currency, r.invoice.total ?? '', JSON.stringify(r.meta), JSON.stringify(r.invoice),
  ];
}

export function valuesToRow(v: unknown[]): IndexRow | null {
  try {
    const s = v.map((x) => String(x ?? ''));
    if (!s[0] || !s[9]) return null;
    return { fileId: s[0], title: s[1], modifiedTime: s[2], meta: JSON.parse(s[8] || '{}'), invoice: JSON.parse(s[9]) };
  } catch {
    return null;
  }
}

/** A non-negative amount; empty → `empty`; unusable → NaN. */
function amount(raw: string | undefined, empty: number): number {
  const t = (raw ?? '').trim();
  if (!t) return empty;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export function settingsFromValues(values: unknown[][]): Settings {
  const m = new Map(values.map((v) => [String(v[0] ?? ''), String(v[1] ?? '').trim()]));
  const irpfRaw = m.get('irpfRate');
  const irpf = irpfRaw ? Number(irpfRaw) : NaN;
  const orDefault = (key: 'expensesPerYear' | 'socialSecurityMonthly') => {
    const n = amount(m.get(key), DEFAULT_SETTINGS[key]);
    return Number.isNaN(n) ? DEFAULT_SETTINGS[key] : n;
  };
  return {
    irpfRate: Number.isFinite(irpf) ? irpf : DEFAULT_SETTINGS.irpfRate,
    defaultTerms: m.get('defaultTerms') || DEFAULT_SETTINGS.defaultTerms,
    expensesPerYear: orDefault('expensesPerYear'),
    socialSecurityMonthly: orDefault('socialSecurityMonthly'),
  };
}

export interface SettingsForm {
  irpfPercent: string;
  defaultTerms: string;
  expensesPerYear: string;
  socialSecurityMonthly: string;
}

/** Settings form input (IRPF as a percent, amounts in EUR). Returns null when the input is unusable. */
export function settingsFromForm(f: SettingsForm): Settings | null {
  const raw = f.irpfPercent.trim();
  const pct = raw ? Number(raw) : NaN;
  const terms = f.defaultTerms.trim();
  const expensesPerYear = amount(f.expensesPerYear, 0);
  const socialSecurityMonthly = amount(f.socialSecurityMonthly, 0);
  if (!Number.isFinite(pct) || pct < 0 || pct > 50 || !terms || Number.isNaN(expensesPerYear) || Number.isNaN(socialSecurityMonthly)) return null;
  return { irpfRate: Math.round(pct * 1e4) / 1e6, defaultTerms: terms, expensesPerYear, socialSecurityMonthly };
}

export function settingsToValues(s: Settings): string[][] {
  return [
    ['irpfRate', String(s.irpfRate)],
    ['defaultTerms', s.defaultTerms],
    ['expensesPerYear', String(s.expensesPerYear)],
    ['socialSecurityMonthly', String(s.socialSecurityMonthly)],
  ];
}

export interface DriveInvoiceFile {
  id: string;
  name: string;
  modifiedTime: string;
  appProperties: Record<string, string>;
}

export function metaFromAppProperties(p: Record<string, string> | undefined | null): InvoiceMeta {
  const meta: InvoiceMeta = {};
  if (p?.country && /^[A-Z]{2}$/.test(p.country)) meta.country = p.country;
  if (p?.serviceType === 'teaching' || p?.serviceType === 'other') meta.serviceType = p.serviceType;
  return meta;
}

export function diffFiles(files: DriveInvoiceFile[], rows: IndexRow[], full: boolean) {
  const byId = new Map(rows.map((r) => [r.fileId, r]));
  const kept: IndexRow[] = [];
  const toParse: DriveInvoiceFile[] = [];
  for (const f of files) {
    const existing = full ? undefined : byId.get(f.id);
    if (existing && existing.modifiedTime === f.modifiedTime) kept.push(existing);
    else toParse.push(f);
  }
  return { toParse, kept, changed: toParse.length > 0 || kept.length !== rows.length };
}

export interface ParseResult {
  file: DriveInvoiceFile;
  row: IndexRow | null; // null = the sheet could not be read
}

/**
 * Combine unchanged rows with fresh parse results. A sheet that could not be read keeps its previous
 * row (with its old modifiedTime, so the next sync retries it) and is reported in `failed` —
 * the index never shrinks because of a read error.
 */
export function mergeSync(existing: IndexRow[], kept: IndexRow[], results: ParseResult[]): { rows: IndexRow[]; failed: string[] } {
  const previous = new Map(existing.map((r) => [r.fileId, r]));
  const rows = [...kept];
  const failed: string[] = [];
  for (const { file, row } of results) {
    if (row) {
      rows.push(row);
      continue;
    }
    failed.push(file.id);
    const prev = previous.get(file.id);
    if (prev) rows.push(prev);
  }
  return { rows: sortNewest(rows), failed };
}

export function upsertRow(rows: IndexRow[], row: IndexRow): IndexRow[] {
  return sortNewest([...rows.filter((r) => r.fileId !== row.fileId), row]);
}
