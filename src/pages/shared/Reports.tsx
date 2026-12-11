// Reports and exports. Every figure is worked out from the store through the selectors;
// "Export CSV" writes exactly the rows the filters and the search leave on screen.
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  BadgeIndianRupee, BarChart3, CalendarClock, Download, FileBarChart, FileText, Gavel, HandCoins, Hourglass, Landmark, Layers, PieChart,
  ReceiptIndianRupee, Search, ShieldCheck, ShoppingCart, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import { useStore, type State } from '../../lib/store';
import { ROLE_LABEL, type Account, type AuditEvent, type Bill, type BudgetHead, type Desk, type HostelExpense, type Purchase, type Role } from '../../lib/types';
import {
  TRANSFER_HEAD, accountLabel, accountNote, accountOf, accountRows, accountsOf, deskOf, fundSummary, headRows, isCommitted, isOnOrder, lowestBid, monthlyFlow, purchasePaid, purchaseStage, purchaseTotal, purchaseValue,
  receiptHeadName, receiptRows, vendorName, type AccountRow, type HeadRow, type ReceiptRow,
} from '../../lib/selectors';
import { BLOCK_GRANT, HEAD_GROUPS } from '../../lib/seed';
import { daysBetween, downloadCsv, fmtDate, fyStart, inr, inrShort, pct, quarterOf } from '../../lib/format';
import { Button, Card, CardTitle, DataTable, Empty, HEX, Input, Pill, Progress, Select, Stat, StatusPill, cx, type Column, type Tone } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

type ReportId = 'accounts' | 'sanctions' | 'headwise' | 'bve' | 'bills' | 'outstanding' | 'payments' | 'funds' | 'collections' | 'hostelExpenses' | 'purchases' | 'tenders' | 'audit';
interface Entry { id: ReportId; title: string; blurb: string; group: string; icon: LucideIcon; roles: Role[] }

const OFFICE: Role[] = ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL'];
const ACCOUNTS: Role[] = ['ACCOUNTANT', 'PRINCIPAL'];
const CATALOGUE: Entry[] = [
  { id: 'sanctions', title: 'College receipts report', blurb: 'Every receipt of every college account, by account and receipt head', group: 'Receipts and payments', icon: Landmark, roles: OFFICE },
  { id: 'headwise', title: 'Head-wise budget report', blurb: 'Block Grant heads: allocated, paid, committed and available', group: 'Budget', icon: PieChart, roles: OFFICE },
  { id: 'bve', title: 'Budget vs expenditure', blurb: 'Approved Block Grant budget against money paid, with a chart', group: 'Budget', icon: BarChart3, roles: OFFICE },
  { id: 'bills', title: 'Payments register', blurb: 'Every payment from every college account, by status and head', group: 'Receipts and payments', icon: FileText, roles: OFFICE },
  { id: 'outstanding', title: 'Outstanding payments', blurb: 'Payments raised but not yet paid', group: 'Receipts and payments', icon: Hourglass, roles: OFFICE },
  { id: 'payments', title: 'Payment report', blurb: 'Payments made from the college accounts, with voucher and bank reference', group: 'Receipts and payments', icon: BadgeIndianRupee, roles: ACCOUNTS },
  { id: 'accounts', title: 'All accounts summary', blurb: 'Opening balance, receipts, payments and balance of every account', group: 'Funds', icon: Layers, roles: OFFICE },
  { id: 'funds', title: 'General fund summary', blurb: 'Four figures and the month by month flow, for all accounts or one', group: 'Funds', icon: Wallet, roles: ACCOUNTS },
  { id: 'collections', title: 'Hostel receipts report', blurb: 'Every receipt of every hostel account, by receipt head', group: 'Hostel', icon: HandCoins, roles: ACCOUNTS },
  { id: 'hostelExpenses', title: 'Hostel payments report', blurb: 'Hostel payments by account, head and status', group: 'Hostel', icon: ReceiptIndianRupee, roles: ACCOUNTS },
  { id: 'purchases', title: 'Purchase report', blurb: 'Purchases from need to order, with what is paid', group: 'Procurement', icon: ShoppingCart, roles: OFFICE },
  { id: 'tenders', title: 'Tender report', blurb: 'Tenders, bids received and awards', group: 'Procurement', icon: Gavel, roles: OFFICE },
  { id: 'audit', title: 'Audit trail report', blurb: 'Who did what, and when', group: 'Control', icon: ShieldCheck, roles: ['PRINCIPAL'] },
];

interface Filters { quarter: string; from: string; to: string; status: string; extra: string; head: string; account: string; q: string }
const BLANK: Filters = { quarter: 'all', from: '', to: '', status: 'all', extra: 'all', head: 'all', account: 'all', q: '' };
const QUARTERS: [string, string][] = [['1', 'Q1 · Apr to Jun'], ['2', 'Q2 · Jul to Sep'], ['3', 'Q3 · Oct to Dec'], ['4', 'Q4 · Jan to Mar']];

