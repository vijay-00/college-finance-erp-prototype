// The Warden's dashboard. The Warden is the hostel's Superintendent: keeps the student register and verifies every
// hostel payment before it goes to the Principal. The Hostel accountant keeps the accounts, so this page reviews.
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CircleCheck, FileCheck2, HandCoins, Hourglass, PiggyBank, Send, TrendingDown, Users, Wallet } from 'lucide-react';
import { useStore } from '../../lib/store';
import { accountLabel, accountRows, lastEventAt } from '../../lib/selectors';
import { daysBetween, fmtDate, inr } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { showDetail } from '../../components/Detail';
import { HostelAccountsCard } from '../../components/FundsWidget';
import { accountsDetail, accountsTotal, expenseDetail, expensesDetail, freeToSpendDetail, studentsDetail } from '../../lib/details';
import { Button, Card, CardTitle, Empty, Pill, Stat } from '../../ui';

const R = 'WARDEN' as const;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const waiting = (days: number) => (days <= 0 ? 'today' : days === 1 ? '1 day' : `${days} days`);

export default function WardenDashboard() {
  const s = useStore();
  const nav = useNavigate();
  const accounts = useMemo(() => accountRows(s, 'HOSTEL'), [s]);
  const f = useMemo(() => accountsTotal(accounts), [accounts]);

  const queue = useMemo(() => s.expenses.filter(e => e.status === 'Pending Verification').sort((a, b) => lastEventAt(a).localeCompare(lastEventAt(b))), [s.expenses]);
  const withPrincipal = useMemo(() => s.expenses.filter(e => e.status === 'Pending Principal Approval'), [s.expenses]);
  const onTheirWay = useMemo(() => s.expenses.filter(e => e.status === 'Pending Principal Approval' || e.status === 'Approved'), [s.expenses]);
  const paid = useMemo(() => s.expenses.filter(e => e.status === 'Paid').sort((a, b) => (b.payment?.date ?? b.date).localeCompare(a.payment?.date ?? a.date)), [s.expenses]);
  const active = s.students.filter(x => x.active).length;

  return (
    <div>
      <PageHeader title="Hostel dashboard" subtitle={`You verify hostel payments and keep the student register · ${accounts.length === 1 ? accountLabel(s, accounts[0].account.id) : `${accounts.length} hostel accounts`} · as on ${fmtDate(s.today)}`}>
        <Button variant="soft" className="!bg-white" icon={<Users />} onClick={() => nav('/warden/students')}>Student management</Button>
        <Button icon={<FileCheck2 />} onClick={() => nav('/warden/payments')}>Verify payments{queue.length ? ` (${queue.length})` : ''}</Button>
      </PageHeader>

      {/* what is waiting for the Warden, and where the rest stands */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="amber" solid={queue.length > 0} label="Waiting for your verification" value={queue.length} sub={queue.length ? `${inr(sum(queue.map(e => e.amount)))} · oldest ${waiting(daysBetween(lastEventAt(queue[0]), s.today))}` : 'Your queue is clear'} icon={<Hourglass />} onClick={() => nav('/warden/payments')} />
        <Stat tone="sky" label="With the Principal or to pay" value={inr(sum(onTheirWay.map(e => e.amount)))} sub={`${withPrincipal.length} with the Principal · ${onTheirWay.length - withPrincipal.length} approved, not yet paid`} icon={<Send />} onClick={() => showDetail(expensesDetail(s, onTheirWay, R))} />
        <Stat tone="leaf" solid label="Hostel balance" value={inr(f.balance)} sub={`All ${accounts.length} hostel ${accounts.length === 1 ? 'account' : 'accounts'} today`} icon={<Wallet />} onClick={() => showDetail(accountsDetail(s, 'HOSTEL', 'balance', R))} />
        <Stat tone="leaf" label="Free to spend" value={inr(f.available)} sub={`${inr(f.pending)} set aside for payments`} icon={<PiggyBank />} onClick={() => showDetail(freeToSpendDetail(s, R))} />
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat tone="sky" label="Hostel students" value={active} sub={s.students.length === active ? 'All on the register are active' : `${s.students.length - active} inactive on the register`} icon={<Users />} onClick={() => showDetail(studentsDetail(s, R))} />
        <Stat tone="leaf" label="Receipts this year" value={inr(f.moneyIn)} sub="Recorded by the Hostel accountant" icon={<HandCoins />} onClick={() => showDetail(accountsDetail(s, 'HOSTEL', 'in', R))} />
        <Stat tone="amber" label="Paid this year" value={inr(f.spent)} sub="Verified by you, approved, then paid" icon={<TrendingDown />} onClick={() => showDetail(accountsDetail(s, 'HOSTEL', 'spent', R))} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="flex flex-col">
          <CardTitle title="Waiting for your verification" note="Oldest first">
            {queue.length > 0 && <Pill tone="amber">{queue.length}</Pill>}
          </CardTitle>
          {queue.length === 0 ? (
            <Empty icon={<FileCheck2 />} title="Nothing to verify" body="When the Hostel accountant enters a hostel payment it appears here." />
          ) : (
            <ul className="-mx-2 space-y-0.5">
              {queue.slice(0, 5).map(e => (
                <li key={e.id}>
                  <button type="button" onClick={() => nav('/warden/payments')} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-ground">
                    <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-amber-tint text-amber-deep"><FileCheck2 className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{e.description}</span>
                      <span className="block truncate text-[12.5px] text-body">{e.expNo} · {e.category} · {accountLabel(s, e.fund)} · waiting {waiting(daysBetween(lastEventAt(e), s.today))}</span>
                    </span>
                    <span className="num text-[14px] font-semibold">{inr(e.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {queue.length > 0 && (
            <button type="button" onClick={() => nav('/warden/payments')} className="mt-auto flex items-center gap-1.5 self-start pt-3 text-[13px] font-semibold text-brand">Open payment verification <ArrowRight className="h-3.5 w-3.5" /></button>
          )}
        </Card>

        <Card className="flex flex-col">
          <CardTitle title="Recently paid" note="Hostel payments the Hostel accountant has paid" />
          {paid.length === 0 ? (
            <Empty icon={<CircleCheck />} title="Nothing paid yet" body="A payment shows here once it is verified, approved and paid." />
          ) : (
            <ul className="-mx-2 space-y-0.5">
              {paid.slice(0, 5).map(e => (
                <li key={e.id}>
                  <button type="button" onClick={() => showDetail(expenseDetail(s, e, { label: 'Open payment verification', to: '/warden/payments' }))} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-ground">
                    <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-leaf-tint text-leaf"><CircleCheck className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{e.description}</span>
                      <span className="block truncate text-[12.5px] text-body">{e.expNo} · {e.category} · paid {fmtDate(e.payment?.date ?? e.date)}</span>
                    </span>
                    <span className="num text-[14px] font-semibold">{inr(e.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <HostelAccountsCard className="mt-4" />
    </div>
  );
}
