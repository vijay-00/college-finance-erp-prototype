import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, CircleCheck, CornerUpLeft, Eye, HandCoins, Hourglass, Paperclip, PiggyBank, ReceiptIndianRupee, TrendingDown, Users, Wallet, X } from 'lucide-react';
import { useStore } from '../../lib/store';
import { accountLabel, accountRows, hostelByCategory, receiptHeadName, receiptsPaymentsAccount, studentPaid, type RpLine } from '../../lib/selectors';
import { accountsFlow, accountsTotal } from '../../lib/details';
import { HOSTEL_FEES_HEAD } from '../../lib/seed';
import { fmtDate, inr, inrShort, pct } from '../../lib/format';
import { ROLE_PERSON, type ExpenseStatus, type HostelExpense, type Student } from '../../lib/types';
import { PageHeader } from '../../layout/PageHeader';
import { HostelAccountsCard } from '../../components/FundsWidget';
import { Button, Card, CardTitle, DataTable, Empty, HEX, KeyValue, Modal, Pill, Select, Stat, StatusPill, Tabs, Timeline, type Column } from '../../ui';

// The Principal's read-only view of the hostel accounts: the figures are all hostel accounts together, and the
// "Hostel accounts" card shows each one. A hostel payment is kept as a HostelExpense underneath (s.expenses);
// its payment head is the `category` field and the account it is paid from is the `fund` field.
type View = 'expenses' | 'students';
type StudentRow = Student & { paid: number; receipts: number; last: string };
const STATUSES: ExpenseStatus[] = ['Pending Verification', 'Pending Principal Approval', 'Approved', 'Paid', 'Returned', 'Rejected'];

/** Remarks of whoever sent it back: you, or the Warden at verification. */
const yourRemarks = (e: HostelExpense) => { const h = [...e.history].reverse().find(x => (x.by === 'PRINCIPAL' || x.by === 'WARDEN') && /^(Returned|Rejected)/.test(x.action)); return h ? `${h.by === 'WARDEN' ? 'Warden: ' : ''}${h.remarks ?? ''}` : ''; };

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

