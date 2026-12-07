/** ₹1,40,00,000 — full Indian grouping. */
export const inr = (n: number) => (n < 0 ? '− ' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');

/** ₹1.40 Cr / ₹21.4 L / ₹18,600 — for tight spaces and chart axes. */
export const inrShort = (n: number) => {
  const a = Math.abs(n);
  const sign = n < 0 ? '− ' : '';
  if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(1)} L`;
  return inr(n);
};

const toDate = (iso: string) => new Date(iso + 'T00:00:00Z');
export const fmtDate = (iso: string) =>
  toDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const fmtDay = (iso: string) =>
  `${toDate(iso).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}, ${fmtDate(iso)}`;
export const addDays = (iso: string, n: number) => {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (from: string, to: string) => Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86400000);

/** Financial year runs 1 Apr to 31 Mar. Q1 = Apr-Jun … Q4 = Jan-Mar. */
export const quarterOf = (iso: string): 1 | 2 | 3 | 4 => {
  const m = +iso.slice(5, 7);
  return m >= 4 && m <= 6 ? 1 : m >= 7 && m <= 9 ? 2 : m >= 10 ? 3 : 4;
};
export const fyOf = (iso: string) => {
  const y = +iso.slice(0, 4);
  const start = +iso.slice(5, 7) >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
};
export const fyStart = (fy: string) => `${fy.slice(0, 4)}-04-01`;
/** First day of the quarter after the one `iso` falls in. */
export const nextQuarterStart = (iso: string) => {
  const y = +iso.slice(0, 4);
  const q = quarterOf(iso);
  if (q === 1) return `${y}-07-01`;
  if (q === 2) return `${y}-10-01`;
  if (q === 3) return `${y + 1}-01-01`;
  return `${y}-04-01`;
};
export const MONTHS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];
/** 0 = April … 11 = March. */
export const fyMonthIndex = (iso: string) => (+iso.slice(5, 7) + 8) % 12;
export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const blob = new Blob(['﻿' + rows.map(r => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
