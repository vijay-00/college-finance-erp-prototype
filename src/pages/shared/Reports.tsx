// Reports and exports. Every figure is worked out from the store through the selectors;
// "Export CSV" writes exactly the rows the filters and the search leave on screen.
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  BadgeIndianRupee, BarChart3, CalendarClock, Download, FileBarChart, FileText, Gavel, HandCoins, Hourglass, Landmark, Layers, PieChart,
  ReceiptIndianRupee, Search, ShieldCheck, ShoppingCart, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import { useStore, type State } from '../../lib/store';
import { ROLE_LABEL, EXPENSE_CATEGORIES, type AuditEvent, type Bill, type Fund, type HostelExpense, type Purchase, type Role, type Tender } from '../../lib/types';
import { fundSummary, headName, headRows, isCommitted, lowestBid, monthlyFlow, purchaseQuote, receiptRows, vendorName, type HeadRow, type ReceiptRow } from '../../lib/selectors';
import { BANK_LABEL, FUND_LABEL } from '../../lib/seed';
import { daysBetween, downloadCsv, fmtDate, fyStart, inr, inrShort, pct, quarterOf } from '../../lib/format';
import { Button, Card, CardTitle, DataTable, Empty, HEX, Input, Pill, Progress, Select, Stat, StatusPill, cx, type Column, type Tone } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

type ReportId = 'sanctions' | 'headwise' | 'bve' | 'bills' | 'outstanding' | 'payments' | 'funds' | 'collections' | 'hostelExpenses' | 'purchases' | 'tenders' | 'audit';
interface Entry { id: ReportId; title: string; blurb: string; group: string; icon: LucideIcon; roles: Role[] }

const OFFICE: Role[] = ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL'];
const ACCOUNTS: Role[] = ['ACCOUNTANT', 'PRINCIPAL'];
const CATALOGUE: Entry[] = [
  { id: 'sanctions', title: 'College receipts report', blurb: 'Every receipt of the College account, by receipt head', group: 'Receipts and payments', icon: Landmark, roles: OFFICE },
  { id: 'headwise', title: 'Head-wise budget report', blurb: 'Allocated, paid, committed and available', group: 'Budget', icon: PieChart, roles: OFFICE },
  { id: 'bve', title: 'Budget vs expenditure', blurb: 'Approved budget against money paid, with a chart', group: 'Budget', icon: BarChart3, roles: OFFICE },
  { id: 'bills', title: 'Payments register', blurb: 'Every payment, by status and budget head', group: 'Receipts and payments', icon: FileText, roles: OFFICE },
  { id: 'outstanding', title: 'Outstanding payments', blurb: 'Payments raised but not yet paid', group: 'Receipts and payments', icon: Hourglass, roles: OFFICE },
  { id: 'payments', title: 'Payment report', blurb: 'Payments made, with voucher and bank reference', group: 'Receipts and payments', icon: BadgeIndianRupee, roles: ACCOUNTS },
  { id: 'funds', title: 'General fund summary', blurb: 'College and Hostel accounts, four figures each', group: 'Funds', icon: Wallet, roles: ACCOUNTS },
  { id: 'collections', title: 'Hostel receipts report', blurb: 'Every receipt of the Hostel account, by receipt head', group: 'Hostel', icon: HandCoins, roles: ACCOUNTS },
  { id: 'hostelExpenses', title: 'Hostel payments report', blurb: 'Hostel payments by head and status', group: 'Hostel', icon: ReceiptIndianRupee, roles: ACCOUNTS },
  { id: 'purchases', title: 'Purchase report', blurb: 'Requisitions, quotations and purchase orders', group: 'Procurement', icon: ShoppingCart, roles: OFFICE },
  { id: 'tenders', title: 'Tender report', blurb: 'Tenders, bids received and awards', group: 'Procurement', icon: Gavel, roles: OFFICE },
  { id: 'audit', title: 'Audit trail report', blurb: 'Who did what, and when', group: 'Control', icon: ShieldCheck, roles: ['PRINCIPAL'] },
];

interface Filters { quarter: string; from: string; to: string; status: string; extra: string; head: string; q: string }
const BLANK: Filters = { quarter: 'all', from: '', to: '', status: 'all', extra: 'all', head: 'all', q: '' };
const QUARTERS: [string, string][] = [['1', 'Q1 · Apr to Jun'], ['2', 'Q2 · Jul to Sep'], ['3', 'Q3 · Oct to Dec'], ['4', 'Q4 · Jan to Mar']];