export default function HostelOverview() {
  const s = useStore();
  const nav = useNavigate();

  const [view, setView] = useState<View>('expenses');
  const [status, setStatus] = useState<'All' | ExpenseStatus>('All');
  const [expenseId, setExpenseId] = useState<string | null>(null);
  const [studentId, setStudentId] = useState<string | null>(null);

  const accounts = useMemo(() => accountRows(s, 'HOSTEL'), [s]);
  const many = accounts.length > 1;
  const f = useMemo(() => accountsTotal(accounts), [accounts]);
  const flow = useMemo(() => accountsFlow(s, accounts.map(a => a.account.id)), [s, accounts]);
  const byCategory = useMemo(() => hostelByCategory(s), [s]);
  const categoryTotal = byCategory.reduce((a, c) => a + c.amount, 0);
  const categoryMax = byCategory[0]?.amount ?? 0;
  const hasFlow = flow.some(m => m.inMonth > 0 || m.outMonth > 0);

  // Receipts by head, straight from the ledger, so they add up to the Receipts figure
  // and a receipt under a head the Hostel accountant added is never left out.
  const receiptLines = useMemo(() => {
    // the same head in two hostel accounts is one line
    const byHead = new Map<string, RpLine>();
    for (const a of accounts) {
      for (const r of receiptsPaymentsAccount(s, a.account.id).receipts) {
        const line = byHead.get(r.account) ?? { ...r, amount: 0, count: 0 };
        line.amount += r.amount; line.count += r.count; byHead.set(r.account, line);
      }
    }
    const lines = [...byHead.values()]
      .map(r => ({ ...r, label: s.receiptHeads.find(h => h.desk === 'HOSTEL' && h.account === r.account)?.name ?? r.label }))
      .sort((a, b) => b.amount - a.amount);
    return { lines, total: lines.reduce((a, r) => a + r.amount, 0), count: lines.reduce((a, r) => a + r.count, 0) };
  }, [s, accounts]);

  const expenses = useMemo(() => s.expenses.slice().reverse(), [s.expenses]);
  const shownExpenses = useMemo(() => (status === 'All' ? expenses : expenses.filter(e => e.status === status)), [expenses, status]);
  const waiting = expenses.filter(e => e.status === 'Pending Principal Approval');
  const oldestWaiting = waiting[waiting.length - 1];

  const students: StudentRow[] = useMemo(() => s.students.map(st => {
    const mine = s.collections.filter(c => c.studentId === st.id);
    return { ...st, paid: studentPaid(s, st.id), receipts: mine.length, last: mine.reduce((a, c) => (c.date > a ? c.date : a), '') };
  }), [s]);
  const active = students.filter(x => x.active).length;
  const notPaid = students.filter(x => x.active && x.receipts === 0).length;

  const expense = expenseId ? s.expenses.find(e => e.id === expenseId) : undefined;
  const expenseVoucher = expense ? s.journals.find(j => j.refType === 'Expense' && j.refId === expense.id) : undefined;
  const student = studentId ? students.find(x => x.id === studentId) : undefined;
  const studentReceipts = useMemo(() => (studentId ? s.collections.filter(c => c.studentId === studentId).slice().reverse() : []), [s.collections, studentId]);

  const expenseColumns: Column<HostelExpense>[] = [
    { key: 'expNo', header: 'Payment no', sort: e => e.expNo, render: e => <span className="num whitespace-nowrap font-semibold">{e.expNo}</span> },
    { key: 'date', header: 'Date', sort: e => e.date, render: e => <span className="whitespace-nowrap text-body">{fmtDate(e.date)}</span> },
    { key: 'account', header: 'Account', sort: e => accountLabel(s, e.fund), render: e => <span className="whitespace-nowrap text-body">{accountLabel(s, e.fund)}</span> },
    { key: 'category', header: 'Payment head', sort: e => e.category, render: e => e.category },
    { key: 'description', header: 'Description', render: e => <span className="block min-w-[150px] font-medium">{e.description}</span> },
    { key: 'vendor', header: 'Vendor', sort: e => e.vendor, render: e => <span className="whitespace-nowrap text-body">{e.vendor || '—'}</span> },
    { key: 'document', header: 'Document', sort: e => (e.document ? 0 : 1), render: e => e.document
      ? <span title={e.document} aria-label={`Attached: ${e.document}`} className="inline-grid h-7 w-7 place-items-center rounded-full bg-leaf-tint text-leaf"><Paperclip className="h-3.5 w-3.5" /></span>
      : <span className="text-[12.5px] text-mute">None</span> },
    { key: 'amount', header: 'Amount', align: 'right', sort: e => e.amount, render: e => <span className="font-semibold">{inr(e.amount)}</span> },
    { key: 'status', header: 'Status', sort: e => e.status, render: e => <StatusPill status={e.status} /> },
  ];
  const studentColumns: Column<StudentRow>[] = [
    { key: 'roll', header: 'Student ID', sort: r => r.roll, render: r => <span className="num font-semibold">{r.roll}</span> },
    { key: 'name', header: 'Name', sort: r => r.name, render: r => <span className="whitespace-nowrap font-medium">{r.name}</span> },
    { key: 'dept', header: 'Department', sort: r => r.dept, render: r => r.dept },
    { key: 'hostel', header: 'Hostel', sort: r => r.hostel, render: r => <span className="whitespace-nowrap">{r.hostel}</span> },
    { key: 'room', header: 'Room', sort: r => r.room, render: r => <span className="num">{r.room}</span> },
    { key: 'status', header: 'Status', sort: r => (r.active ? 0 : 1), render: r => <StatusPill status={r.active ? 'Active' : 'Inactive'} /> },
    { key: 'receipts', header: 'Receipts', align: 'right', sort: r => r.receipts, render: r => r.receipts },
    { key: 'last', header: 'Last paid on', sort: r => r.last, render: r => <span className="whitespace-nowrap text-body">{r.last ? fmtDate(r.last) : 'Not paid yet'}</span> },
    { key: 'paid', header: 'Total paid', align: 'right', sort: r => r.paid, render: r => <span className="font-semibold">{inr(r.paid)}</span> },
  ];

  return (
    <div>
      <PageHeader title="Hostel management" subtitle={`${many ? `${accounts.length} hostel accounts` : 'Hostel account'} kept by the Hostel accountant, ${ROLE_PERSON.HOSTEL_ACCOUNTANT}, and verified by the Warden, ${ROLE_PERSON.WARDEN}`}>
        <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-medium text-body"><Eye className="h-4 w-4" />Read-only view</span>
      </PageHeader>

      {/* the four hostel figures: every hostel account together */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="sky" label="Opening balance" value={inr(f.opening)} sub={`All ${accounts.length} hostel ${accounts.length === 1 ? 'account' : 'accounts'} · brought forward on 1 April`} icon={<PiggyBank />} />
        <Stat tone="leaf" label="Receipts" value={inr(f.moneyIn)} sub={`${receiptLines.count} ${receiptLines.count === 1 ? 'receipt' : 'receipts'} this year`} icon={<HandCoins />} />
        <Stat tone="amber" label="Payments" value={inr(f.spent)} sub={`${Math.round(f.spentPct)}% of opening balance + receipts`} icon={<TrendingDown />} />
        <Stat tone="leaf" solid label="Balance" value={inr(f.balance)} sub="Opening balance + receipts − payments" icon={<Wallet />} />
      </div>

      {/* your desk, free balance, strength */}
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="flex flex-col rounded-[26px] bg-sun p-[18px] lg:col-span-6">
          <div className="flex items-start gap-3">
            <div>
              <div className="text-[13.5px] font-semibold text-[#5B4A1E]">Waiting for your approval</div>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className="num font-display text-[30px] font-semibold leading-none tracking-tight">{inr(f.pending)}</span>
                <span className="text-[13.5px] font-semibold text-[#5B4A1E]">{waiting.length === 0 ? 'nothing pending' : `in ${waiting.length} ${waiting.length === 1 ? 'payment' : 'payments'}`}</span>
              </div>
            </div>
            <span className="ml-auto grid h-9 w-9 flex-none place-items-center rounded-full bg-white/80 text-ink"><Hourglass className="h-[17px] w-[17px]" /></span>
          </div>
          <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
            <p className="min-w-0 flex-1 basis-[220px] text-[13px] leading-snug text-[#5B4A1E]">
              {waiting.length === 0
                ? 'No hostel payment is waiting. Payments the Warden verifies appear here.'
                : `Verified by the Warden${oldestWaiting ? `, the oldest on ${fmtDate(oldestWaiting.date)}` : ''}. Nothing is posted to a hostel account until it is approved and paid.`}
            </p>
            <Button variant="ink" onClick={() => nav('/principal/approvals?tab=hostel')}>Open hostel approvals<ArrowRight /></Button>
          </div>
        </div>
        <div className="grid lg:col-span-3">
          <Stat tone="leaf" label="Free to spend" value={inr(f.available)} sub="Balance − waiting for your approval" icon={<Wallet />} />
        </div>
        <div className="grid lg:col-span-3">
          <Stat tone="sky" label="Hostel students" value={active} sub={notPaid === 0 ? 'Every active student has paid' : `${notPaid} active ${notPaid === 1 ? 'student has' : 'students have'} not paid yet`} icon={<Users />} />
        </div>
      </div>

      {/* each hostel account */}
      <HostelAccountsCard className="mt-4" />

      {/* charts */}
      <div className="mt-4 grid grid-cols-12 gap-4">
        <Card className="col-span-12 xl:col-span-7">
          <CardTitle title="Receipts and payments by month" note={many ? 'Money into and out of the hostel accounts, all accounts together' : 'Money into and out of the hostel account'}>
            <div className="flex items-center gap-4 text-[12.5px] text-body">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-leaf" />Receipts</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-coral" />Payments</span>
            </div>
          </CardTitle>
          {hasFlow ? (
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={flow} barGap={4} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={HEX.grid} vertical={false} />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: HEX.body }} />
                  <YAxis axisLine={false} tickLine={false} width={68} tick={{ fontSize: 12, fill: HEX.body }} tickFormatter={(v: number) => inrShort(v)} />
                  <Tooltip cursor={{ fill: '#F4F3F8' }} content={<ChartTip />} />
                  <Bar name="Receipts" dataKey="inMonth" fill={HEX.leaf} radius={[8, 8, 0, 0]} maxBarSize={26} />
                  <Bar name="Payments" dataKey="outMonth" fill={HEX.coral} radius={[8, 8, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty icon={<HandCoins />} title="No money has moved yet" body="The chart starts when the Hostel accountant records the first hostel receipt." />
          )}
        </Card>

        <Card className="col-span-12 xl:col-span-5">
          <CardTitle title="Approved payments by head" note={categoryTotal > 0 ? `${inr(categoryTotal)} approved by you and posted` : 'Approved payments only'} />
          {byCategory.length === 0 ? (
            <Empty icon={<ReceiptIndianRupee />} title="No approved payments yet" body="Payment heads appear here once you approve a hostel payment." />
          ) : (
            <ul className="space-y-3">
              {byCategory.slice(0, 7).map(c => (
                <li key={c.category}>
                  <div className="mb-1.5 flex items-baseline gap-2 text-[13.5px]">
                    <span className="font-medium text-ink">{c.category}</span>
                    <span className="text-xs text-mute">{pct(c.amount, categoryTotal)}%</span>
                    <span className="num ml-auto font-semibold text-ink">{inr(c.amount)}</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-[#EFEDF8]">
                    <div className="h-full rounded-full bg-coral" style={{ width: `${categoryMax > 0 ? Math.max(2, (c.amount / categoryMax) * 100) : 0}%` }} />
                  </div>
                </li>
              ))}
              {byCategory.length > 7 && <li className="text-xs text-mute">and {byCategory.length - 7} smaller {byCategory.length - 7 === 1 ? 'head' : 'heads'}</li>}
            </ul>
          )}
        </Card>
      </div>

      {/* receipts by head */}
      <Card className="mt-4">
        <CardTitle title="Receipts by head" note={receiptLines.total > 0 ? `${inr(receiptLines.total)} received into the hostel ${many ? 'accounts' : 'account'} this year` : `Money received into the hostel ${many ? 'accounts' : 'account'}, by receipt head`}>
          <Button size="sm" variant="ghost" onClick={() => nav(`/principal/receipts-payments?account=${encodeURIComponent(accounts[0]?.account.id ?? 'HOSTEL')}`)}>Open receipts and payments<ArrowRight /></Button>
        </CardTitle>
        {receiptLines.lines.length === 0 ? (
          <Empty icon={<HandCoins />} title="Nothing received yet" body="Each receipt head shows here once the Hostel accountant records a receipt under it." />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {receiptLines.lines.map(r => (
              <div key={r.account} className="flex min-h-[112px] flex-col rounded-tile bg-leaf-tint px-5 py-4">
                <div className="text-[13px] font-semibold text-body">{r.label}</div>
                <div className="num mt-auto whitespace-nowrap pt-2 font-display text-[22px] font-semibold leading-tight tracking-tight">{inr(r.amount)}</div>
                <div className="mt-0.5 text-xs text-body">{r.count} {r.count === 1 ? 'receipt' : 'receipts'} · {pct(r.amount, receiptLines.total)}% of all receipts</div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* history */}
      <div className="mt-5">
        <Tabs<View> value={view} onChange={setView} tabs={[{ id: 'expenses', label: 'Hostel payment history', count: waiting.length }, { id: 'students', label: 'Student-wise receipts' }]} />
      </div>

      {view === 'expenses' && (
        <Card className="mt-3">
          <CardTitle title="Hostel payments" note="Every hostel payment the Hostel accountant has entered, newest first. Select a row for the details, the supporting document and the history." />
          <DataTable
            key={status}
            rows={shownExpenses}
            columns={expenseColumns}
            rowKey={e => e.id}
            pageSize={8}
            placeholder="Search payment, account, head or vendor"
            search={e => `${e.expNo} ${accountLabel(s, e.fund)} ${e.category} ${e.description} ${e.vendor} ${e.status} ${e.document ?? ''}`}
            onRowClick={e => setExpenseId(e.id)}
            toolbar={
              <Select aria-label="Filter by status" className="!w-auto !py-2.5 text-sm" value={status} onChange={e => setStatus(e.target.value as 'All' | ExpenseStatus)}>
                <option value="All">Every status</option>
                {STATUSES.map(x => <option key={x}>{x}</option>)}
              </Select>
            }
            empty={expenses.length === 0
              ? <Empty icon={<ReceiptIndianRupee />} title="No hostel payments yet" body="Payments appear here once the Hostel accountant enters them, and in your approval centre once the Warden verifies them." />
              : <Empty icon={<ReceiptIndianRupee />} title="No payment matches" body="Try a different search or status." />}
          />
        </Card>
      )}

      {view === 'students' && (
        <Card className="mt-3">
          <CardTitle title="Hostel students" note="Total paid by each student. Select a student to see every receipt." />
          <DataTable
            rows={students}
            columns={studentColumns}
            rowKey={r => r.id}
            pageSize={8}
            placeholder="Search by ID, name, hostel or room"
            search={r => `${r.roll} ${r.name} ${r.dept} ${r.hostel} ${r.room}`}
            onRowClick={r => setStudentId(r.id)}
            empty={<Empty icon={<Users />} title="No student matches" body="The hostel register is kept by the Warden." />}
          />
        </Card>
      )}

      {/* payment detail, read-only */}
      <Modal wide open={!!expense} onClose={() => setExpenseId(null)} title={expense?.description ?? ''} note={expense ? `${expense.expNo} · ${expense.category} · paid from ${accountLabel(s, expense.fund)} · entered by the Hostel accountant` : undefined}
        footer={expense && <>
          {expense.status === 'Pending Principal Approval' && <Button variant="ghost" onClick={() => nav('/principal/approvals?tab=hostel')}>Decide in hostel approvals<ArrowRight /></Button>}
          <Button variant="soft" onClick={() => setExpenseId(null)}>Close</Button>
        </>}>
        {expense && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              {expense.status === 'Pending Principal Approval' && (
                <div className="flex gap-3 rounded-2xl bg-amber-tint px-4 py-3.5 text-[13.5px]">
                  <Hourglass className="mt-0.5 h-4 w-4 flex-none text-amber-deep" />
                  <span><span className="block font-semibold text-amber-deep">Waiting for your approval</span>Not posted yet. {inr(expense.amount)} is set aside from the balance of {accountLabel(s, expense.fund)} until you decide.</span>
                </div>
              )}
              {expense.status === 'Pending Verification' && (
                <div className="flex gap-3 rounded-2xl bg-amber-tint px-4 py-3.5 text-[13.5px]">
                  <Hourglass className="mt-0.5 h-4 w-4 flex-none text-amber-deep" />
                  <span><span className="block font-semibold text-amber-deep">With the Warden for verification</span>It comes to you once the Warden verifies it.</span>
                </div>
              )}
              {expense.status === 'Approved' && (
                <div className="flex gap-3 rounded-2xl bg-sky-tint px-4 py-3.5 text-[13.5px]">
                  <CircleCheck className="mt-0.5 h-4 w-4 flex-none text-sky" />
                  <span><span className="block font-semibold text-sky">Approved · waiting for the Hostel accountant to pay it</span>It is posted to {accountLabel(s, expense.fund)} when it is paid.</span>
                </div>
              )}
              {expense.status === 'Paid' && (
                <div className="flex gap-3 rounded-2xl bg-leaf-tint px-4 py-3.5 text-[13.5px]">
                  <CircleCheck className="mt-0.5 h-4 w-4 flex-none text-leaf" />
                  <span><span className="block font-semibold text-leaf">Paid and posted to {accountLabel(s, expense.fund)}</span>{expenseVoucher && <>Voucher <span className="num font-semibold">{expenseVoucher.voucherNo}</span> on {fmtDate(expenseVoucher.date)}.</>}</span>
                </div>
              )}
              {expense.status === 'Returned' && (
                <div className="flex gap-3 rounded-2xl bg-rose-tint px-4 py-3.5 text-[13.5px]">
                  <CornerUpLeft className="mt-0.5 h-4 w-4 flex-none text-rose-deep" />
                  <span><span className="block font-semibold text-rose-deep">Returned to the Hostel accountant for correction · not posted</span>{yourRemarks(expense) || 'No remarks were recorded.'}</span>
                </div>
              )}
              {expense.status === 'Rejected' && (
                <div className="flex gap-3 rounded-2xl bg-rose-tint px-4 py-3.5 text-[13.5px]">
                  <X className="mt-0.5 h-4 w-4 flex-none text-rose-deep" />
                  <span><span className="block font-semibold text-rose-deep">Rejected · never posted</span>{yourRemarks(expense) || 'No remarks were recorded.'}</span>
                </div>
              )}
              <div className="rounded-tile bg-ground p-5">
                <div className="mb-4 flex items-center gap-3">
                  <div>
                    <div className="text-xs font-semibold text-mute">Amount</div>
                    <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(expense.amount)}</div>
                  </div>
                  <span className="ml-auto"><StatusPill status={expense.status} /></span>
                </div>
                <KeyValue items={[
                  ['Payment no', <span className="num">{expense.expNo}</span>],
                  ['Payment date', fmtDate(expense.date)],
                  ['Paid from', accountLabel(s, expense.fund)],
                  ['Payment head', expense.category],
                  ['Vendor', expense.vendor || '—'],
                  ['Supporting document', expense.document ? <span className="inline-flex items-center gap-1.5"><Paperclip className="h-3.5 w-3.5 text-body" />{expense.document}</span> : <span className="text-mute">Not attached</span>],
                  ["Hostel accountant's remarks", expense.remarks || '—'],
                ]} />
              </div>
            </div>
            <div className="lg:col-span-5">
              <div className="mb-3 font-display text-[15.5px] font-semibold">History</div>
              <Timeline events={expense.history} />
            </div>
          </div>
        )}
      </Modal>

      {/* one student's receipts, read-only */}
      <Modal wide open={!!student} onClose={() => setStudentId(null)} title={student?.name ?? ''} note={student ? `${student.roll} · ${student.dept} · ${student.hostel} · Room ${student.room}` : undefined}
        footer={<Button variant="soft" onClick={() => setStudentId(null)}>Close</Button>}>
        {student && (
          <div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-tile bg-leaf px-5 py-4 text-white">
                <div className="text-[12.5px] font-semibold text-white/90">Total paid</div>
                <div className="num mt-1 font-display text-[24px] font-semibold leading-tight tracking-tight">{inr(student.paid)}</div>
              </div>
              <div className="rounded-tile bg-leaf-tint px-5 py-4">
                <div className="text-[12.5px] font-semibold text-body">Receipts</div>
                <div className="num mt-1 font-display text-[24px] font-semibold leading-tight tracking-tight">{student.receipts}</div>
              </div>
              <div className="rounded-tile bg-ground px-5 py-4">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-body">Last paid on <span className="ml-auto"><Pill tone={student.active ? 'leaf' : 'neutral'}>{student.active ? 'Active' : 'Inactive'}</Pill></span></div>
                <div className="num mt-1 font-display text-[24px] font-semibold leading-tight tracking-tight">{student.last ? fmtDate(student.last) : '—'}</div>
              </div>
            </div>
            <div className="mb-2.5 mt-5 font-display text-[15.5px] font-semibold">Receipts from this student</div>
            {studentReceipts.length === 0 ? (
              <div className="rounded-tile bg-ground"><Empty icon={<HandCoins />} title="No receipts yet" body="Receipts appear here when the Hostel accountant records money received from this student." /></div>
            ) : (
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full border-separate border-spacing-0 text-[13.5px]">
                  <thead>
                    <tr>
                      {['Receipt no', 'Date', 'Receipt head', 'Description', 'Mode'].map(h => <th key={h} className="whitespace-nowrap bg-ground px-3.5 py-2.5 text-left text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl">{h}</th>)}
                      <th className="rounded-r-xl bg-ground px-3.5 py-2.5 text-right text-[11.5px] font-bold uppercase tracking-wider text-mute">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentReceipts.map(c => (
                      <tr key={c.id}>
                        <td className="num whitespace-nowrap px-3.5 py-2.5 font-semibold">{c.receiptNo}</td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-body">{fmtDate(c.date)}</td>
                        <td className="whitespace-nowrap px-3.5 py-2.5">{receiptHeadName(s, c.headId ?? HOSTEL_FEES_HEAD)}</td>
                        <td className="px-3.5 py-2.5">{c.description}</td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-body">{c.mode}</td>
                        <td className="num whitespace-nowrap px-3.5 py-2.5 text-right font-semibold">{inr(c.amount)}</td>
                      </tr>
                    ))}
                    <tr>
                      <td colSpan={5} className="rounded-l-xl bg-leaf-tint px-3.5 py-2.5 font-semibold">Total paid</td>
                      <td className="num rounded-r-xl bg-leaf-tint px-3.5 py-2.5 text-right font-display text-[15px] font-semibold">{inr(student.paid)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
