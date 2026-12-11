import { useMemo, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, FileBarChart, HandCoins, ReceiptIndianRupee, Scale, Users } from 'lucide-react';
import { useStore } from '../../lib/store';
import { accountLabel, accountRows, receiptRows } from '../../lib/selectors';
import { accountsFlow, accountsTotal } from '../../lib/details';
import { MONTHS, downloadCsv, fmtDate, fyMonthIndex, fyStart, inr, inrShort, pct } from '../../lib/format';
import type { ExpenseStatus } from '../../lib/types';
import { PageHeader } from '../../layout/PageHeader';
import { HostelAccountsCard } from '../../components/FundsWidget';
import { Button, Card, Empty, Field, HEX, Input, Select, StatusPill, cx, toast } from '../../ui';

const HOSTELS = ['Boys Hostel A', 'Boys Hostel B', 'Girls Hostel'];
const STATUSES: ExpenseStatus[] = ['Paid', 'Approved', 'Pending Principal Approval', 'Pending Verification', 'Returned', 'Rejected'];

// Internal ids keep the old names: 'collection' is the receipts report, 'expense' is the payments report.
type ReportId = 'collection' | 'expense' | 'students' | 'summary';
const REPORTS: { id: ReportId; title: string; body: string; icon: ReactNode }[] = [
  { id: 'collection', title: 'Receipts report', body: 'Money received, by receipt head, by month or receipt by receipt', icon: <HandCoins /> },
  { id: 'expense', title: 'Payments report', body: 'Hostel payments by payment head, status and date', icon: <ReceiptIndianRupee /> },
  { id: 'students', title: 'Student-wise statement', body: 'What each student has paid and when they last paid', icon: <Users /> },
  { id: 'summary', title: 'Monthly summary', body: 'Receipts, payments and closing balance of all hostel accounts together, month by month', icon: <Scale /> },
];

// One structure feeds both the table on screen and the CSV, so the export is exactly what is shown.
type Cell = string | number | { money: number } | { status: string };
interface Sheet { headers: { label: string; right?: boolean; wrap?: boolean }[]; rows: Cell[][]; footer?: Cell[] }
const csvValue = (c: Cell): string | number => (typeof c === 'object' ? ('money' in c ? c.money : c.status) : c);
const money = (n: number): Cell => ({ money: n });
function CellView({ cell }: { cell: Cell }) {
  if (typeof cell === 'object') return 'money' in cell ? <span className="num whitespace-nowrap">{inr(cell.money)}</span> : <StatusPill status={cell.status} />;
  return <>{cell}</>;
}

const monthLabel = (ym: string) => `${MONTHS[fyMonthIndex(ym + '-01')]} ${ym.slice(0, 4)}`;

function Segment<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="inline-flex rounded-full bg-ground p-1">
      {options.map(o => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)} className={cx('rounded-full px-4 py-2 text-[13px] font-semibold transition', value === o.id ? 'bg-white text-ink' : 'text-body hover:text-ink')}>{o.label}</button>
      ))}
    </div>
  );
}

function Figure({ label, value, tone = 'ground' }: { label: string; value: ReactNode; tone?: 'ground' | 'leaf' | 'amber' | 'solid' }) {
  return (
    <div className={cx('rounded-tile px-5 py-4', tone === 'ground' && 'bg-ground', tone === 'leaf' && 'bg-leaf-tint', tone === 'amber' && 'bg-amber-tint', tone === 'solid' && 'bg-leaf text-white')}>
      <div className={cx('text-[12.5px] font-semibold', tone === 'solid' ? 'text-white/90' : 'text-body')}>{label}</div>
      <div className="num mt-1 whitespace-nowrap font-display text-[22px] font-semibold leading-tight tracking-tight">{value}</div>
    </div>
  );
}

function ChartTip({ active, payload, label }: { active?: boolean; label?: string; payload?: { name?: string; value?: number; color?: string }[] }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-2xl bg-ink px-3.5 py-3 text-[13px] text-white">
      <div className="mb-1 text-[12.5px] text-[#C9C6E0]">{label}</div>
      {payload.map(p => (
        <div key={p.name} className="flex items-center gap-2 py-0.5">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span>{p.name}</span>
          <span className="num ml-auto pl-5 font-semibold">{inr(p.value ?? 0)}</span>
        </div>
      ))}
    </div>
  );
}

