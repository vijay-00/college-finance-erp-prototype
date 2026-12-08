import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, CornerUpLeft, HandCoins, Hourglass, PiggyBank, Plus, ReceiptIndianRupee, TrendingDown, Users, Wallet } from 'lucide-react';
import { useStore } from '../../lib/store';
import { fundSummary, hostelByCategory, monthlyFlow, studentName } from '../../lib/selectors';
import { BANK_LABEL } from '../../lib/seed';
import { fmtDate, inr, inrShort, pct } from '../../lib/format';
import type { HostelExpense } from '../../lib/types';
import { PageHeader } from '../../layout/PageHeader';
import { Tap, showDetail } from '../../components/Detail';
import { categoryDetail, collectionDetail, expenseDetail, expensesDetail, freeToSpendDetail, fundDetail, studentsDetail } from '../../lib/details';
import { Button, Card, CardTitle, Empty, HEX, Pill, Stat } from '../../ui';

/** What the Principal wrote when the expense was sent back. */
const principalRemarks = (e: HostelExpense) => [...e.history].reverse().find(h => h.by === 'PRINCIPAL' && h.remarks)?.remarks ?? '';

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

function Legend({ items }: { items: [string, string][] }) {
  return (
    <div className="flex items-center gap-4 text-[12.5px] text-body">
      {items.map(([label, color]) => (
        <span key={label} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />{label}</span>
      ))}
    </div>
  );
}