type Kind = 'text' | 'money' | 'date' | 'status' | 'pct' | 'number';
interface RCol<R> { key: string; header: string; kind?: Kind; get: (r: R) => string | number; render?: (r: R) => ReactNode; total?: boolean; strong?: boolean; wide?: boolean; nowrap?: boolean }
interface Tile { label: string; value: ReactNode; sub?: string; tone: Tone; icon: ReactNode; solid?: boolean }
interface SelectSpec { slot: 'status' | 'extra'; label: string; options: string[] }
interface Built<R> {
  rows: R[]; cols: RCol<R>[]; rowKey: (r: R) => string; unit: string;
  filters: { quarter?: boolean; range?: boolean; head?: boolean; selects?: SelectSpec[] };
  tiles: (rows: R[]) => Tile[];
  above?: (rows: R[]) => ReactNode;
  csvHead?: (string | number)[][];
  note?: string;
  empty: string;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyBuilt = Built<any>;
const def = <R,>(b: Built<R>): AnyBuilt => b;

const deskOf = (b: Bill) => (b.status === 'Pending Verification' ? 'Superintendent' : b.status === 'Pending Principal Approval' ? 'Principal' : 'Accountant');

function recordLabel(s: State, a: AuditEvent): string {
  switch (a.entity) {
    case 'Payment': return s.bills.find(x => x.id === a.entityId)?.billNo ?? a.entityId;
    case 'Sanction': return s.sanctions.find(x => x.id === a.entityId)?.refNo ?? a.entityId;
    case 'Budget': return s.budgets.find(x => x.id === a.entityId)?.refNo ?? a.entityId;
    case 'Purchase': return s.purchases.find(x => x.id === a.entityId)?.reqNo ?? a.entityId;
    case 'Tender': return s.tenders.find(x => x.id === a.entityId)?.refNo ?? a.entityId;
    case 'Hostel expense': return s.expenses.find(x => x.id === a.entityId)?.expNo ?? a.entityId;
    case 'Collection': return s.collections.find(x => x.id === a.entityId)?.receiptNo ?? a.entityId;
    case 'Receipt': return s.receipts.find(x => x.id === a.entityId)?.receiptNo ?? a.entityId;
    case 'Receipt head': return s.receiptHeads.find(x => x.id === a.entityId)?.name ?? a.entityId;
    case 'Student': return s.students.find(x => x.id === a.entityId)?.roll ?? a.entityId;
    case 'Document': return s.documents.find(x => x.id === a.entityId)?.name ?? a.entityId;
    case 'Budget head': return s.heads.find(x => x.id === a.entityId)?.name ?? a.entityId;
    case 'Bank statement': return a.entityId === 'COLLEGE' || a.entityId === 'HOSTEL' ? FUND_LABEL[a.entityId as Fund] : 'Statement line';
    default: return a.entityId;
  }
}

/** The four figures of one fund, in the fixed order used across the product. */
function FundPanel({ s, fund }: { s: State; fund: Fund }) {
  const f = fundSummary(s, fund);
  const hostel = fund === 'HOSTEL';
  const figures: [string, number][] = [
    ['Opening balance', f.opening],
    [hostel ? 'Collection' : 'Government sanctioned', f.moneyIn],
    ['Spent', f.spent],
  ];
  return (
    <div className={cx('flex h-full flex-col rounded-tile p-5', hostel ? 'bg-leaf-tint' : 'bg-brand-tint')}>
      <div className="flex items-center gap-3">
        <span className={cx('grid h-10 w-10 flex-none place-items-center rounded-2xl text-white', hostel ? 'bg-leaf' : 'bg-brand')}><Wallet className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0">
          <div className="font-display text-[17px] font-semibold leading-tight">{FUND_LABEL[fund]}</div>
          <div className="text-[12.5px] text-body">{BANK_LABEL[fund]}</div>
        </div>
      </div>
      <dl className="mt-4 space-y-2.5">
        {figures.map(([label, n]) => (
          <div key={label} className="flex items-baseline gap-3">
            <dt className="min-w-0 flex-1 text-[13.5px] text-body">{label}</dt>
            <dd className="num whitespace-nowrap font-display text-[16px] font-semibold">{inr(n)}</dd>
          </div>
        ))}
      </dl>
      <div className={cx('mt-4 flex items-center gap-3 rounded-2xl px-4 py-3 text-white', hostel ? 'bg-leaf' : 'bg-brand')}>
        <span className="min-w-0 flex-1 text-[13.5px] font-semibold">Balance</span>
        <span className="num whitespace-nowrap font-display text-[20px] font-semibold tracking-tight">{inr(f.balance)}</span>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Progress value={f.spentPct} tone={hostel ? 'leaf' : 'brand'} className="!h-2 flex-1 !bg-white" />
        <span className="num text-xs font-semibold text-body">{Math.round(f.spentPct)}% spent</span>
      </div>
    </div>
  );
}

function BudgetChart({ rows }: { rows: HeadRow[] }) {
  if (rows.length === 0) return null;
  const data = rows.map(r => ({ name: r.name, Budget: r.allocated, Expenditure: r.paid }));
  return (
    <div className="mb-5 rounded-tile bg-ground p-4">
      <div className="mb-2 flex flex-wrap items-center gap-4 px-1 text-[13px] font-semibold text-body">
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-brand" />Approved budget</span>
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-coral" />Expenditure (paid)</span>
      </div>
      <div style={{ height: rows.length * 44 + 36 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 0 }} barGap={3} barCategoryGap="24%">
            <CartesianGrid stroke={HEX.grid} horizontal={false} />
            <XAxis type="number" tickFormatter={v => inrShort(Number(v))} tick={{ fontSize: 12, fill: HEX.body }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" width={168} tick={{ fontSize: 12, fill: HEX.body }} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: '#FFFFFF' }} formatter={v => inr(Number(v))} contentStyle={{ border: 'none', borderRadius: 16, background: HEX.ink, color: '#FFFFFF', fontSize: 13 }} itemStyle={{ color: '#FFFFFF' }} labelStyle={{ color: '#FFFFFF', fontWeight: 600 }} />
            <Bar dataKey="Budget" fill={HEX.brand} radius={[0, 8, 8, 0]} maxBarSize={14} />
            <Bar dataKey="Expenditure" fill={HEX.coral} radius={[0, 8, 8, 0]} maxBarSize={14} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function build(id: ReportId, s: State, f: Filters): AnyBuilt {
  const inPeriod = (date: string) => (f.quarter === 'all' || String(quarterOf(date)) === f.quarter) && (!f.from || date >= f.from) && (!f.to || date <= f.to);
  const is = (value: string, chosen: string) => chosen === 'all' || value === chosen;
  const onHead = (headId: string) => f.head === 'all' || headId === f.head;

  switch (id) {
    case 'sanctions': {
      // every receipt of the College account, whatever its head: government grant, bank interest and the heads the Accountant added
      const all = receiptRows(s, 'COLLEGE');
      const rows = all.filter(x => inPeriod(x.date) && is(x.status, f.status) && is(x.headName, f.extra));
      return def<ReceiptRow>({
        rows, rowKey: x => x.key, unit: 'receipts',
        filters: { quarter: true, range: true, selects: [
          { slot: 'status', label: 'Status', options: ['Draft', 'Posted'] },
          { slot: 'extra', label: 'Receipt head', options: s.receiptHeads.filter(h => h.fund === 'COLLEGE').map(h => h.name) },
        ] },
        cols: [
          { key: 'no', header: 'Receipt no', get: x => x.receiptNo, strong: true },
          { key: 'date', header: 'Date', kind: 'date', get: x => x.date },
          { key: 'head', header: 'Receipt head', get: x => x.headName },
          { key: 'from', header: 'Received from', get: x => x.from },
          { key: 'ref', header: 'Reference', get: x => x.refNo },
          { key: 'doc', header: 'Document', get: x => x.document ?? '' },
          { key: 'amount', header: 'Amount', kind: 'money', get: x => x.amount, total: true, strong: true },
          { key: 'status', header: 'Status', kind: 'status', get: x => x.status },
        ],
        tiles: rs => {
          const posted = rs.filter(x => x.status === 'Posted'), drafts = rs.filter(x => x.status === 'Draft');
          const grant = posted.filter(x => x.source === 'sanction');
          return [
            { label: 'Received', value: inr(sum(posted.map(x => x.amount))), sub: 'Recorded in the college account', tone: 'brand', solid: true, icon: <Landmark /> },
            { label: 'Government grant', value: inr(sum(grant.map(x => x.amount))), sub: `${grant.length} sanction ${grant.length === 1 ? 'order' : 'orders'}`, tone: 'leaf', icon: <FileText /> },
            { label: 'All other heads', value: inr(sum(posted.map(x => x.amount)) - sum(grant.map(x => x.amount))), sub: `${posted.length - grant.length} ${posted.length - grant.length === 1 ? 'receipt' : 'receipts'}`, tone: 'sky', icon: <Layers /> },
            { label: 'Drafts not yet recorded', value: inr(sum(drafts.map(x => x.amount))), sub: `${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'}`, tone: 'amber', icon: <Hourglass /> },
          ];
        },
        note: 'A receipt counts as received only after the Accountant records it in the ledger.',
        empty: 'No receipt matches these filters.',
      });
    }

    case 'headwise': {
      const rows = headRows(s).filter(r => f.extra === 'all'
        || (f.extra === 'With an approved budget' && r.allocated > 0)
        || (f.extra === 'More than 75% used' && r.usedPct > 75)
        || (f.extra === 'No approved budget' && r.allocated === 0));
      return def<HeadRow>({
        rows, rowKey: r => r.headId, unit: 'budget heads',
        filters: { selects: [{ slot: 'extra', label: 'Show', options: ['With an approved budget', 'More than 75% used', 'No approved budget'] }] },
        cols: [
          { key: 'code', header: 'Code', get: r => r.code },
          { key: 'name', header: 'Budget head', get: r => r.name, strong: true },
          { key: 'allocated', header: 'Allocated', kind: 'money', get: r => r.allocated, total: true },
          { key: 'paid', header: 'Paid', kind: 'money', get: r => r.paid, total: true },
          { key: 'committed', header: 'Committed', kind: 'money', get: r => r.committed, total: true },
          { key: 'available', header: 'Available', kind: 'money', get: r => r.available, total: true, strong: true },
          { key: 'used', header: 'Utilisation', kind: 'pct', get: r => r.usedPct, render: r => (
            <div className="ml-auto flex min-w-[150px] items-center gap-2.5">
              <Progress value={r.usedPct} tone={r.usedPct > 90 ? 'amber' : 'brand'} className="!h-2 flex-1" />
              <span className="w-10 text-right text-[13px] font-semibold">{Math.round(r.usedPct)}%</span>
            </div>
          ) },
        ],
        tiles: rs => {
          const allocated = sum(rs.map(r => r.allocated)), paid = sum(rs.map(r => r.paid)), committed = sum(rs.map(r => r.committed));
          return [
            { label: 'Allocated', value: inr(allocated), sub: 'Approved budgets only', tone: 'brand', icon: <PieChart /> },
            { label: 'Paid', value: inr(paid), sub: `${pct(paid, allocated)}% of the allocation`, tone: 'leaf', icon: <BadgeIndianRupee /> },
            { label: 'Committed', value: inr(committed), sub: 'Payments in the workflow, not yet paid', tone: 'amber', icon: <Hourglass /> },
            { label: 'Available', value: inr(sum(rs.map(r => r.available))), sub: 'Free to raise new payments', tone: 'brand', solid: true, icon: <Wallet /> },
          ];
        },
        note: 'Committed means payments that are submitted, verified or approved but not yet paid. Available is allocated less paid less committed.',
        empty: 'No budget head matches this view.',
      });
    }

    case 'bve': {
      const rows = headRows(s).filter(r => f.extra === 'all'
        || (f.extra === 'Heads with expenditure' && r.paid > 0)
        || (f.extra === 'Heads with no expenditure' && r.paid === 0));
      return def<HeadRow>({
        rows, rowKey: r => r.headId, unit: 'budget heads',
        filters: { selects: [{ slot: 'extra', label: 'Show', options: ['Heads with expenditure', 'Heads with no expenditure'] }] },
        cols: [
          { key: 'name', header: 'Budget head', get: r => r.name, strong: true },
          { key: 'budget', header: 'Approved budget', kind: 'money', get: r => r.allocated, total: true },
          { key: 'spent', header: 'Expenditure', kind: 'money', get: r => r.paid, total: true },
          { key: 'balance', header: 'Budget not yet spent', kind: 'money', get: r => r.allocated - r.paid, total: true, strong: true },
          { key: 'pct', header: 'Spent', kind: 'pct', get: r => pct(r.paid, r.allocated) },
        ],
        tiles: rs => {
          const budget = sum(rs.map(r => r.allocated)), spent = sum(rs.map(r => r.paid));
          return [
            { label: 'Approved budget', value: inr(budget), sub: `${rs.filter(r => r.allocated > 0).length} heads with a budget`, tone: 'brand', icon: <PieChart /> },
            { label: 'Expenditure', value: inr(spent), sub: 'Payments paid and posted', tone: 'leaf', icon: <BadgeIndianRupee /> },
            { label: 'Budget not yet spent', value: inr(budget - spent), sub: 'Before payments still in the workflow', tone: 'sky', icon: <Wallet /> },
            { label: 'Share of budget spent', value: `${pct(spent, budget)}%`, sub: `As on ${fmtDate(s.today)}`, tone: 'brand', solid: true, icon: <BarChart3 /> },
          ];
        },
        above: rs => <BudgetChart rows={rs} />,
        note: 'Expenditure is money actually paid. A payment counts only when the Accountant pays it.',
        empty: 'No budget head matches this view.',
      });
    }

    case 'bills': {
      const rows = s.bills.filter(b => inPeriod(b.date) && is(b.status, f.status) && onHead(b.headId));
      return def<Bill>({
        rows, rowKey: b => b.id, unit: 'bills',
        filters: { quarter: true, range: true, head: true, selects: [{ slot: 'status', label: 'Status', options: ['Draft', 'Pending Verification', 'Pending Principal Approval', 'Approved', 'Returned', 'Rejected', 'Paid'] }] },
        cols: [
          { key: 'no', header: 'Payment no', get: b => b.billNo, strong: true },
          { key: 'date', header: 'Payment date', kind: 'date', get: b => b.date },
          { key: 'head', header: 'Budget head', get: b => headName(s, b.headId) },
          { key: 'vendor', header: 'Vendor', get: b => b.vendor },
          { key: 'desc', header: 'Description', get: b => b.description, wide: true },
          { key: 'amount', header: 'Amount', kind: 'money', get: b => b.amount, total: true, strong: true },
          { key: 'status', header: 'Status', kind: 'status', get: b => b.status },
        ],
        tiles: rs => {
          const paid = rs.filter(b => b.status === 'Paid'), moving = rs.filter(isCommitted);
          return [
            { label: 'Payments', value: rs.length, sub: 'In this view', tone: 'brand', icon: <FileText /> },
            { label: 'Total value', value: inr(sum(rs.map(b => b.amount))), sub: 'All statuses shown', tone: 'sky', icon: <Layers /> },
            { label: 'Paid', value: inr(sum(paid.map(b => b.amount))), sub: `${paid.length} payments paid`, tone: 'leaf', icon: <BadgeIndianRupee /> },
            { label: 'In the workflow', value: inr(sum(moving.map(b => b.amount))), sub: `${moving.length} payments not yet paid`, tone: 'amber', icon: <Hourglass /> },
          ];
        },
        empty: 'No payment matches these filters.',
      });
    }

    case 'outstanding': {
      const rows = s.bills.filter(b => b.status !== 'Paid' && b.status !== 'Rejected' && is(b.status, f.status) && onHead(b.headId));
      const age = (b: Bill) => Math.max(0, daysBetween(b.date, s.today));
      return def<Bill>({
        rows, rowKey: b => b.id, unit: 'bills',
        filters: { head: true, selects: [{ slot: 'status', label: 'Status', options: ['Draft', 'Pending Verification', 'Pending Principal Approval', 'Approved', 'Returned'] }] },
        cols: [
          { key: 'no', header: 'Payment no', get: b => b.billNo, strong: true },
          { key: 'date', header: 'Payment date', kind: 'date', get: b => b.date },
          { key: 'head', header: 'Budget head', get: b => headName(s, b.headId) },
          { key: 'vendor', header: 'Vendor', get: b => b.vendor },
          { key: 'amount', header: 'Amount', kind: 'money', get: b => b.amount, total: true, strong: true },
          { key: 'status', header: 'Status', kind: 'status', get: b => b.status },
          { key: 'desk', header: 'With', get: deskOf },
          { key: 'age', header: 'Days old', kind: 'number', get: age },
        ],
        tiles: rs => {
          const approved = rs.filter(b => b.status === 'Approved'), waiting = rs.filter(b => b.status === 'Pending Verification' || b.status === 'Pending Principal Approval');
          return [
            { label: 'Outstanding amount', value: inr(sum(rs.map(b => b.amount))), sub: `${rs.length} payments not yet paid`, tone: 'amber', solid: true, icon: <Hourglass /> },
            { label: 'Approved, ready to pay', value: inr(sum(approved.map(b => b.amount))), sub: `${approved.length} with the Accountant`, tone: 'sky', icon: <BadgeIndianRupee /> },
            { label: 'Waiting for a decision', value: inr(sum(waiting.map(b => b.amount))), sub: `${waiting.length} with the Superintendent or Principal`, tone: 'amber', icon: <FileText /> },
            { label: 'Oldest payment', value: rs.length ? `${Math.max(...rs.map(age))} days` : 'None', sub: 'Since the payment date', tone: 'brand', icon: <CalendarClock /> },
          ];
        },
        note: 'Rejected payments are closed and are left out. Payments already made are in the payment report.',
        empty: 'No outstanding payment matches these filters. Every payment in this view is paid.',
      });
    }

    case 'payments': {
      const rows = s.bills.filter(b => b.status === 'Paid' && !!b.payment && inPeriod(b.payment.date) && onHead(b.headId) && is(b.payment.mode, f.extra))
        .sort((a, b) => b.payment!.date.localeCompare(a.payment!.date));
      const modes = [...new Set(s.bills.flatMap(b => (b.payment ? [b.payment.mode] : [])))].sort();
      return def<Bill>({
        rows, rowKey: b => b.id, unit: 'payments',
        filters: { quarter: true, range: true, head: true, selects: [{ slot: 'extra', label: 'Payment mode', options: modes }] },
        cols: [
          { key: 'paid', header: 'Payment date', kind: 'date', get: b => b.payment?.date ?? '' },
          { key: 'voucher', header: 'Voucher no', get: b => b.payment?.voucherNo ?? '', strong: true },
          { key: 'no', header: 'Payment no', get: b => b.billNo, nowrap: true },
          { key: 'vendor', header: 'Paid to', get: b => b.vendor },
          { key: 'head', header: 'Budget head', get: b => headName(s, b.headId) },
          { key: 'mode', header: 'Mode', get: b => b.payment?.mode ?? '' },
          { key: 'ref', header: 'Bank reference', get: b => b.payment?.ref ?? '', nowrap: true },
          { key: 'amount', header: 'Amount', kind: 'money', get: b => b.amount, total: true, strong: true },
        ],
        tiles: rs => [
          { label: 'Total paid', value: inr(sum(rs.map(b => b.amount))), sub: 'From the college account', tone: 'brand', solid: true, icon: <BadgeIndianRupee /> },
          { label: 'Payments', value: rs.length, sub: 'Vouchers posted to the ledger', tone: 'leaf', icon: <FileText /> },
          { label: 'Largest payment', value: inr(rs.length ? Math.max(...rs.map(b => b.amount)) : 0), sub: rs.length ? [...rs].sort((a, b) => b.amount - a.amount)[0].vendor : 'No payments in this view', tone: 'sky', icon: <Layers /> },
          { label: 'Vendors paid', value: new Set(rs.map(b => b.vendor)).size, sub: 'Different payees', tone: 'brand', icon: <Users /> },
        ],
        empty: 'No payment falls in this period.',
      });
    }

    case 'funds': {
      const college = monthlyFlow(s, 'COLLEGE', s.today), hostel = monthlyFlow(s, 'HOSTEL', s.today);
      interface MonthRow { month: string; quarter: string; sanctioned: number; collegeSpent: number; collection: number; hostelSpent: number }
      const rows: MonthRow[] = college.map((c, i) => ({ month: c.month, quarter: String(Math.floor(i / 3) + 1), sanctioned: c.inMonth, collegeSpent: c.outMonth, collection: hostel[i]?.inMonth ?? 0, hostelSpent: hostel[i]?.outMonth ?? 0 }))
        .filter(r => f.quarter === 'all' || r.quarter === f.quarter);
      const c = fundSummary(s, 'COLLEGE'), h = fundSummary(s, 'HOSTEL');
      return def<MonthRow>({
        rows, rowKey: r => r.month, unit: 'months',
        filters: { quarter: true },
        cols: [
          { key: 'month', header: 'Month', get: r => r.month, strong: true },
          { key: 'quarter', header: 'Quarter', get: r => `Q${r.quarter}` },
          { key: 'sanctioned', header: 'College · government sanctioned', kind: 'money', get: r => r.sanctioned, total: true },
          { key: 'collegeSpent', header: 'College · spent', kind: 'money', get: r => r.collegeSpent, total: true },
          { key: 'collection', header: 'Hostel · collection', kind: 'money', get: r => r.collection, total: true },
          { key: 'hostelSpent', header: 'Hostel · spent', kind: 'money', get: r => r.hostelSpent, total: true },
        ],
        tiles: () => [],
        above: () => (
          <div className="mb-5">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <FundPanel s={s} fund="COLLEGE" />
              <FundPanel s={s} fund="HOSTEL" />
            </div>
            <div className="mb-1 mt-6 font-display text-[16px] font-semibold">Month by month</div>
            <div className="text-[13.5px] text-body">Money received into and paid out of each bank account. Opening balances are not repeated here.</div>
          </div>
        ),
        csvHead: [
          ['Account', 'Figure', 'Amount'],
          ['College account', 'Opening balance', c.opening], ['College account', 'Government sanctioned', c.moneyIn], ['College account', 'Spent', c.spent], ['College account', 'Balance', c.balance],
          ['Hostel account', 'Opening balance', h.opening], ['Hostel account', 'Collection', h.moneyIn], ['Hostel account', 'Spent', h.spent], ['Hostel account', 'Balance', h.balance],
        ],
        note: 'The four figures are for the financial year to date, taken from each account\'s bank ledger. The quarter filter applies to the month-by-month table.',
        empty: 'No month falls in this quarter yet.',
      });
    }

    case 'collections': {
      // every recorded receipt of the Hostel account, from students or not
      const all = receiptRows(s, 'HOSTEL').filter(x => x.status === 'Posted');
      const rows = all.filter(x => inPeriod(x.date) && is(x.headName, f.extra));
      return def<ReceiptRow>({
        rows, rowKey: x => x.key, unit: 'receipts',
        filters: { quarter: true, range: true, selects: [{ slot: 'extra', label: 'Receipt head', options: s.receiptHeads.filter(h => h.fund === 'HOSTEL').map(h => h.name) }] },
        cols: [
          { key: 'no', header: 'Receipt no', get: x => x.receiptNo, strong: true },
          { key: 'date', header: 'Date', kind: 'date', get: x => x.date },
          { key: 'head', header: 'Receipt head', get: x => x.headName },
          { key: 'from', header: 'Received from', get: x => x.from },
          { key: 'desc', header: 'Towards', get: x => x.description },
          { key: 'mode', header: 'Mode', get: x => x.mode },
          { key: 'amount', header: 'Amount', kind: 'money', get: x => x.amount, total: true, strong: true },
        ],
        tiles: rs => [
          { label: 'Collection', value: inr(sum(rs.map(x => x.amount))), sub: 'Into the hostel account', tone: 'leaf', solid: true, icon: <HandCoins /> },
          { label: 'Receipts issued', value: rs.length, sub: 'In this view', tone: 'leaf', icon: <FileText /> },
          { label: 'From students', value: inr(sum(rs.filter(x => x.source === 'collection').map(x => x.amount))), sub: `${new Set(rs.filter(x => x.source === 'collection').map(x => x.from)).size} students paid`, tone: 'sky', icon: <Users /> },
          { label: 'Largest receipt', value: inr(rs.length ? Math.max(...rs.map(x => x.amount)) : 0), sub: 'Single receipt', tone: 'brand', icon: <Layers /> },
        ],
        empty: 'No hostel receipt falls in this period.',
      });
    }

    case 'hostelExpenses': {
      const rows = s.expenses.filter(e => inPeriod(e.date) && is(e.status, f.status) && is(e.category, f.extra)).slice().reverse();
      return def<HostelExpense>({
        rows, rowKey: e => e.id, unit: 'payments',
        filters: { quarter: true, range: true, selects: [
          { slot: 'status', label: 'Status', options: ['Pending Principal Approval', 'Approved', 'Returned', 'Rejected'] },
          { slot: 'extra', label: 'Payment head', options: [...EXPENSE_CATEGORIES] },
        ] },
        cols: [
          { key: 'no', header: 'Payment no', get: e => e.expNo, strong: true },
          { key: 'date', header: 'Date', kind: 'date', get: e => e.date },
          { key: 'category', header: 'Payment head', get: e => e.category },
          { key: 'desc', header: 'Description', get: e => e.description, wide: true },
          { key: 'vendor', header: 'Paid to', get: e => e.vendor },
          { key: 'amount', header: 'Amount', kind: 'money', get: e => e.amount, total: true, strong: true },
          { key: 'status', header: 'Status', kind: 'status', get: e => e.status },
        ],
        tiles: rs => {
          const approved = rs.filter(e => e.status === 'Approved'), pending = rs.filter(e => e.status === 'Pending Principal Approval'), back = rs.filter(e => e.status === 'Returned' || e.status === 'Rejected');
          return [
            { label: 'Spent', value: inr(sum(approved.map(e => e.amount))), sub: `${approved.length} approved and posted`, tone: 'leaf', solid: true, icon: <ReceiptIndianRupee /> },
            { label: 'Waiting for the Principal', value: inr(sum(pending.map(e => e.amount))), sub: `${pending.length} not yet in the ledger`, tone: 'amber', icon: <Hourglass /> },
            { label: 'Returned or rejected', value: inr(sum(back.map(e => e.amount))), sub: `${back.length} sent back to the Warden`, tone: 'rose', icon: <FileText /> },
            { label: 'Payments', value: rs.length, sub: 'In this view', tone: 'sky', icon: <Layers /> },
          ];
        },
        note: 'A hostel payment reaches the ledger only when the Principal approves it.',
        empty: 'No hostel payment matches these filters.',
      });
    }

    case 'purchases': {
      const rows = s.purchases.filter(p => inPeriod(p.date) && is(p.status, f.status) && onHead(p.headId));
      return def<Purchase>({
        rows, rowKey: p => p.id, unit: 'requisitions',
        filters: { quarter: true, range: true, head: true, selects: [{ slot: 'status', label: 'Status', options: ['Draft', 'Pending Verification', 'Pending Principal Approval', 'Approved', 'Returned', 'Rejected', 'Ordered', 'Received'] }] },
        cols: [
          { key: 'no', header: 'Requisition no', get: p => p.reqNo, strong: true },
          { key: 'date', header: 'Date', kind: 'date', get: p => p.date },
          { key: 'title', header: 'Purchase', get: p => p.title, wide: true },
          { key: 'head', header: 'Budget head', get: p => headName(s, p.headId) },
          { key: 'vendor', header: 'Recommended vendor', get: p => (p.selectedVendorId ? vendorName(s, p.selectedVendorId) : '') },
          { key: 'quotes', header: 'Quotations', kind: 'number', get: p => p.quotations.length },
          { key: 'value', header: 'Value', kind: 'money', get: p => purchaseQuote(p), total: true, strong: true },
          { key: 'po', header: 'Purchase order', get: p => p.poNo ?? '', nowrap: true },
          { key: 'status', header: 'Status', kind: 'status', get: p => p.status },
        ],
        tiles: rs => {
          const ordered = rs.filter(p => p.status === 'Ordered' || p.status === 'Received'), waiting = rs.filter(p => p.status === 'Pending Verification' || p.status === 'Pending Principal Approval');
          return [
            { label: 'Requisitions', value: rs.length, sub: 'In this view', tone: 'brand', icon: <ShoppingCart /> },
            { label: 'Total value', value: inr(sum(rs.map(purchaseQuote))), sub: 'At the recommended quotation', tone: 'sky', icon: <Layers /> },
            { label: 'Ordered or received', value: inr(sum(ordered.map(purchaseQuote))), sub: `${ordered.length} purchase orders issued`, tone: 'leaf', icon: <BadgeIndianRupee /> },
            { label: 'Waiting for approval', value: inr(sum(waiting.map(purchaseQuote))), sub: `${waiting.length} with the Superintendent or Principal`, tone: 'amber', icon: <Hourglass /> },
          ];
        },
        note: 'Value is the recommended vendor\'s quotation, or the estimate when no quotation is chosen yet.',
        empty: 'No purchase requisition matches these filters.',
      });
    }

    case 'tenders': {
      const rows = s.tenders.filter(t => is(t.status, f.status) && onHead(t.headId));
      return def<Tender>({
        rows, rowKey: t => t.id, unit: 'tenders',
        filters: { head: true, selects: [{ slot: 'status', label: 'Status', options: ['Draft', 'Published', 'Under Evaluation', 'Pending Verification', 'Pending Principal Approval', 'Awarded', 'Returned', 'Rejected'] }] },
        cols: [
          { key: 'no', header: 'Tender no', get: t => t.refNo, strong: true },
          { key: 'title', header: 'Work', get: t => t.title, wide: true },
          { key: 'head', header: 'Budget head', get: t => headName(s, t.headId) },
          { key: 'estimate', header: 'Estimate', kind: 'money', get: t => t.estimate, total: true },
          { key: 'deadline', header: 'Bids due', kind: 'date', get: t => t.deadline },
          { key: 'bids', header: 'Bids', kind: 'number', get: t => t.bids.length },
          { key: 'lowest', header: 'Lowest bid', kind: 'money', get: t => lowestBid(t)?.amount ?? 0, render: t => { const b = lowestBid(t); return b ? <span className="whitespace-nowrap font-semibold">{inr(b.amount)}</span> : <span className="text-mute">—</span>; } },
          { key: 'vendor', header: 'Vendor', get: t => { const v = t.awardedVendorId ?? t.recommendedVendorId; return v ? vendorName(s, v) : ''; } },
          { key: 'status', header: 'Status', kind: 'status', get: t => t.status },
        ],
        tiles: rs => {
          const awarded = rs.filter(t => t.status === 'Awarded');
          return [
            { label: 'Tenders', value: rs.length, sub: 'In this view', tone: 'brand', icon: <Gavel /> },
            { label: 'Estimated value', value: inr(sum(rs.map(t => t.estimate))), sub: 'Departmental estimates', tone: 'sky', icon: <Layers /> },
            { label: 'Awarded', value: awarded.length, sub: inr(sum(awarded.map(t => t.bids.find(b => b.vendorId === t.awardedVendorId)?.amount ?? 0))) + ' in awards', tone: 'leaf', icon: <BadgeIndianRupee /> },
            { label: 'Bids received', value: sum(rs.map(t => t.bids.length)), sub: `${sum(rs.map(t => t.bids.filter(b => b.qualified).length))} technically qualified`, tone: 'brand', icon: <Users /> },
          ];
        },
        note: 'Lowest bid counts technically qualified bids only. Vendor is the awarded bidder, or the recommended one while approval is pending.',
        empty: 'No tender matches these filters.',
      });
    }

    case 'audit': {
      const byRole = (Object.keys(ROLE_LABEL) as Role[]).find(r => ROLE_LABEL[r] === f.extra);
      const rows = s.audit.filter(a => inPeriod(a.at) && is(a.entity, f.status) && (f.extra === 'all' || a.by === byRole)).slice().reverse();
      return def<AuditEvent>({
        rows, rowKey: a => a.id, unit: 'events',
        filters: { quarter: true, range: true, selects: [
          { slot: 'extra', label: 'Desk', options: (Object.keys(ROLE_LABEL) as Role[]).map(r => ROLE_LABEL[r]) },
          { slot: 'status', label: 'Record type', options: [...new Set(s.audit.map(a => a.entity))].sort() },
        ] },
        cols: [
          { key: 'at', header: 'Date', kind: 'date', get: a => a.at },
          { key: 'by', header: 'Desk', get: a => ROLE_LABEL[a.by], render: a => <Pill tone={a.by === 'PRINCIPAL' ? 'brand' : a.by === 'WARDEN' ? 'leaf' : a.by === 'SUPERINTENDENT' ? 'sky' : 'neutral'}>{ROLE_LABEL[a.by]}</Pill> },
          { key: 'action', header: 'Action', get: a => a.action, wide: true },
          { key: 'entity', header: 'Record type', get: a => a.entity, nowrap: true },
          { key: 'record', header: 'Record', get: a => recordLabel(s, a), strong: true },
          { key: 'detail', header: 'Remarks', get: a => a.detail, wide: true },
        ],
        tiles: rs => [
          { label: 'Events', value: rs.length, sub: 'In this view', tone: 'brand', solid: true, icon: <ShieldCheck /> },
          { label: 'Desks involved', value: new Set(rs.map(a => a.by)).size, sub: 'of the four desks', tone: 'sky', icon: <Users /> },
          { label: 'Records touched', value: new Set(rs.map(a => `${a.entity}|${a.entityId}`)).size, sub: 'Payments, budgets, receipts and more', tone: 'leaf', icon: <Layers /> },
          { label: 'Latest event', value: rs.length ? fmtDate(rs[0].at) : 'None', sub: rs.length ? rs[0].action : 'Nothing recorded in this view', tone: 'brand', icon: <CalendarClock /> },
        ],
        note: 'The audit trail is written by the system each time a desk acts. It cannot be edited.',
        empty: 'No audit event matches these filters.',
      });
    }
  }
}

const DASH = <span className="text-mute">—</span>;
function cell(c: RCol<unknown>, r: unknown): ReactNode {
  const v = c.get(r);
  switch (c.kind) {
    case 'money': return <span className={cx('whitespace-nowrap', c.strong && 'font-semibold')}>{inr(Number(v))}</span>;
    case 'date': return v ? <span className="whitespace-nowrap">{fmtDate(String(v))}</span> : DASH;
    case 'status': return <StatusPill status={String(v)} />;
    case 'pct': return `${Math.round(Number(v))}%`;
    case 'number': return v;
    default: return v === '' ? DASH : <span className={cx(c.strong && 'font-semibold', (c.strong || c.nowrap) && 'whitespace-nowrap', c.wide && 'block min-w-[200px]')}>{v}</span>;
  }
}
const rightAligned = (k?: Kind) => k === 'money' || k === 'pct' || k === 'number';

export default function Reports() {
  const s = useStore();
  const role = s.role;
  const [params, setParams] = useSearchParams();
  const [f, setF] = useState<Filters>(BLANK);

  const available = useMemo(() => CATALOGUE.filter(e => !!role && e.roles.includes(role)), [role]);
  const entry = available.find(e => e.id === params.get('report')) ?? available[0];
  const built = useMemo(() => (entry ? build(entry.id, s, f) : null), [entry, s, f]);

  const shown = useMemo(() => {
    if (!built) return [];
    const needle = f.q.trim().toLowerCase();
    if (!needle) return built.rows;
    return built.rows.filter(r => built.cols.some(c => {
      const v = c.get(r);
      return (c.kind === 'date' && v ? `${v} ${fmtDate(String(v))}` : String(v)).toLowerCase().includes(needle);
    }));
  }, [built, f.q]);

  const columns = useMemo<Column<unknown>[]>(() => (built?.cols ?? []).map(c => ({
    key: c.key, header: c.header, align: rightAligned(c.kind) ? 'right' : 'left', sort: c.get,
    render: r => (c.render ? c.render(r) : cell(c, r)),
  })), [built]);

  if (!entry || !built) {
    return (
      <>
        <PageHeader title="Reports" subtitle="Reports and exports for your desk." />
        <Card><Empty icon={<FileBarChart />} title="No reports for this desk" body="Reports are available to the Accountant, the Superintendent and the Principal." /></Card>
      </>
    );
  }

  const tiles = built.tiles(shown);
  const totals = built.cols.filter(c => c.total).map(c => ({ key: c.key, header: c.header, value: sum(shown.map(r => Number(c.get(r)))) }));
  const selects = built.filters.selects ?? [];
  const activeFilters: string[] = [
    ...(built.filters.quarter && f.quarter !== 'all' ? [`Quarter Q${f.quarter}`] : []),
    ...(built.filters.range && f.from ? [`From ${fmtDate(f.from)}`] : []),
    ...(built.filters.range && f.to ? [`To ${fmtDate(f.to)}`] : []),
    ...selects.filter(x => f[x.slot] !== 'all').map(x => `${x.label}: ${f[x.slot]}`),
    ...(built.filters.head && f.head !== 'all' ? [`Budget head: ${headName(s, f.head)}`] : []),
    ...(f.q.trim() ? [`Search: ${f.q.trim()}`] : []),
  ];
  const set = (patch: Partial<Filters>) => setF(prev => ({ ...prev, ...patch }));
  const choose = (id: ReportId) => { setF(BLANK); setParams({ report: id }, { replace: true }); };

  const exportCsv = () => {
    downloadCsv(`${entry.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${s.today}.csv`, [
      [entry.title],
      [`FY ${s.fy}`, `As on ${fmtDate(s.today)}`],
      ['Filters', activeFilters.length ? activeFilters.join('; ') : 'None'],
      ...(built.csvHead ? [[], ...built.csvHead] : []),
      [],
      built.cols.map(c => c.header),
      ...shown.map(r => built.cols.map(c => { const v = c.get(r); return c.kind === 'pct' ? Math.round(Number(v)) : v; })),
      ...(totals.length ? [built.cols.map((c, i) => (c.total ? sum(shown.map(r => Number(c.get(r)))) : i === 0 ? 'Total' : ''))] : []),
    ]);
  };

  const yearStart = fyStart(s.fy);

  return (
    <>
      <PageHeader title="Reports" subtitle="Pick a report, narrow it down, and export what you see.">
        <Button icon={<Download />} onClick={exportCsv}>Export CSV</Button>
      </PageHeader>

      <div className="space-y-4">
        <Card className="!p-4">
          <div className="flex flex-wrap items-baseline gap-x-3 px-2 pb-3 pt-1">
            <h3 className="text-[19px] font-semibold tracking-tight">Report catalogue</h3>
            <span className="text-[13.5px] text-body">{available.length} reports for the {role ? ROLE_LABEL[role] : 'office'}</span>
          </div>
          <Select aria-label="Report" className="sm:hidden" value={entry.id} onChange={e => choose(e.target.value as ReportId)}>
            {available.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
          </Select>
          <div className="hidden grid-cols-2 gap-2 sm:grid lg:grid-cols-3 xl:grid-cols-4">
            {available.map(e => {
              const on = e.id === entry.id;
              return (
                <button key={e.id} type="button" aria-pressed={on} onClick={() => choose(e.id)}
                  className={cx('flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition', on ? 'bg-brand text-white' : 'bg-ground hover:bg-brand-tint')}>
                  <span className={cx('grid h-10 w-10 flex-none place-items-center rounded-xl', on ? 'bg-white/20 text-white' : 'bg-white text-brand')}><e.icon className="h-[18px] w-[18px]" /></span>
                  <span className="min-w-0">
                    <span className={cx('block truncate text-[10.5px] font-bold uppercase tracking-[.1em]', on ? 'text-white/80' : 'text-mute')}>{e.group}</span>
                    <span className="block truncate text-[14px] font-semibold">{e.title}</span>
                    <span className={cx('block truncate text-xs', on ? 'text-white/80' : 'text-body')}>{e.blurb}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </Card>

        <div className="min-w-0 space-y-4">
          {tiles.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {tiles.map(t => <Stat key={t.label} label={t.label} value={t.value} sub={t.sub} tone={t.tone} icon={t.icon} solid={t.solid} />)}
            </div>
          )}

          <Card>
            <CardTitle title={entry.title} note={`${entry.blurb} · FY ${s.fy} · as on ${fmtDate(s.today)}`}>
              <Pill tone="brand">{shown.length} {built.unit}</Pill>
            </CardTitle>

            <div className="mb-4 flex flex-wrap items-center gap-2">
              <div className="flex w-60 items-center gap-2 rounded-full bg-ground px-4 py-2.5 text-sm">
                <Search className="h-4 w-4 flex-none text-body" />
                <input aria-label="Search this report" className="w-full bg-transparent outline-none placeholder:text-mute" placeholder="Search this report" value={f.q} onChange={e => set({ q: e.target.value })} />
              </div>
              {built.filters.quarter && (
                <Select aria-label="Quarter" className="w-[178px] py-2.5" value={f.quarter} onChange={e => set({ quarter: e.target.value })}>
                  <option value="all">All quarters</option>
                  {QUARTERS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </Select>
              )}
              {selects.map(x => (
                <Select key={x.slot} aria-label={x.label} className="w-[210px] py-2.5" value={f[x.slot]} onChange={e => set({ [x.slot]: e.target.value })}>
                  <option value="all">{x.label}: all</option>
                  {x.options.map(o => <option key={o} value={o}>{o}</option>)}
                </Select>
              ))}
              {built.filters.head && (
                <Select aria-label="Budget head" className="w-[210px] py-2.5" value={f.head} onChange={e => set({ head: e.target.value })}>
                  <option value="all">Budget head: all</option>
                  {s.heads.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                </Select>
              )}
              {built.filters.range && (
                <>
                  <label className="flex items-center gap-2 text-[13px] font-semibold text-body">From
                    <Input type="date" className="w-[158px] py-2.5" value={f.from} min={yearStart} max={f.to || s.today} onChange={e => set({ from: e.target.value })} />
                  </label>
                  <label className="flex items-center gap-2 text-[13px] font-semibold text-body">To
                    <Input type="date" className="w-[158px] py-2.5" value={f.to} min={f.from || yearStart} max={s.today} onChange={e => set({ to: e.target.value })} />
                  </label>
                </>
              )}
              {activeFilters.length > 0 && <Button variant="ghost" size="sm" onClick={() => setF(BLANK)}>Clear filters</Button>}
            </div>

            {built.above?.(shown)}

            <DataTable
              key={entry.id}
              rows={shown}
              columns={columns}
              rowKey={built.rowKey}
              pageSize={10}
              empty={<Empty icon={<entry.icon />} title="Nothing to report" body={built.empty}>{activeFilters.length > 0 && <Button variant="soft" onClick={() => setF(BLANK)}>Clear filters</Button>}</Empty>}
            />

            {totals.length > 0 && shown.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 rounded-2xl bg-ground px-4 py-3">
                <span className="text-[13px] font-semibold text-body">Total of {shown.length} {built.unit}</span>
                {totals.map(t => (
                  <span key={t.key} className="flex items-baseline gap-2">
                    <span className="text-xs font-semibold text-mute">{t.header}</span>
                    <span className="num font-display text-[15px] font-semibold">{inr(t.value)}</span>
                  </span>
                ))}
              </div>
            )}
            {built.note && <div className="mt-3 text-[13px] text-body">{built.note}</div>}
          </Card>
        </div>
      </div>
    </>
  );
}