export default function HostelReports() {
  const s = useStore();
  const start = fyStart(s.fy);

  const [report, setReport] = useState<ReportId>('collection');
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(s.today);
  const [hostel, setHostel] = useState('All');
  const [status, setStatus] = useState<'All' | ExpenseStatus>('Paid');
  const [category, setCategory] = useState('All');
  const [receiptHead, setReceiptHead] = useState('All');
  const [collectionView, setCollectionView] = useState<'head' | 'month' | 'receipts'>('head');
  const [expenseView, setExpenseView] = useState<'category' | 'list'>('category');

  const studentById = useMemo(() => new Map(s.students.map(x => [x.id, x])), [s.students]);
  const inRange = (d: string) => (!from || d >= from) && (!to || d <= to);
  const badRange = !!from && !!to && from > to;
  const rangeText = `${from ? fmtDate(from) : 'the start'} to ${to ? fmtDate(to) : 'today'}`;

  // The hostel keeps several accounts; every report here covers all of them.
  const accounts = useMemo(() => accountRows(s, 'HOSTEL'), [s]);

  // ───────── receipts report ─────────
  // Every posted hostel receipt in every hostel account, under every receipt head: from students (kept as collections) and from anyone else.
  // A receipt that is not from a student belongs to no hostel, so choosing one hostel leaves it out.
  const receiptHeads = useMemo(() => s.receiptHeads.filter(h => h.desk === 'HOSTEL'), [s.receiptHeads]);
  const collections = useMemo(
    () => {
      const collectionById = new Map(s.collections.map(c => [c.id, c]));
      return accounts.flatMap(a => receiptRows(s, a.account.id))
        .filter(r => r.status === 'Posted' && inRange(r.date) && (receiptHead === 'All' || r.headId === receiptHead))
        .map(r => ({ ...r, account: accountLabel(s, r.fund), student: r.source === 'collection' ? studentById.get(collectionById.get(r.id)?.studentId ?? '') : undefined }))
        .filter(r => hostel === 'All' || r.student?.hostel === hostel)
        .sort((a, b) => a.date.localeCompare(b.date) || a.receiptNo.localeCompare(b.receiptNo)); // oldest first, as a report reads
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s, accounts, studentById, from, to, hostel, receiptHead],
  );
  const collectionSum = collections.reduce((a, c) => a + c.amount, 0);
  const collectionStudents = new Set(collections.filter(c => c.student).map(c => c.student!.id)).size;

  // ───────── payments report ─────────
  const expenses = useMemo(
    () => s.expenses.filter(e => inRange(e.date) && (status === 'All' || e.status === status) && (category === 'All' || e.category === category)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.expenses, from, to, status, category],
  );
  const expenseSum = expenses.reduce((a, e) => a + e.amount, 0);
  const postedSum = expenses.filter(e => e.status === 'Paid').reduce((a, e) => a + e.amount, 0);
  const categories = useMemo(() => [...new Set([...s.expenseHeads, ...s.expenses.map(e => e.category)])], [s.expenseHeads, s.expenses]);

  // ───────── student statement ─────────
  const statement = useMemo(() => s.students
    .filter(st => hostel === 'All' || st.hostel === hostel)
    .map(st => {
      const mine = s.collections.filter(c => c.studentId === st.id);
      return { st, receipts: mine.length, paid: mine.reduce((a, c) => a + c.amount, 0), last: mine.reduce((a, c) => (c.date > a ? c.date : a), '') };
    }), [s.students, s.collections, hostel]);

  // ───────── monthly summary ─────────
  // all hostel accounts added up
  const f = useMemo(() => accountsTotal(accounts), [accounts]);
  const flow = useMemo(() => {
    const y0 = +s.fy.slice(0, 4);
    return accountsFlow(s, accounts.map(a => a.account.id)).map((m, i) => ({ ...m, label: `${m.month} ${i < 9 ? y0 : y0 + 1}`, closing: f.opening + m.received - m.spent + m.moved }));
  }, [s, accounts, f.opening]);

  const sheet: Sheet = useMemo(() => {
    if (report === 'collection') {
      const receiptCount = `${collections.length} ${collections.length === 1 ? 'receipt' : 'receipts'}`;
      if (collectionView === 'head') {
        const groups = new Map<string, { name: string; n: number; amount: number }>();
        collections.forEach(c => { const g = groups.get(c.headId) ?? { name: c.headName, n: 0, amount: 0 }; g.n++; g.amount += c.amount; groups.set(c.headId, g); });
        return {
          headers: [{ label: 'Receipt head' }, { label: 'Receipts', right: true }, { label: 'Share', right: true }, { label: 'Amount received', right: true }],
          rows: [...groups.values()].sort((a, b) => b.amount - a.amount).map(g => [g.name, g.n, `${pct(g.amount, collectionSum)}%`, money(g.amount)]),
          footer: ['Total', collections.length, collections.length ? '100%' : '0%', money(collectionSum)],
        };
      }
      if (collectionView === 'month') {
        const months = [...new Set(collections.map(c => c.date.slice(0, 7)))].sort();
        return {
          headers: [{ label: 'Month' }, { label: 'Receipts', right: true }, { label: 'Students who paid', right: true }, { label: 'Amount received', right: true }],
          rows: months.map(m => {
            const mine = collections.filter(c => c.date.slice(0, 7) === m);
            return [monthLabel(m), mine.length, new Set(mine.filter(c => c.student).map(c => c.student!.id)).size, money(mine.reduce((a, c) => a + c.amount, 0))];
          }),
          footer: ['Total', collections.length, collectionStudents, money(collectionSum)],
        };
      }
      return {
        headers: [{ label: 'Receipt no' }, { label: 'Date' }, { label: 'Account' }, { label: 'Receipt head' }, { label: 'Received from' }, { label: 'Student ID' }, { label: 'Hostel' }, { label: 'Room' }, { label: 'Description', wrap: true }, { label: 'Mode' }, { label: 'Document' }, { label: 'Amount', right: true }],
        rows: collections.map(c => [c.receiptNo, fmtDate(c.date), c.account, c.headName, c.from || '—', c.student?.roll ?? '—', c.student?.hostel ?? '—', c.student?.room ?? '—', c.description, c.mode, c.document ?? 'Not attached', money(c.amount)]),
        footer: ['Total', '', '', '', '', '', '', '', '', '', receiptCount, money(collectionSum)],
      };
    }
    if (report === 'expense') {
      if (expenseView === 'category') {
        const groups = new Map<string, { n: number; amount: number }>();
        expenses.forEach(e => { const g = groups.get(e.category) ?? { n: 0, amount: 0 }; g.n++; g.amount += e.amount; groups.set(e.category, g); });
        return {
          headers: [{ label: 'Payment head' }, { label: 'Payments', right: true }, { label: 'Share', right: true }, { label: 'Amount', right: true }],
          rows: [...groups.entries()].sort((a, b) => b[1].amount - a[1].amount).map(([name, g]) => [name, g.n, `${pct(g.amount, expenseSum)}%`, money(g.amount)]),
          footer: ['Total', expenses.length, expenses.length ? '100%' : '0%', money(expenseSum)],
        };
      }
      return {
        headers: [{ label: 'Payment no' }, { label: 'Date' }, { label: 'Account' }, { label: 'Payment head' }, { label: 'Description', wrap: true }, { label: 'Vendor' }, { label: 'Document' }, { label: 'Status' }, { label: 'Amount', right: true }],
        rows: expenses.map(e => [e.expNo, fmtDate(e.date), accountLabel(s, e.fund), e.category, e.description, e.vendor || '—', e.document ?? 'Not attached', { status: e.status }, money(e.amount)]),
        footer: ['Total', '', '', '', '', '', '', `${expenses.length} ${expenses.length === 1 ? 'payment' : 'payments'}`, money(expenseSum)],
      };
    }
    if (report === 'students') {
      return {
        headers: [{ label: 'Student ID' }, { label: 'Student' }, { label: 'Department' }, { label: 'Hostel' }, { label: 'Room' }, { label: 'Status' }, { label: 'Receipts', right: true }, { label: 'Last paid on' }, { label: 'Total paid', right: true }],
        rows: statement.map(x => [x.st.roll, x.st.name, x.st.dept, x.st.hostel, x.st.room, { status: x.st.active ? 'Active' : 'Inactive' }, x.receipts, x.last ? fmtDate(x.last) : 'Not paid yet', money(x.paid)]),
        footer: ['Total', `${statement.length} students`, '', '', '', '', statement.reduce((a, x) => a + x.receipts, 0), '', money(statement.reduce((a, x) => a + x.paid, 0))],
      };
    }
    const last = flow[flow.length - 1];
    return {
      headers: [{ label: 'Month' }, { label: 'Receipts', right: true }, { label: 'Payments', right: true }, { label: 'Net for the month', right: true }, { label: 'Closing balance', right: true }],
      rows: flow.map(m => [m.label, money(m.inMonth), money(m.outMonth), money(m.inMonth - m.outMonth), money(m.closing)]),
      footer: ['Total', money(last?.received ?? 0), money(last?.spent ?? 0), money((last?.received ?? 0) - (last?.spent ?? 0)), money(last?.closing ?? f.opening)],
    };
  }, [report, collectionView, expenseView, collections, collectionStudents, collectionSum, expenses, expenseSum, statement, flow, studentById, f.opening, s.accounts]);

  const meta = REPORTS.find(r => r.id === report)!;
  const filename = report === 'collection' ? `hostel-receipts-${collectionView === 'head' ? 'by-head' : collectionView === 'month' ? 'by-month' : 'list'}-${from}-to-${to}.csv`
    : report === 'expense' ? `hostel-payments-${expenseView === 'category' ? 'by-head' : 'list'}-${from}-to-${to}.csv`
    : report === 'students' ? `hostel-student-statement-${s.today}.csv`
    : `hostel-monthly-summary-${s.today}.csv`;
  const exportCsv = () => {
    downloadCsv(filename, [sheet.headers.map(h => h.label), ...sheet.rows.map(r => r.map(csvValue)), ...(sheet.footer ? [sheet.footer.map(csvValue)] : [])]);
    toast(`Exported ${sheet.rows.length} ${sheet.rows.length === 1 ? 'row' : 'rows'} to ${filename}`);
  };

  const dateFilters = (
    <>
      <Field label="From"><Input type="date" min={start} max={s.today} value={from} onChange={e => setFrom(e.target.value)} className="!bg-white" /></Field>
      <Field label="To"><Input type="date" min={start} max={s.today} value={to} onChange={e => setTo(e.target.value)} className="!bg-white" /></Field>
    </>
  );
  const hostelFilter = (
    <Field label="Hostel">
      <Select value={hostel} onChange={e => setHostel(e.target.value)} className="!bg-white">
        <option value="All">All hostels</option>
        {HOSTELS.map(h => <option key={h}>{h}</option>)}
      </Select>
    </Field>
  );
  const receiptHeadFilter = (
    <Field label="Receipt head">
      <Select value={receiptHead} onChange={e => setReceiptHead(e.target.value)} className="!bg-white">
        <option value="All">All receipt heads</option>
        {receiptHeads.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
      </Select>
    </Field>
  );

  return (
    <div>
      <PageHeader title="Hostel reports" subtitle={`${accounts.length === 1 ? 'The hostel account' : `All ${accounts.length} hostel accounts`}. Every report can be exported exactly as it is shown.`} />

      {/* pick a report */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {REPORTS.map(r => {
          const on = r.id === report;
          return (
            <button key={r.id} type="button" aria-pressed={on} onClick={() => setReport(r.id)}
              className={cx('flex min-h-[132px] flex-col rounded-[26px] p-[18px] text-left transition', on ? 'bg-leaf text-white' : 'bg-white text-ink hover:bg-leaf-tint')}>
              <span className={cx('grid h-9 w-9 place-items-center rounded-xl [&>svg]:h-[17px] [&>svg]:w-[17px]', on ? 'bg-white/20 text-white' : 'bg-leaf-tint text-leaf')}>{r.icon}</span>
              <span className="mt-auto pt-3.5 font-display text-[17px] font-semibold leading-tight tracking-tight">{r.title}</span>
              <span className={cx('mt-1 text-[12.5px] leading-snug', on ? 'text-white/90' : 'text-body')}>{r.body}</span>
            </button>
          );
        })}
      </div>

      <Card className="mt-4">
        <div className="mb-4 flex flex-wrap items-start gap-3">
          <div className="min-w-0">
            <h3 className="text-[19px] font-semibold tracking-tight">{meta.title}</h3>
            <div className="mt-0.5 text-[13.5px] text-body">
              {report === 'collection' && `Receipts dated ${rangeText}${receiptHead === 'All' ? '' : ` · ${receiptHeads.find(h => h.id === receiptHead)?.name ?? 'one receipt head'}`}${hostel === 'All' ? '' : ` · students of ${hostel} only`}`}
              {report === 'expense' && `Payments dated ${rangeText} · ${status === 'All' ? 'every status' : status}${category === 'All' ? '' : ` · ${category}`}`}
              {report === 'students' && `Every student on the register${hostel === 'All' ? '' : ` in ${hostel}`} · as on ${fmtDate(s.today)}`}
              {report === 'summary' && `${accounts.length === 1 ? accountLabel(s, accounts[0].account.id) : `All ${accounts.length} hostel accounts together`}, from ${fmtDate(start)} to ${fmtDate(s.today)}`}
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {report === 'collection' && <Segment value={collectionView} onChange={setCollectionView} options={[{ id: 'head', label: 'Totals by head' }, { id: 'month', label: 'Totals by month' }, { id: 'receipts', label: 'Every receipt' }]} />}
            {report === 'expense' && <Segment value={expenseView} onChange={setExpenseView} options={[{ id: 'category', label: 'Totals by head' }, { id: 'list', label: 'Every payment' }]} />}
            <Button icon={<Download />} disabled={sheet.rows.length === 0} onClick={exportCsv}>Export CSV</Button>
          </div>
        </div>

        {/* filters */}
        {report !== 'summary' && (
          <div className="mb-4 grid grid-cols-1 gap-3 rounded-tile bg-ground p-4 sm:grid-cols-2 lg:grid-cols-4">
            {report === 'collection' && <>{dateFilters}{receiptHeadFilter}{hostelFilter}</>}
            {report === 'expense' && <>
              {dateFilters}
              <Field label="Status">
                <Select value={status} onChange={e => setStatus(e.target.value as 'All' | ExpenseStatus)} className="!bg-white">
                  <option value="All">Every status</option>
                  {STATUSES.map(x => <option key={x}>{x}</option>)}
                </Select>
              </Field>
              <Field label="Payment head">
                <Select value={category} onChange={e => setCategory(e.target.value)} className="!bg-white">
                  <option value="All">All payment heads</option>
                  {categories.map(c => <option key={c}>{c}</option>)}
                </Select>
              </Field>
            </>}
            {report === 'students' && hostelFilter}
          </div>
        )}

        {/* headline figures */}
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {report === 'collection' && <>
            <Figure tone="solid" label="Received in this period" value={inr(collectionSum)} />
            <Figure tone="leaf" label="Receipts" value={collections.length} />
            <Figure label="Students who paid" value={collectionStudents} />
          </>}
          {report === 'expense' && <>
            <Figure tone="solid" label={status === 'All' ? 'Submitted in this period' : `${status === 'Pending Principal Approval' ? 'With the Principal' : status === 'Pending Verification' ? 'With the Warden' : status} in this period`} value={inr(expenseSum)} />
            <Figure tone="leaf" label="Of this, approved and posted" value={inr(postedSum)} />
            <Figure tone={expenseSum - postedSum > 0 ? 'amber' : 'ground'} label="Not posted to the account" value={inr(expenseSum - postedSum)} />
          </>}
          {report === 'students' && <>
            <Figure tone="solid" label="Total paid" value={inr(statement.reduce((a, x) => a + x.paid, 0))} />
            <Figure tone="leaf" label="Students in this statement" value={statement.length} />
            <Figure tone={statement.some(x => x.receipts === 0) ? 'amber' : 'ground'} label="Have not paid yet" value={statement.filter(x => x.receipts === 0).length} />
          </>}
          {report === 'summary' && <>
            <Figure tone="leaf" label="Receipts this year" value={inr(flow[flow.length - 1]?.received ?? 0)} />
            <Figure label="Payments this year" value={inr(flow[flow.length - 1]?.spent ?? 0)} />
            <Figure tone="solid" label="Balance today" value={inr(f.balance)} />
          </>}
        </div>

        {report === 'expense' && status !== 'Paid' && (
          <p className="mb-4 rounded-2xl bg-sky-tint px-4 py-3 text-[13px] text-ink">Only paid payments are posted to the hostel account they are paid from. Payments with the Warden or the Principal, approved but not yet paid, or returned are not posted yet, and rejected payments never are.</p>
        )}

        {report === 'summary' && flow.some(m => m.inMonth > 0 || m.outMonth > 0) && (
          <div className="mb-4 rounded-tile bg-ground p-4">
            <div className="mb-2 flex items-center gap-4 px-1 text-[12.5px] text-body">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-leaf" />Receipts</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-coral" />Payments</span>
            </div>
            <div className="h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={flow} barGap={4} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#E4E1EF" vertical={false} />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: HEX.body }} />
                  <YAxis axisLine={false} tickLine={false} width={68} tick={{ fontSize: 12, fill: HEX.body }} tickFormatter={(v: number) => inrShort(v)} />
                  <Tooltip cursor={{ fill: '#ECEAF5' }} content={<ChartTip />} />
                  <Bar name="Receipts" dataKey="inMonth" fill={HEX.leaf} radius={[8, 8, 0, 0]} maxBarSize={26} />
                  <Bar name="Payments" dataKey="outMonth" fill={HEX.coral} radius={[8, 8, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* the report itself */}
        {badRange ? (
          <Empty icon={<FileBarChart />} title="The dates are the wrong way round" body="Choose a From date that is on or before the To date." />
        ) : sheet.rows.length === 0 ? (
          <Empty icon={<FileBarChart />} title="Nothing to report for this selection" body={report === 'students' ? 'Add students in Student management to build this statement.' : 'Widen the dates or change the filters to see entries.'} />
        ) : (
          <div className="scroll-thin max-h-[560px] overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-[14px]">
              <thead>
                <tr>
                  {sheet.headers.map(h => (
                    <th key={h.label} className={cx('sticky top-0 z-10 whitespace-nowrap bg-ground px-3.5 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl', h.right ? 'text-right' : 'text-left')}>{h.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((r, i) => (
                  <tr key={i} className="group">
                    {r.map((c, j) => (
                      <td key={j} className={cx('px-3.5 py-2.5 align-middle transition group-hover:bg-[#FAF9FD] first:rounded-l-xl first:font-semibold last:rounded-r-xl', sheet.headers[j]?.right && 'num text-right', sheet.headers[j]?.wrap ? 'min-w-[180px]' : 'whitespace-nowrap', typeof c === 'object' && 'money' in c && 'font-semibold')}>
                        <CellView cell={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {sheet.footer && (
                <tfoot>
                  <tr>
                    {sheet.footer.map((c, j) => (
                      <td key={j} className={cx('sticky bottom-0 bg-leaf-tint px-3.5 py-3 font-semibold first:rounded-l-xl last:rounded-r-xl', sheet.headers[j]?.right && 'num text-right', typeof c === 'object' && 'font-display text-[15px]')}>
                        <CellView cell={c} />
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </Card>

      {/* each hostel account, with a way into its own statement */}
      <HostelAccountsCard className="mt-4" />
    </div>
  );
}