export default function WardenDashboard() {
  const s = useStore();
  const nav = useNavigate();

  const f = useMemo(() => fundSummary(s, 'HOSTEL'), [s]);
  const flow = useMemo(() => monthlyFlow(s, 'HOSTEL', s.today), [s]);
  const byCategory = useMemo(() => hostelByCategory(s), [s]);
  const categoryTotal = byCategory.reduce((a, c) => a + c.amount, 0);
  const categoryMax = byCategory[0]?.amount ?? 0;

  const pending = useMemo(() => s.expenses.filter(e => e.status === 'Pending Principal Approval').slice().reverse(), [s.expenses]);
  const returned = useMemo(() => s.expenses.filter(e => e.status === 'Returned').slice().reverse(), [s.expenses]);
  const latest = useMemo(() => s.collections.slice(-6).reverse(), [s.collections]);
  const active = s.students.filter(x => x.active).length;
  const hasFlow = flow.some(m => m.inMonth > 0 || m.outMonth > 0);
  const R = 'WARDEN' as const;

  return (
    <div>
      <PageHeader title="Hostel dashboard" subtitle={`Hostel account · ${BANK_LABEL.HOSTEL} · as on ${fmtDate(s.today)}`}>
        <Button variant="soft" className="!bg-white" icon={<ReceiptIndianRupee />} onClick={() => nav('/warden/expenses?new=1')}>Submit expense</Button>
        <Button icon={<Plus />} onClick={() => nav('/warden/collections?new=1')}>Record collection</Button>
      </PageHeader>

      {/* the four hostel figures */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="sky" label="Opening balance" value={inr(f.opening)} sub="Brought forward on 1 April" icon={<PiggyBank />} onClick={() => showDetail(fundDetail(s, 'HOSTEL', 'opening', R))} />
        <Stat tone="leaf" label="Collection" value={inr(f.moneyIn)} sub={`${s.collections.length} receipts issued this year`} icon={<HandCoins />} onClick={() => showDetail(fundDetail(s, 'HOSTEL', 'in', R))} />
        <Stat tone="amber" label="Spent" value={inr(f.spent)} sub={`${Math.round(f.spentPct)}% of opening balance + collection`} icon={<TrendingDown />} onClick={() => showDetail(fundDetail(s, 'HOSTEL', 'spent', R))} />
        <Stat tone="leaf" solid label="Balance" value={inr(f.balance)} sub="Opening + collection − spent" icon={<Wallet />} onClick={() => showDetail(fundDetail(s, 'HOSTEL', 'balance', R))} />
      </div>

      {/* waiting, free to spend, students */}
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="grid lg:col-span-3">
          <Stat tone="amber" label="Waiting for Principal approval" value={inr(f.pending)} sub={pending.length === 0 ? 'Nothing is waiting' : `${pending.length} ${pending.length === 1 ? 'expense' : 'expenses'} submitted`} icon={<Hourglass />} onClick={() => showDetail(expensesDetail(s, pending, R))} />
        </div>
        <Tap detail={() => freeToSpendDetail(s, R)} chip="br" className="flex flex-col rounded-[26px] bg-leaf-tint p-[18px] lg:col-span-6">
          <div className="flex items-start gap-3">
            <div>
              <div className="text-[13.5px] font-semibold text-body">Free to spend</div>
              <div className={`num mt-1 font-display text-[30px] font-semibold leading-none tracking-tight ${f.available < 0 ? 'text-rose-deep' : 'text-ink'}`}>{inr(f.available)}</div>
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5 text-[12.5px] text-body">
              <span className="num rounded-full bg-white px-3 py-1.5 font-semibold text-ink">{inr(f.balance)}</span>
              <span>balance −</span>
              <span className="num rounded-full bg-white px-3 py-1.5 font-semibold text-amber-deep">{inr(f.pending)}</span>
              <span>waiting</span>
            </div>
          </div>
          <p className="mt-auto pr-8 pt-3 text-[13px] leading-snug text-body">
            Money already waiting for the Principal's approval cannot be spent again, so it is set aside from the balance until each expense is decided.
          </p>
        </Tap>
        <div className="grid lg:col-span-3">
          <Stat tone="sky" label="Hostel students" value={active} sub={s.students.length === active ? 'All on the register are active' : `${s.students.length - active} inactive on the register`} icon={<Users />} onClick={() => showDetail(studentsDetail(s, R))} />
        </div>
      </div>

      {/* charts */}
      <div className="mt-4 grid grid-cols-12 gap-4">
        <Card className="col-span-12 xl:col-span-7">
          <CardTitle title="Collection and expenditure by month" note="What came into and went out of the hostel account each month">
            <Legend items={[['Collection', HEX.leaf], ['Expenditure', HEX.coral]]} />
          </CardTitle>
          {hasFlow ? (
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={flow} barGap={4} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={HEX.grid} vertical={false} />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: HEX.body }} />
                  <YAxis axisLine={false} tickLine={false} width={68} tick={{ fontSize: 12, fill: HEX.body }} tickFormatter={(v: number) => inrShort(v)} />
                  <Tooltip cursor={{ fill: '#F4F3F8' }} content={<ChartTip />} />
                  <Bar name="Collection" dataKey="inMonth" fill={HEX.leaf} radius={[8, 8, 0, 0]} maxBarSize={26} />
                  <Bar name="Expenditure" dataKey="outMonth" fill={HEX.coral} radius={[8, 8, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty icon={<HandCoins />} title="No money has moved yet" body="Record the first hostel collection and the chart starts here.">
              <Button size="sm" icon={<Plus />} onClick={() => nav('/warden/collections?new=1')}>Record collection</Button>
            </Empty>
          )}
        </Card>

        <Card className="col-span-12 xl:col-span-5">
          <CardTitle title="Approved expenses by category" note={categoryTotal > 0 ? `${inr(categoryTotal)} approved and posted this year` : 'Posted to the hostel account after approval'} />
          {byCategory.length === 0 ? (
            <Empty icon={<ReceiptIndianRupee />} title="No approved expenses yet" body="Categories appear here once the Principal approves an expense." />
          ) : (
            <ul className="space-y-0">
              {byCategory.slice(0, 7).map(c => (
                <li key={c.category}>
                 <Tap detail={() => categoryDetail(s, c.category, R)} chip="none" className="-mx-2 block w-[calc(100%+16px)] rounded-2xl px-2 py-2 hover:bg-ground">
                  <div className="mb-1.5 flex items-baseline gap-2 text-[13.5px]">
                    <span className="font-medium text-ink">{c.category}</span>
                    <span className="text-xs text-mute">{pct(c.amount, categoryTotal)}%</span>
                    <span className="num ml-auto font-semibold text-ink">{inr(c.amount)}</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-[#EFEDF8]">
                    <div className="h-full rounded-full bg-coral" style={{ width: `${categoryMax > 0 ? Math.max(2, (c.amount / categoryMax) * 100) : 0}%` }} />
                  </div>
                 </Tap>
                </li>
              ))}
              {byCategory.length > 7 && <li className="text-xs text-mute">and {byCategory.length - 7} smaller {byCategory.length - 7 === 1 ? 'category' : 'categories'}, in Hostel reports</li>}
            </ul>
          )}
        </Card>
      </div>

      {/* work lists */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="flex flex-col">
          <CardTitle title="Waiting for approval" note="With the Principal now">
            {pending.length > 0 && <Pill tone="amber">{pending.length}</Pill>}
          </CardTitle>
          {pending.length === 0 ? (
            <Empty icon={<Hourglass />} title="Nothing is waiting" body="Expenses you submit stay here until the Principal decides.">
              <Button size="sm" variant="soft" icon={<Plus />} onClick={() => nav('/warden/expenses?new=1')}>Submit expense</Button>
            </Empty>
          ) : (
            <ul className="-mx-2 space-y-0.5">
              {pending.slice(0, 5).map(e => (
                <li key={e.id}>
                  <button type="button" onClick={() => showDetail(expenseDetail(s, e, { label: 'Open hostel expenses', to: '/warden/expenses' }))} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-ground">
                    <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-amber-tint text-amber-deep"><Hourglass className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{e.description}</span>
                      <span className="block truncate text-[12.5px] text-body">{e.category} · sent {fmtDate(e.history[e.history.length - 1]?.at ?? e.date)}</span>
                    </span>
                    <span className="num text-[14px] font-semibold">{inr(e.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {pending.length > 0 && (
            <button type="button" onClick={() => nav('/warden/expenses')} className="mt-auto flex items-center gap-1.5 self-start pt-3 text-[13px] font-semibold text-brand">Open hostel expenses <ArrowRight className="h-3.5 w-3.5" /></button>
          )}
        </Card>

        <Card className="flex flex-col">
          <CardTitle title="Returned to you" note="Correct these and send them again">
            {returned.length > 0 && <Pill tone="rose">{returned.length}</Pill>}
          </CardTitle>
          {returned.length === 0 ? (
            <Empty icon={<CornerUpLeft />} title="Nothing was returned" body="If the Principal sends an expense back, the remarks show here." />
          ) : (
            <ul className="space-y-2.5">
              {returned.slice(0, 3).map(e => (
                <li key={e.id}>
                 <Tap detail={() => expenseDetail(s, e, { label: 'Correct this expense', to: '/warden/expenses?tab=returned' })} chip="none" className="block w-full rounded-tile bg-rose-tint p-4">
                  <div className="flex items-baseline gap-3">
                    <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{e.description}</span>
                    <span className="num text-[14px] font-semibold">{inr(e.amount)}</span>
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-body">{e.expNo} · {e.category}</div>
                  <div className="mt-2.5 rounded-xl bg-white px-3 py-2 text-[13px] text-ink">
                    <span className="block text-[11.5px] font-bold uppercase tracking-wider text-rose-deep">Principal's remarks</span>
                    {principalRemarks(e) || 'No remarks were recorded.'}
                  </div>
                 </Tap>
                </li>
              ))}
            </ul>
          )}
          {returned.length > 0 && (
            <button type="button" onClick={() => nav('/warden/expenses?tab=returned')} className="mt-auto flex items-center gap-1.5 self-start pt-3 text-[13px] font-semibold text-brand">Correct in hostel expenses <ArrowRight className="h-3.5 w-3.5" /></button>
          )}
        </Card>

        <Card className="flex flex-col">
          <CardTitle title="Latest receipts" note="Most recent hostel collections" />
          {latest.length === 0 ? (
            <Empty icon={<HandCoins />} title="No receipts yet" body="Each collection you record issues a numbered receipt.">
              <Button size="sm" icon={<Plus />} onClick={() => nav('/warden/collections?new=1')}>Record collection</Button>
            </Empty>
          ) : (
            <ul className="-mx-2 space-y-0.5">
              {latest.map(c => (
                <li key={c.id}>
                  <button type="button" onClick={() => showDetail(collectionDetail(s, c, R))} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-ground">
                    <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-leaf-tint text-leaf"><HandCoins className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{studentName(s, c.studentId)}</span>
                      <span className="block truncate text-[12.5px] text-body">{c.receiptNo} · {fmtDate(c.date)} · {c.mode}</span>
                    </span>
                    <span className="num text-[14px] font-semibold text-leaf">{inr(c.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {latest.length > 0 && (
            <button type="button" onClick={() => nav('/warden/collections')} className="mt-auto flex items-center gap-1.5 self-start pt-3 text-[13px] font-semibold text-brand">Open hostel collections <ArrowRight className="h-3.5 w-3.5" /></button>
          )}
        </Card>
      </div>
    </div>
  );
}