type Kind = 'text' | 'money' | 'date' | 'status' | 'pct' | 'number';
interface RCol<R> {
  key: string; header: string; kind?: Kind; get: (r: R) => string | number; render?: (r: R) => ReactNode; total?: boolean; strong?: boolean; wide?: boolean; nowrap?: boolean;
  /** For a column that cannot simply be added up (a percentage): its figure for a group of rows, shown on the subtotal and total lines. */
  sub?: (rows: R[]) => number;
}
interface Tile { label: string; value: ReactNode; sub?: string; tone: Tone; icon: ReactNode; solid?: boolean }
interface SelectSpec { slot: 'status' | 'extra'; label: string; options: string[] }
interface Built<R> {
  rows: R[]; cols: RCol<R>[]; rowKey: (r: R) => string; unit: string;
  /**
   * head: 'budget' offers the Block Grant budget heads; 'any' also offers the payment heads of the other college accounts.
   * account: the offices whose accounts can be picked.
   */
  filters: { quarter?: boolean; range?: boolean; head?: 'budget' | 'any'; account?: Desk[]; selects?: SelectSpec[] };
  /** Rows listed under group headings, each with a subtotal, and a grand total at the end (the budget reports). */
  group?: { of: (r: R) => string; order: string[] };
  pageSize?: number;
  tiles: (rows: R[]) => Tile[];
  above?: (rows: R[]) => ReactNode;
  csvHead?: (string | number)[][];
  note?: string;
  empty: string;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyBuilt = Built<any>;
const def = <R,>(b: Built<R>): AnyBuilt => b;

/** The desk a payment is waiting at. */
const withDesk = (b: Bill) => (b.status === 'Pending Verification' ? 'Superintendent' : b.status === 'Pending Principal Approval' ? 'Principal' : 'Assistant');
/** A Block Grant budget head as the government prints it: code, then name. */
const headLabel = (d: { heads: BudgetHead[] }, id: string) => { const h = d.heads.find(x => x.id === id); return h ? `${h.code} · ${h.name}` : '—'; };
const OFFICE_LABEL: Record<Desk, string> = { COLLEGE: 'College office', HOSTEL: 'Hostel office' };
/** Offices whose accounts a desk's reports cover. The Superintendent works on the college's accounts only. */
const reportDesks = (role: Role | null): Desk[] => (role === 'SUPERINTENDENT' ? ['COLLEGE'] : ['COLLEGE', 'HOSTEL']);

function recordLabel(s: State, a: AuditEvent): string {
  switch (a.entity) {
    case 'Payment': return s.bills.find(x => x.id === a.entityId)?.billNo ?? a.entityId;
    case 'Sanction': return s.sanctions.find(x => x.id === a.entityId)?.refNo ?? a.entityId;
    case 'Budget': return s.budgets.find(x => x.id === a.entityId)?.refNo ?? a.entityId;
    case 'Purchase': return s.purchases.find(x => x.id === a.entityId)?.reqNo ?? a.entityId;
    case 'Hostel expense': return s.expenses.find(x => x.id === a.entityId)?.expNo ?? a.entityId;
    case 'Collection': return s.collections.find(x => x.id === a.entityId)?.receiptNo ?? a.entityId;
    case 'Receipt': return s.receipts.find(x => x.id === a.entityId)?.receiptNo ?? a.entityId;
    case 'Receipt head': return s.receiptHeads.find(x => x.id === a.entityId)?.name ?? a.entityId;
    case 'Student': return s.students.find(x => x.id === a.entityId)?.roll ?? a.entityId;
    case 'Document': return s.documents.find(x => x.id === a.entityId)?.name ?? a.entityId;
    case 'Budget head': return s.heads.some(x => x.id === a.entityId) ? headLabel(s, a.entityId) : a.entityId;
    case 'Account': return accountOf(s, a.entityId)?.name ?? a.entityId;
    case 'Transfer': return s.transfers.find(x => x.id === a.entityId)?.transferNo ?? a.entityId;
    case 'Bank statement': return accountOf(s, a.entityId)?.name ?? 'Statement line';
    default: return a.entityId;
  }
}

interface Figures { opening: number; moneyIn: number; spent: number; transfersIn: number; transfersOut: number; balance: number; spentPct: number }
/** The figures of several accounts added together. Transfers between them are kept apart, never in receipts or payments. */
function addUp(xs: Figures[]): Figures {
  const opening = sum(xs.map(x => x.opening)), moneyIn = sum(xs.map(x => x.moneyIn)), spent = sum(xs.map(x => x.spent));
  const transfersIn = sum(xs.map(x => x.transfersIn)), transfersOut = sum(xs.map(x => x.transfersOut));
  const funds = opening + moneyIn + transfersIn - transfersOut;
  return { opening, moneyIn, spent, transfersIn, transfersOut, balance: funds - spent, spentPct: funds > 0 ? (spent / funds) * 100 : 0 };
}

/** The four figures of one account, or of all the accounts of an office, in the fixed order used across the product. */
function FundPanel({ title, sub, f, hostel }: { title: string; sub: string; f: Figures; hostel: boolean }) {
  const figures: [string, number][] = [
    ['Opening balance', f.opening],
    ['Receipts', f.moneyIn],
    ['Payments', f.spent],
  ];
  // money moved between the college's own accounts: its own line, only when there is any net movement
  const net = f.transfersIn - f.transfersOut;
  if (net !== 0) figures.push([net > 0 ? 'Moved in from other accounts' : 'Moved out to other accounts', Math.abs(net)]);
  return (
    <div className={cx('flex h-full flex-col rounded-tile p-5', hostel ? 'bg-leaf-tint' : 'bg-brand-tint')}>
      <div className="flex items-center gap-3">
        <span className={cx('grid h-10 w-10 flex-none place-items-center rounded-2xl text-white', hostel ? 'bg-leaf' : 'bg-brand')}><Wallet className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0">
          <div className="font-display text-[17px] font-semibold leading-tight">{title}</div>
          <div className="text-[12.5px] text-body">{sub}</div>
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

/** Budget against expenditure for the eight largest heads; the rest are added together as "Other heads" so the chart stays readable. */
function BudgetChart({ rows }: { rows: HeadRow[] }) {
  const ranked = rows.filter(r => r.allocated > 0 || r.paid > 0).sort((a, b) => b.allocated - a.allocated || b.paid - a.paid);
  if (ranked.length === 0) return null;
  const rest = ranked.slice(8);
  const data = ranked.slice(0, 8).map(r => ({ name: `${r.code} · ${r.name}`, Budget: r.allocated, Expenditure: r.paid }));
  if (rest.length) data.push({ name: 'Other heads', Budget: sum(rest.map(r => r.allocated)), Expenditure: sum(rest.map(r => r.paid)) });
  const short = (v: string) => (v.length > 34 ? v.slice(0, 33).trimEnd() + '…' : v);
  return (
    <div className="mb-5 rounded-tile bg-ground p-4">
      <div className="mb-2 flex flex-wrap items-center gap-4 px-1 text-[13px] font-semibold text-body">
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-brand" />Approved budget</span>
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-coral" />Expenditure (paid)</span>
        {rest.length > 0 && <span className="font-normal">The eight largest heads by budget. The other {rest.length} are added together as Other heads.</span>}
      </div>
      <div style={{ height: data.length * 44 + 36 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 0 }} barGap={3} barCategoryGap="24%">
            <CartesianGrid stroke={HEX.grid} horizontal={false} />
            <XAxis type="number" tickFormatter={v => inrShort(Number(v))} tick={{ fontSize: 12, fill: HEX.body }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" width={236} interval={0} tickFormatter={(v: string) => short(v)} tick={{ fontSize: 12, fill: HEX.body }} axisLine={false} tickLine={false} />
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
  const inAccount = (accountId: string) => f.account === 'all' || accountId === f.account;
  const account = (accountId: string) => accountLabel(s, accountId);
  /** "the college accounts", or the one account the filter is on. */
  const fromWhere = (all: string) => (f.account === 'all' ? all : `the ${account(f.account)}`);
  // A Block Grant payment sits on a budget head; a payment from any other college account sits on a payment head.
  const billHead = (b: Bill) => (b.fund === BLOCK_GRANT ? headLabel(s, b.headId) : b.category ?? '');
  const onBillHead = (b: Bill) => f.head === 'all' || (f.head.startsWith('cat:') ? b.fund !== BLOCK_GRANT && b.category === f.head.slice(4) : b.fund === BLOCK_GRANT && b.headId === f.head);
  const groupOfHead = (r: HeadRow) => s.heads.find(h => h.id === r.headId)?.group ?? 'Non Salary II';
  const HEAD_NOTE = 'Head shows the budget head for a Block Grant payment and the payment head for a payment from any other account.';

  switch (id) {
    case 'accounts': {
      const desks = reportDesks(s.role);
      const all = accountRows(s).filter(x => desks.includes(x.account.desk));
      const rows = all.filter(x => is(OFFICE_LABEL[x.account.desk], f.extra) && is(x.account.group, f.status));
      return def<AccountRow>({
        rows, rowKey: x => x.account.id, unit: 'accounts', pageSize: 40,
        filters: { selects: [
          ...(desks.length > 1 ? [{ slot: 'extra' as const, label: 'Office', options: desks.map(d => OFFICE_LABEL[d]) }] : []),
          { slot: 'status', label: 'Group', options: [...new Set(all.map(x => x.account.group))] },
        ] },
        cols: [
          { key: 'office', header: 'Office', get: x => OFFICE_LABEL[x.account.desk], nowrap: true },
          { key: 'group', header: 'Group', get: x => x.account.group, nowrap: true },
          { key: 'account', header: 'Account', get: x => x.account.name, strong: true },
          { key: 'opening', header: 'Opening balance', kind: 'money', get: x => x.opening, total: true },
          { key: 'receipts', header: 'Receipts', kind: 'money', get: x => x.moneyIn, total: true },
          { key: 'payments', header: 'Payments', kind: 'money', get: x => x.spent, total: true },
          { key: 'transfers', header: 'Transfers (net)', kind: 'money', get: x => x.transfersIn - x.transfersOut, total: true },
          { key: 'balance', header: 'Balance', kind: 'money', get: x => x.balance, total: true, strong: true },
        ],
        tiles: rs => {
          const t = addUp(rs);
          const college = rs.filter(x => x.account.desk === 'COLLEGE').length;
          return [
            { label: 'Balance in these accounts', value: inr(t.balance), sub: desks.length > 1 ? `${college} college and ${rs.length - college} hostel accounts` : `${rs.length} college accounts`, tone: 'brand', solid: true, icon: <Wallet /> },
            { label: 'Opening balance', value: inr(t.opening), sub: 'At the start of the year', tone: 'sky', icon: <Landmark /> },
            { label: 'Receipts', value: inr(t.moneyIn), sub: 'Recorded this year', tone: 'leaf', icon: <HandCoins /> },
            { label: 'Payments', value: inr(t.spent), sub: 'Paid this year', tone: 'amber', icon: <BadgeIndianRupee /> },
          ];
        },
        note: 'Every figure is for the financial year to date, taken from the bank ledger of each account. Money moved between two of the college\'s own accounts is not a receipt or a payment: it is in the Transfers column (+ moved in, − moved out), and transfers add up to zero across an office.',
        empty: 'No account matches these filters.',
      });
    }

    case 'sanctions': {
      // every receipt of every college account, whatever its head: the Block Grant, fees, bank interest and the heads the Assistant added
      const all = accountsOf(s, 'COLLEGE').filter(a => inAccount(a.id)).flatMap(a => receiptRows(s, a.id));
      const rows = all.filter(x => inPeriod(x.date) && is(x.status, f.status) && is(x.headName, f.extra))
        .sort((a, b) => b.date.localeCompare(a.date) || b.receiptNo.localeCompare(a.receiptNo));
      const movedIn = s.transfers.some(x => deskOf(s, x.to) === 'COLLEGE');
      return def<ReceiptRow>({
        rows, rowKey: x => x.key, unit: 'receipts',
        filters: { quarter: true, range: true, account: ['COLLEGE'], selects: [
          { slot: 'status', label: 'Status', options: ['Draft', 'Posted'] },
          { slot: 'extra', label: 'Receipt head', options: [...s.receiptHeads.filter(h => h.desk === 'COLLEGE').map(h => h.name), ...(movedIn ? [receiptHeadName(s, TRANSFER_HEAD)] : [])] },
        ] },
        cols: [
          { key: 'no', header: 'Receipt no', get: x => x.receiptNo, strong: true },
          { key: 'date', header: 'Date', kind: 'date', get: x => x.date },
          { key: 'account', header: 'Account', get: x => account(x.fund) },
          { key: 'head', header: 'Receipt head', get: x => x.headName },
          { key: 'from', header: 'Received from', get: x => x.from },
          { key: 'ref', header: 'Reference', get: x => x.refNo },
          { key: 'doc', header: 'Document', get: x => x.document ?? '' },
          { key: 'amount', header: 'Amount', kind: 'money', get: x => x.amount, total: true, strong: true },
          { key: 'status', header: 'Status', kind: 'status', get: x => x.status },
        ],
        tiles: rs => {
          const posted = rs.filter(x => x.status === 'Posted'), drafts = rs.filter(x => x.status === 'Draft');
          const grant = posted.filter(x => x.source === 'sanction'), moved = posted.filter(x => x.source === 'transfer');
          const other = posted.length - grant.length - moved.length;
          return [
            { label: 'Received', value: inr(sum(posted.map(x => x.amount))), sub: moved.length ? `Includes ${inr(sum(moved.map(x => x.amount)))} moved in from other accounts` : `Recorded in ${fromWhere('the college accounts')}`, tone: 'brand', solid: true, icon: <Landmark /> },
            { label: 'Block Grant received', value: inr(sum(grant.map(x => x.amount))), sub: `${grant.length} ${grant.length === 1 ? 'instalment' : 'instalments'}`, tone: 'leaf', icon: <FileText /> },
            { label: 'Other receipts', value: inr(sum(posted.map(x => x.amount)) - sum(grant.map(x => x.amount)) - sum(moved.map(x => x.amount))), sub: `${other} ${other === 1 ? 'receipt' : 'receipts'} under the other heads`, tone: 'sky', icon: <Layers /> },
            { label: 'Drafts not yet recorded', value: inr(sum(drafts.map(x => x.amount))), sub: `${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'}`, tone: 'amber', icon: <Hourglass /> },
          ];
        },
        note: `A receipt counts as received only after the Assistant records it in the ledger.${movedIn ? ' Money moved in from another account is listed as a receipt of the account it reached.' : ''}`,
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
        group: { of: groupOfHead, order: HEAD_GROUPS },
        filters: { selects: [{ slot: 'extra', label: 'Show', options: ['With an approved budget', 'More than 75% used', 'No approved budget'] }] },
        cols: [
          { key: 'name', header: 'Budget head', get: r => `${r.code} · ${r.name}`, strong: true },
          { key: 'allocated', header: 'Allocated', kind: 'money', get: r => r.allocated, total: true },
          { key: 'paid', header: 'Paid', kind: 'money', get: r => r.paid, total: true },
          { key: 'committed', header: 'Committed', kind: 'money', get: r => r.committed, total: true },
          { key: 'available', header: 'Available', kind: 'money', get: r => r.available, total: true, strong: true },
          { key: 'used', header: 'Utilisation', kind: 'pct', get: r => r.usedPct, sub: rs => pct(sum(rs.map(r => r.paid + r.committed)), sum(rs.map(r => r.allocated))), render: r => (
            <div className="ml-auto flex min-w-[150px] items-center gap-2.5">
              <Progress value={r.usedPct} tone={r.usedPct > 90 ? 'amber' : 'brand'} className="!h-2 flex-1" />
              <span className="w-10 text-right text-[13px] font-semibold">{Math.round(r.usedPct)}%</span>
            </div>
          ) },
        ],
        tiles: rs => {
          const allocated = sum(rs.map(r => r.allocated)), paid = sum(rs.map(r => r.paid)), committed = sum(rs.map(r => r.committed));
          return [
            { label: 'Allocated', value: inr(allocated), sub: 'Approved Block Grant budgets only', tone: 'brand', icon: <PieChart /> },
            { label: 'Paid', value: inr(paid), sub: `${pct(paid, allocated)}% of the allocation`, tone: 'leaf', icon: <BadgeIndianRupee /> },
            { label: 'Committed', value: inr(committed), sub: 'Unpaid payments and purchase orders', tone: 'amber', icon: <Hourglass /> },
            { label: 'Available', value: inr(sum(rs.map(r => r.available))), sub: 'Free to raise new payments', tone: 'brand', solid: true, icon: <Wallet /> },
          ];
        },
        note: `The budget belongs to the ${account(BLOCK_GRANT)} only. Committed means payments that are submitted, verified or approved but not yet paid, and purchase orders awarded but not yet paid. Available is allocated less paid less committed.`,
        empty: 'No budget head matches this view.',
      });
    }

    case 'bve': {
      const rows = headRows(s).filter(r => f.extra === 'all'
        || (f.extra === 'Heads with expenditure' && r.paid > 0)
        || (f.extra === 'Heads with no expenditure' && r.paid === 0));
      return def<HeadRow>({
        rows, rowKey: r => r.headId, unit: 'budget heads',
        group: { of: groupOfHead, order: HEAD_GROUPS },
        filters: { selects: [{ slot: 'extra', label: 'Show', options: ['Heads with expenditure', 'Heads with no expenditure'] }] },
        cols: [
          { key: 'name', header: 'Budget head', get: r => `${r.code} · ${r.name}`, strong: true },
          { key: 'budget', header: 'Approved budget', kind: 'money', get: r => r.allocated, total: true },
          { key: 'spent', header: 'Expenditure', kind: 'money', get: r => r.paid, total: true },
          { key: 'balance', header: 'Budget not yet spent', kind: 'money', get: r => r.allocated - r.paid, total: true, strong: true },
          { key: 'pct', header: 'Spent', kind: 'pct', get: r => pct(r.paid, r.allocated), sub: rs => pct(sum(rs.map(r => r.paid)), sum(rs.map(r => r.allocated))) },
        ],
        tiles: rs => {
          const budget = sum(rs.map(r => r.allocated)), spent = sum(rs.map(r => r.paid));
          return [
            { label: 'Approved budget', value: inr(budget), sub: `${rs.filter(r => r.allocated > 0).length} heads with a budget`, tone: 'brand', icon: <PieChart /> },
            { label: 'Expenditure', value: inr(spent), sub: 'Block Grant payments paid and posted', tone: 'leaf', icon: <BadgeIndianRupee /> },
            { label: 'Budget not yet spent', value: inr(budget - spent), sub: 'Before payments still in the workflow', tone: 'sky', icon: <Wallet /> },
            { label: 'Share of budget spent', value: `${pct(spent, budget)}%`, sub: `As on ${fmtDate(s.today)}`, tone: 'brand', solid: true, icon: <BarChart3 /> },
          ];
        },
        above: rs => <BudgetChart rows={rs} />,
        note: 'Expenditure is money actually paid from the Block Grant. A payment counts only when the Assistant pays it.',
        empty: 'No budget head matches this view.',
      });
    }

    case 'bills': {
      const rows = s.bills.filter(b => inPeriod(b.date) && is(b.status, f.status) && inAccount(b.fund) && onBillHead(b));
      return def<Bill>({
        rows, rowKey: b => b.id, unit: 'payments',
        filters: { quarter: true, range: true, head: 'any', account: ['COLLEGE'], selects: [{ slot: 'status', label: 'Status', options: ['Draft', 'Pending Verification', 'Pending Principal Approval', 'Approved', 'Returned', 'Rejected', 'Paid'] }] },
        cols: [
          { key: 'no', header: 'Payment no', get: b => b.billNo, strong: true },
          { key: 'date', header: 'Payment date', kind: 'date', get: b => b.date },
          { key: 'account', header: 'Account', get: b => account(b.fund) },
          { key: 'head', header: 'Head', get: billHead },
          { key: 'vendor', header: 'Vendor', get: b => b.vendor },
          { key: 'desc', header: 'Description', get: b => b.description, wide: true },
          { key: 'amount', header: 'Amount', kind: 'money', get: b => b.amount, total: true, strong: true },
          { key: 'status', header: 'Status', kind: 'status', get: b => b.status },
        ],
        tiles: rs => {
          const paid = rs.filter(b => b.status === 'Paid'), moving = rs.filter(isCommitted);
          return [
            { label: 'Payments', value: rs.length, sub: `From ${fromWhere('every college account')}`, tone: 'brand', icon: <FileText /> },
            { label: 'Total value', value: inr(sum(rs.map(b => b.amount))), sub: 'All statuses shown', tone: 'sky', icon: <Layers /> },
            { label: 'Paid', value: inr(sum(paid.map(b => b.amount))), sub: `${paid.length} payments paid`, tone: 'leaf', icon: <BadgeIndianRupee /> },
            { label: 'In the workflow', value: inr(sum(moving.map(b => b.amount))), sub: `${moving.length} payments not yet paid`, tone: 'amber', icon: <Hourglass /> },
          ];
        },
        note: HEAD_NOTE,
        empty: 'No payment matches these filters.',
      });
    }

    case 'outstanding': {
      const rows = s.bills.filter(b => b.status !== 'Paid' && b.status !== 'Rejected' && is(b.status, f.status) && inAccount(b.fund) && onBillHead(b));
      const age = (b: Bill) => Math.max(0, daysBetween(b.date, s.today));
      return def<Bill>({
        rows, rowKey: b => b.id, unit: 'payments',
        filters: { head: 'any', account: ['COLLEGE'], selects: [{ slot: 'status', label: 'Status', options: ['Draft', 'Pending Verification', 'Pending Principal Approval', 'Approved', 'Returned'] }] },
        cols: [
          { key: 'no', header: 'Payment no', get: b => b.billNo, strong: true },
          { key: 'date', header: 'Payment date', kind: 'date', get: b => b.date },
          { key: 'account', header: 'Account', get: b => account(b.fund) },
          { key: 'head', header: 'Head', get: billHead },
          { key: 'vendor', header: 'Vendor', get: b => b.vendor },
          { key: 'amount', header: 'Amount', kind: 'money', get: b => b.amount, total: true, strong: true },
          { key: 'status', header: 'Status', kind: 'status', get: b => b.status },
          { key: 'desk', header: 'With', get: withDesk },
          { key: 'age', header: 'Days old', kind: 'number', get: age },
        ],
        tiles: rs => {
          const approved = rs.filter(b => b.status === 'Approved'), waiting = rs.filter(b => b.status === 'Pending Verification' || b.status === 'Pending Principal Approval');
          return [
            { label: 'Outstanding amount', value: inr(sum(rs.map(b => b.amount))), sub: `${rs.length} payments not yet paid`, tone: 'amber', solid: true, icon: <Hourglass /> },
            { label: 'Approved, ready to pay', value: inr(sum(approved.map(b => b.amount))), sub: `${approved.length} with the Assistant`, tone: 'sky', icon: <BadgeIndianRupee /> },
            { label: 'Waiting for a decision', value: inr(sum(waiting.map(b => b.amount))), sub: `${waiting.length} with the Superintendent or Principal`, tone: 'amber', icon: <FileText /> },
            { label: 'Oldest payment', value: rs.length ? `${Math.max(...rs.map(age))} days` : 'None', sub: 'Since the payment date', tone: 'brand', icon: <CalendarClock /> },
          ];
        },
        note: `Rejected payments are closed and are left out. Payments already made are in the payment report. ${HEAD_NOTE}`,
        empty: 'No outstanding payment matches these filters. Every payment in this view is paid.',
      });
    }

    case 'payments': {
      const rows = s.bills.filter(b => b.status === 'Paid' && !!b.payment && inPeriod(b.payment.date) && inAccount(b.fund) && onBillHead(b) && is(b.payment.mode, f.extra))
        .sort((a, b) => b.payment!.date.localeCompare(a.payment!.date));
      const modes = [...new Set(s.bills.flatMap(b => (b.payment ? [b.payment.mode] : [])))].sort();
      return def<Bill>({
        rows, rowKey: b => b.id, unit: 'payments',
        filters: { quarter: true, range: true, head: 'any', account: ['COLLEGE'], selects: [{ slot: 'extra', label: 'Payment mode', options: modes }] },
        cols: [
          { key: 'paid', header: 'Payment date', kind: 'date', get: b => b.payment?.date ?? '' },
          { key: 'voucher', header: 'Voucher no', get: b => b.payment?.voucherNo ?? '', strong: true },
          { key: 'no', header: 'Payment no', get: b => b.billNo, nowrap: true },
          { key: 'account', header: 'Account', get: b => account(b.fund) },
          { key: 'vendor', header: 'Paid to', get: b => b.vendor },
          { key: 'head', header: 'Head', get: billHead },
          { key: 'mode', header: 'Mode', get: b => b.payment?.mode ?? '' },
          { key: 'ref', header: 'Bank reference', get: b => b.payment?.ref ?? '', nowrap: true },
          { key: 'amount', header: 'Amount', kind: 'money', get: b => b.amount, total: true, strong: true },
        ],
        tiles: rs => [
          { label: 'Total paid', value: inr(sum(rs.map(b => b.amount))), sub: `From ${fromWhere('the college accounts')}`, tone: 'brand', solid: true, icon: <BadgeIndianRupee /> },
          { label: 'Payments', value: rs.length, sub: 'Vouchers posted to the ledger', tone: 'leaf', icon: <FileText /> },
          { label: 'Largest payment', value: inr(rs.length ? Math.max(...rs.map(b => b.amount)) : 0), sub: rs.length ? [...rs].sort((a, b) => b.amount - a.amount)[0].vendor : 'No payments in this view', tone: 'sky', icon: <Layers /> },
          { label: 'Vendors paid', value: new Set(rs.map(b => b.vendor)).size, sub: 'Different payees', tone: 'brand', icon: <Users /> },
        ],
        note: HEAD_NOTE,
        empty: 'No payment falls in this period.',
      });
    }

    case 'funds': {
      // one account when the filter is on it; otherwise the accounts of each office added together
      const one = f.account === 'all' ? undefined : accountOf(s, f.account);
      const college = one ? [one] : accountsOf(s, 'COLLEGE'), hostel = one ? [] : accountsOf(s, 'HOSTEL');
      const flow = (list: Account[]) => {
        const flows = list.map(a => monthlyFlow(s, a.id, s.today));
        return (flows[0] ?? []).map((m, i) => ({ month: m.month, received: sum(flows.map(x => x[i]?.inMonth ?? 0)), paid: sum(flows.map(x => x[i]?.outMonth ?? 0)) }));
      };
      const first = flow(college), second = flow(hostel);
      interface MonthRow { month: string; quarter: string; received: number; paid: number; hostelReceived: number; hostelPaid: number }
      const rows: MonthRow[] = first.map((c, i) => ({ month: c.month, quarter: String(Math.floor(i / 3) + 1), received: c.received, paid: c.paid, hostelReceived: second[i]?.received ?? 0, hostelPaid: second[i]?.paid ?? 0 }))
        .filter(r => f.quarter === 'all' || r.quarter === f.quarter);
      const c = addUp(college.map(a => fundSummary(s, a.id))), h = addUp(hostel.map(a => fundSummary(s, a.id)));
      const four = (name: string, x: Figures): (string | number)[][] => [[name, 'Opening balance', x.opening], [name, 'Receipts', x.moneyIn], [name, 'Payments', x.spent], [name, 'Transfers (net)', x.transfersIn - x.transfersOut], [name, 'Balance', x.balance]];
      return def<MonthRow>({
        rows, rowKey: r => r.month, unit: 'months',
        filters: { quarter: true, account: ['COLLEGE', 'HOSTEL'] },
        cols: [
          { key: 'month', header: 'Month', get: r => r.month, strong: true },
          { key: 'quarter', header: 'Quarter', get: r => `Q${r.quarter}` },
          ...(one ? [
            { key: 'received', header: 'Receipts', kind: 'money' as const, get: (r: MonthRow) => r.received, total: true },
            { key: 'paid', header: 'Payments', kind: 'money' as const, get: (r: MonthRow) => r.paid, total: true },
          ] : [
            { key: 'received', header: 'College accounts · receipts', kind: 'money' as const, get: (r: MonthRow) => r.received, total: true },
            { key: 'paid', header: 'College accounts · payments', kind: 'money' as const, get: (r: MonthRow) => r.paid, total: true },
            { key: 'hostelReceived', header: 'Hostel accounts · receipts', kind: 'money' as const, get: (r: MonthRow) => r.hostelReceived, total: true },
            { key: 'hostelPaid', header: 'Hostel accounts · payments', kind: 'money' as const, get: (r: MonthRow) => r.hostelPaid, total: true },
          ]),
        ],
        tiles: () => [],
        above: () => (
          <div className="mb-5">
            {one ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <FundPanel title={one.name} sub={accountNote(s, one.id) || one.group} f={c} hostel={one.desk === 'HOSTEL'} />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <FundPanel title="College accounts" sub={`${college.length} accounts, the ${account(BLOCK_GRANT)} among them`} f={c} hostel={false} />
                <FundPanel title="Hostel accounts" sub={`${hostel.length} ${hostel.length === 1 ? 'account' : 'accounts'} kept by the Hostel accountant`} f={h} hostel />
              </div>
            )}
            <div className="mb-1 mt-6 font-display text-[16px] font-semibold">Month by month</div>
            <div className="text-[13.5px] text-body">{one ? `Money received into and paid out of the ${one.name}.` : 'Money received into and paid out of the accounts of each office, added together. Pick an account to see it alone.'} Opening balances are not repeated here.</div>
          </div>
        ),
        csvHead: [['Account', 'Figure', 'Amount'], ...(one ? four(one.name, c) : [...four('College accounts', c), ...four('Hostel accounts', h)])],
        note: `The four figures are for the financial year to date, taken from the bank ledger of each account. The quarter filter applies to the month-by-month table.${one ? '' : ' Money moved between two accounts is a payment of one and a receipt of the other, so it is counted on both sides; the balance is not affected. The All accounts summary lists every account on its own.'}`,
        empty: 'No month falls in this quarter yet.',
      });
    }

    case 'collections': {
      // every recorded receipt of every hostel account, from students or not
      const all = accountsOf(s, 'HOSTEL').filter(a => inAccount(a.id)).flatMap(a => receiptRows(s, a.id)).filter(x => x.status === 'Posted');
      const rows = all.filter(x => inPeriod(x.date) && is(x.headName, f.extra))
        .sort((a, b) => b.date.localeCompare(a.date) || b.receiptNo.localeCompare(a.receiptNo));
      const movedIn = s.transfers.some(x => deskOf(s, x.to) === 'HOSTEL');
      return def<ReceiptRow>({
        rows, rowKey: x => x.key, unit: 'receipts',
        filters: { quarter: true, range: true, account: ['HOSTEL'], selects: [{ slot: 'extra', label: 'Receipt head', options: [...s.receiptHeads.filter(h => h.desk === 'HOSTEL').map(h => h.name), ...(movedIn ? [receiptHeadName(s, TRANSFER_HEAD)] : [])] }] },
        cols: [
          { key: 'no', header: 'Receipt no', get: x => x.receiptNo, strong: true },
          { key: 'date', header: 'Date', kind: 'date', get: x => x.date },
          { key: 'account', header: 'Account', get: x => account(x.fund) },
          { key: 'head', header: 'Receipt head', get: x => x.headName },
          { key: 'from', header: 'Received from', get: x => x.from },
          { key: 'desc', header: 'Towards', get: x => x.description },
          { key: 'mode', header: 'Mode', get: x => x.mode },
          { key: 'amount', header: 'Amount', kind: 'money', get: x => x.amount, total: true, strong: true },
        ],
        tiles: rs => [
          { label: 'Receipts', value: inr(sum(rs.map(x => x.amount))), sub: `Into ${fromWhere('the hostel accounts')}`, tone: 'leaf', solid: true, icon: <HandCoins /> },
          { label: 'Receipts issued', value: rs.length, sub: 'In this view', tone: 'leaf', icon: <FileText /> },
          { label: 'From students', value: inr(sum(rs.filter(x => x.source === 'collection').map(x => x.amount))), sub: `${new Set(rs.filter(x => x.source === 'collection').map(x => x.from)).size} students paid`, tone: 'sky', icon: <Users /> },
          { label: 'Largest receipt', value: inr(rs.length ? Math.max(...rs.map(x => x.amount)) : 0), sub: 'Single receipt', tone: 'brand', icon: <Layers /> },
        ],
        note: movedIn ? 'Money moved in from another hostel account is listed as a receipt of the account it reached.' : undefined,
        empty: 'No hostel receipt falls in this period.',
      });
    }

    case 'hostelExpenses': {
      const rows = s.expenses.filter(e => inPeriod(e.date) && is(e.status, f.status) && is(e.category, f.extra) && inAccount(e.fund)).slice().reverse();
      return def<HostelExpense>({
        rows, rowKey: e => e.id, unit: 'payments',
        filters: { quarter: true, range: true, account: ['HOSTEL'], selects: [
          { slot: 'status', label: 'Status', options: ['Pending Verification', 'Pending Principal Approval', 'Approved', 'Paid', 'Returned', 'Rejected'] },
          { slot: 'extra', label: 'Payment head', options: [...s.expenseHeads] },
        ] },
        cols: [
          { key: 'no', header: 'Payment no', get: e => e.expNo, strong: true },
          { key: 'date', header: 'Date', kind: 'date', get: e => e.date },
          { key: 'account', header: 'Account', get: e => account(e.fund) },
          { key: 'category', header: 'Payment head', get: e => e.category },
          { key: 'desc', header: 'Description', get: e => e.description, wide: true },
          { key: 'vendor', header: 'Paid to', get: e => e.vendor },
          { key: 'amount', header: 'Amount', kind: 'money', get: e => e.amount, total: true, strong: true },
          { key: 'status', header: 'Status', kind: 'status', get: e => e.status },
        ],
        tiles: rs => {
          const paid = rs.filter(e => e.status === 'Paid'), pending = rs.filter(e => e.status === 'Pending Verification' || e.status === 'Pending Principal Approval' || e.status === 'Approved'), back = rs.filter(e => e.status === 'Returned' || e.status === 'Rejected');
          return [
            { label: 'Paid', value: inr(sum(paid.map(e => e.amount))), sub: `${paid.length} paid and posted`, tone: 'leaf', solid: true, icon: <ReceiptIndianRupee /> },
            { label: 'Not yet paid', value: inr(sum(pending.map(e => e.amount))), sub: `${pending.length} with the Warden, the Principal or to pay`, tone: 'amber', icon: <Hourglass /> },
            { label: 'Returned or rejected', value: inr(sum(back.map(e => e.amount))), sub: `${back.length} sent back to the Hostel accountant`, tone: 'rose', icon: <FileText /> },
            { label: 'Payments', value: rs.length, sub: `From ${fromWhere('every hostel account')}`, tone: 'sky', icon: <Layers /> },
          ];
        },
        note: 'A hostel payment reaches the ledger only when the Hostel accountant pays it, after the Warden verifies it and the Principal approves it.',
        empty: 'No hostel payment matches these filters.',
      });
    }

    case 'purchases': {
      const rows = s.purchases.filter(p => inPeriod(p.date) && is(p.status, f.status) && onHead(p.headId));
      return def<Purchase>({
        rows, rowKey: p => p.id, unit: 'purchases',
        filters: { quarter: true, range: true, head: 'budget', selects: [{ slot: 'status', label: 'Status', options: ['Draft', 'Need Verification', 'Need Approval', 'Returned', 'Ready to Tender', 'Tender Open', 'Award Verification', 'Award Approval', 'Evaluation Returned', 'Ordered', 'Received', 'Rejected'] }] },
        cols: [
          { key: 'no', header: 'Requisition no', get: p => p.reqNo, strong: true },
          { key: 'date', header: 'Date', kind: 'date', get: p => p.date },
          { key: 'title', header: 'Purchase', get: p => p.title, wide: true },
          { key: 'head', header: 'Block Grant budget head', get: p => headLabel(s, p.headId) },
          { key: 'estimate', header: 'Estimate', kind: 'money', get: p => purchaseTotal(p), total: true },
          { key: 'vendor', header: 'Awarded vendor', get: p => (p.award ? vendorName(s, p.award.vendorId) : '') },
          { key: 'order', header: 'Order value', kind: 'money', get: p => p.award?.amount ?? 0, total: true, strong: true },
          { key: 'po', header: 'Purchase order', get: p => p.award?.poNo ?? '', nowrap: true },
          { key: 'paid', header: 'Paid', kind: 'money', get: p => purchasePaid(s, p), total: true },
          { key: 'status', header: 'Status', kind: 'status', get: p => p.status },
        ],
        tiles: rs => {
          const ordered = rs.filter(isOnOrder), waiting = rs.filter(p => purchaseStage(p));
          return [
            { label: 'Purchases', value: rs.length, sub: 'In this view', tone: 'brand', icon: <ShoppingCart /> },
            { label: 'Estimated value', value: inr(sum(rs.map(purchaseTotal))), sub: 'At the requisition estimates', tone: 'sky', icon: <Layers /> },
            { label: 'Purchase orders', value: inr(sum(ordered.map(p => p.award?.amount ?? 0))), sub: `${ordered.length} awarded · ${inr(sum(ordered.map(p => purchasePaid(s, p))))} paid`, tone: 'leaf', icon: <BadgeIndianRupee /> },
            { label: 'Waiting for approval', value: inr(sum(waiting.map(purchaseValue))), sub: `${waiting.length} needs or awards with the Superintendent or Principal`, tone: 'amber', icon: <Hourglass /> },
          ];
        },
        note: 'Every purchase goes through an open tender. Order value is the awarded bid; it is held on the budget head until it is paid.',
        empty: 'No purchase matches these filters.',
      });
    }

    case 'tenders': {
      const rows = s.purchases.filter(p => p.tender && is(p.status, f.status) && onHead(p.headId));
      return def<Purchase>({
        rows, rowKey: p => p.id, unit: 'tenders',
        filters: { head: 'budget', selects: [{ slot: 'status', label: 'Status', options: ['Tender Open', 'Award Verification', 'Award Approval', 'Evaluation Returned', 'Ordered', 'Received', 'Rejected'] }] },
        cols: [
          { key: 'no', header: 'Tender no', get: p => p.tender?.refNo ?? '', strong: true },
          { key: 'title', header: 'Supply or work', get: p => p.title, wide: true },
          { key: 'head', header: 'Block Grant budget head', get: p => headLabel(s, p.headId) },
          { key: 'estimate', header: 'Estimate', kind: 'money', get: p => purchaseTotal(p), total: true },
          { key: 'deadline', header: 'Bids due', kind: 'date', get: p => p.tender?.deadline ?? '' },
          { key: 'bids', header: 'Bids', kind: 'number', get: p => p.tender?.bids.length ?? 0 },
          { key: 'lowest', header: 'Lowest bid', kind: 'money', get: p => lowestBid(p)?.amount ?? 0, render: p => { const b = lowestBid(p); return b ? <span className="whitespace-nowrap font-semibold">{inr(b.amount)}</span> : <span className="text-mute">—</span>; } },
          { key: 'vendor', header: 'Vendor', get: p => { const v = p.award?.vendorId ?? p.tender?.recommendedVendorId; return v ? vendorName(s, v) : ''; } },
          { key: 'status', header: 'Status', kind: 'status', get: p => p.status },
        ],
        tiles: rs => {
          const awarded = rs.filter(p => p.award);
          return [
            { label: 'Tenders', value: rs.length, sub: 'In this view', tone: 'brand', icon: <Gavel /> },
            { label: 'Estimated value', value: inr(sum(rs.map(purchaseTotal))), sub: 'Requisition estimates', tone: 'sky', icon: <Layers /> },
            { label: 'Awarded', value: awarded.length, sub: inr(sum(awarded.map(p => p.award?.amount ?? 0))) + ' in awards', tone: 'leaf', icon: <BadgeIndianRupee /> },
            { label: 'Bids received', value: sum(rs.map(p => p.tender?.bids.length ?? 0)), sub: `${sum(rs.map(p => p.tender?.bids.filter(b => b.qualified).length ?? 0))} technically qualified`, tone: 'brand', icon: <Users /> },
          ];
        },
        note: 'Each tender belongs to a purchase whose need the Principal approved. Lowest bid counts technically qualified bids only. Vendor is the awarded bidder, or the recommended one while approval is pending.',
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
          { key: 'by', header: 'Desk', get: a => ROLE_LABEL[a.by], render: a => <Pill tone={a.by === 'PRINCIPAL' ? 'brand' : a.by === 'WARDEN' ? 'leaf' : a.by === 'HOSTEL_ACCOUNTANT' ? 'rose' : a.by === 'SUPERINTENDENT' ? 'sky' : 'neutral'}>{ROLE_LABEL[a.by]}</Pill> },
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
        <Card><Empty icon={<FileBarChart />} title="No reports for this desk" body="Reports are available to the Assistant, the Superintendent and the Principal." /></Card>
      </>
    );
  }

  const tiles = built.tiles(shown);
  const totals = built.cols.filter(c => c.total).map(c => ({ key: c.key, header: c.header, value: sum(shown.map(r => Number(c.get(r)))) }));
  const selects = built.filters.selects ?? [];
  // rows under group headings (the budget reports): each group with its rows, in the fixed order of the groups
  const grouping = built.group;
  const groups = grouping ? grouping.order.map(g => ({ group: g, rows: shown.filter(r => grouping.of(r) === g) })).filter(g => g.rows.length > 0) : [];
  /** What a column shows on a subtotal or total line: the sum of a money column, or its own figure for the rows (a percentage). */
  const totalOf = (c: RCol<unknown>, rs: unknown[]): number | undefined => (c.total ? sum(rs.map(r => Number(c.get(r)))) : c.sub ? Math.round(c.sub(rs)) : undefined);
  const csvTotal = (label: string, rs: unknown[]) => built.cols.map((c, i) => totalOf(c, rs) ?? (i === 0 ? label : ''));
  const csvRow = (r: unknown) => built.cols.map(c => { const v = c.get(r); return c.kind === 'pct' ? Math.round(Number(v)) : v; });

  const pickable: Account[] = built.filters.account ? s.accounts.filter(a => built.filters.account!.includes(a.desk)) : [];
  const accountGroups = [...new Set(pickable.map(a => a.group))];
  const headFilterLabel = built.filters.head === 'any' ? 'Head' : 'Budget head';
  const activeFilters: string[] = [
    ...(built.filters.quarter && f.quarter !== 'all' ? [`Quarter Q${f.quarter}`] : []),
    ...(built.filters.range && f.from ? [`From ${fmtDate(f.from)}`] : []),
    ...(built.filters.range && f.to ? [`To ${fmtDate(f.to)}`] : []),
    ...(built.filters.account && f.account !== 'all' ? [`Account: ${accountLabel(s, f.account)}`] : []),
    ...selects.filter(x => f[x.slot] !== 'all').map(x => `${x.label}: ${f[x.slot]}`),
    ...(built.filters.head && f.head !== 'all' ? [f.head.startsWith('cat:') ? `Payment head: ${f.head.slice(4)}` : `Budget head: ${headLabel(s, f.head)}`] : []),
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
      ...(grouping
        ? [...groups.flatMap(g => [[g.group], ...g.rows.map(csvRow), csvTotal(`${g.group} total`, g.rows)]), ...(shown.length ? [csvTotal('Grand total', shown)] : [])]
        : [...shown.map(csvRow), ...(totals.length ? [csvTotal('Total', shown)] : [])]),
    ]);
  };

  const yearStart = fyStart(s.fy);
  const noRows = <Empty icon={<entry.icon />} title="Nothing to report" body={built.empty}>{activeFilters.length > 0 && <Button variant="soft" onClick={() => setF(BLANK)}>Clear filters</Button>}</Empty>;
  const TH = 'whitespace-nowrap bg-ground px-3.5 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl';
  /** A subtotal or grand total line of a grouped report. */
  const totalLine = (label: string, rs: unknown[], grand?: boolean) => (
    <tr>
      {built.cols.map((c, i) => {
        const v = totalOf(c, rs);
        return (
          <td key={c.key} className={cx('px-3.5 py-3 font-semibold first:rounded-l-xl last:rounded-r-xl', grand ? 'bg-brand-tint' : 'bg-ground', rightAligned(c.kind) && 'num text-right', grand && i === 0 && 'font-display text-[15.5px]')}>
            {v === undefined ? (i === 0 ? label : '') : c.kind === 'money' ? <span className="whitespace-nowrap">{inr(v)}</span> : c.kind === 'pct' ? `${v}%` : v}
          </td>
        );
      })}
    </tr>
  );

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
                    <span className={cx('block truncate text-xs', on ? 'text-white/80' : 'text-body')} title={e.blurb}>{e.blurb}</span>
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
              {built.filters.account && (
                <Select aria-label="Account" className="w-[250px] py-2.5" value={f.account} onChange={e => set({ account: e.target.value })}>
                  <option value="all">Account: all</option>
                  {accountGroups.map(g => (
                    <optgroup key={g} label={g}>
                      {pickable.filter(a => a.group === g).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </optgroup>
                  ))}
                </Select>
              )}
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
                <Select aria-label={headFilterLabel} className="w-[250px] py-2.5" value={f.head} onChange={e => set({ head: e.target.value })}>
                  <option value="all">{headFilterLabel}: all</option>
                  {HEAD_GROUPS.map(g => (
                    <optgroup key={g} label={built.filters.head === 'any' ? `Block Grant · ${g}` : g}>
                      {s.heads.filter(h => h.group === g).map(h => <option key={h.id} value={h.id}>{h.code} · {h.name}</option>)}
                    </optgroup>
                  ))}
                  {built.filters.head === 'any' && s.paymentHeads.length > 0 && (
                    <optgroup label="Payment heads of the other accounts">
                      {s.paymentHeads.map(c => <option key={c} value={`cat:${c}`}>{c}</option>)}
                    </optgroup>
                  )}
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

            {grouping ? (
              shown.length === 0 ? noRows : (
                <div className="scroll-thin overflow-x-auto">
                  <table className="w-full border-separate border-spacing-0 text-[14px]">
                    <thead>
                      <tr>{built.cols.map(c => <th key={c.key} className={cx(TH, rightAligned(c.kind) ? 'text-right' : 'text-left')}>{c.header}</th>)}</tr>
                    </thead>
                    <tbody>
                      {groups.map(g => (
                        <Fragment key={g.group}>
                          <tr>
                            <td colSpan={built.cols.length} className="px-3.5 pb-1.5 pt-4">
                              <span className="font-display text-[15px] font-semibold">{g.group}</span>
                              <span className="ml-2 text-[12.5px] text-body">{g.rows.length} {g.rows.length === 1 ? 'head' : 'heads'}</span>
                            </td>
                          </tr>
                          {g.rows.map(r => (
                            <tr key={built.rowKey(r)} className="group">
                              {built.cols.map(c => (
                                <td key={c.key} className={cx('px-3.5 py-2.5 align-middle transition group-hover:bg-[#FAF9FD] first:rounded-l-xl last:rounded-r-xl', rightAligned(c.kind) && 'num text-right')}>{c.render ? c.render(r) : cell(c, r)}</td>
                              ))}
                            </tr>
                          ))}
                          {totalLine(`${g.group} total`, g.rows)}
                        </Fragment>
                      ))}
                      <tr><td colSpan={built.cols.length} className="h-3" /></tr>
                      {totalLine('Grand total', shown, true)}
                    </tbody>
                  </table>
                </div>
              )
            ) : (
              <DataTable
                key={entry.id}
                rows={shown}
                columns={columns}
                rowKey={built.rowKey}
                pageSize={built.pageSize ?? 10}
                empty={noRows}
              />
            )}

            {!grouping && totals.length > 0 && shown.length > 0 && (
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
