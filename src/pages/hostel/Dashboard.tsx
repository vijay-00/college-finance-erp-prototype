import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, BadgeIndianRupee, CornerUpLeft, HandCoins, Hourglass, PiggyBank, Plus, ReceiptIndianRupee, TrendingDown, Users, Wallet } from 'lucide-react';
import { useStore } from '../../lib/store';
import { accountLabel, accountRows, hostelByCategory, isExpenseCommitted, receiptRows, receiptsPaymentsAccount, type ReceiptRow } from '../../lib/selectors';
import { fmtDate, inr, inrShort, pct } from '../../lib/format';
import { ROLE_LABEL, type HostelExpense } from '../../lib/types';
import { PageHeader } from '../../layout/PageHeader';
import { Tap, showDetail } from '../../components/Detail';
import { HostelAccountsCard } from '../../components/FundsWidget';
import { accountsDetail, accountsFlow, accountsTotal, categoryDetail, collectionDetail, expenseDetail, expensesDetail, freeToSpendDetail, studentsDetail, type Detail } from '../../lib/details';
import { Button, Card, CardTitle, Empty, HEX, Pill, Stat } from '../../ui';

/** Who sent the payment back (the Warden or the Principal) and what they wrote. (A hostel payment is a HostelExpense underneath.) */
function setback(e: HostelExpense): { by: string; remarks: string } {
  const h = [...e.history].reverse().find(x => (x.by === 'WARDEN' || x.by === 'PRINCIPAL') && /^(Returned|Rejected)/.test(x.action));
  return { by: h ? ROLE_LABEL[h.by] : 'Their', remarks: h?.remarks ?? '' };
}

/** Pop-up card for a hostel receipt that did not come from a student (student receipts use collectionDetail). `into` is the account it reached. */
const otherReceiptDetail = (r: ReceiptRow, into: string): Detail => ({
  kicker: `Receipt ${r.receiptNo}`, tone: 'leaf', label: r.from || r.headName, value: inr(r.amount), sub: `${fmtDate(r.date)} · ${r.mode}`, title: 'About this receipt',
  rows: [
    { label: 'Received into', value: into },
    { label: 'Receipt head', value: r.headName },
    { label: 'Received for', value: r.description || r.headName },
    { label: 'Reference number', value: r.refNo || '—' },
    { label: 'Supporting document', value: r.document ?? 'Not attached' },
  ],
  action: { label: 'Open receipts', to: `/hostel-accountant/receipts?account=${encodeURIComponent(r.fund)}` },
});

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

/** The Hostel accountant's working dashboard: the hostel accounts, what to pay, what came back, the latest receipts. */
export default function HostelDashboard() {
  const s = useStore();
  const nav = useNavigate();

  // The hostel keeps several accounts. The figures on this page are all of them together;
  // the "Hostel accounts" card below shows each one.
  const accounts = useMemo(() => accountRows(s, 'HOSTEL'), [s]);
  const f = useMemo(() => accountsTotal(accounts), [accounts]);
  const flow = useMemo(() => accountsFlow(s, accounts.map(a => a.account.id)), [s, accounts]);
  const byCategory = useMemo(() => hostelByCategory(s), [s]);
  const categoryTotal = byCategory.reduce((a, c) => a + c.amount, 0);
  const categoryMax = byCategory[0]?.amount ?? 0;

  // set aside: with the Warden, with the Principal, or approved and waiting to be paid
  const pending = useMemo(() => s.expenses.filter(isExpenseCommitted).slice().reverse(), [s.expenses]);
  const toPay = useMemo(() => s.expenses.filter(e => e.status === 'Approved').slice().reverse(), [s.expenses]);
  const returned = useMemo(() => s.expenses.filter(e => e.status === 'Returned').slice().reverse(), [s.expenses]);
  // every posted hostel receipt in every hostel account, newest first: from students and from anyone else, under any receipt head
  const receipts = useMemo(() => accounts.flatMap(a => receiptRows(s, a.account.id)).filter(r => r.status === 'Posted').sort((a, b) => b.date.localeCompare(a.date) || b.receiptNo.localeCompare(a.receiptNo)), [s, accounts]);
  const latest = receipts.slice(0, 6);
  // counted from the ledger, like the Receipts figure itself, so the two always agree
  const receiptCount = useMemo(() => accounts.reduce((n, a) => n + receiptsPaymentsAccount(s, a.account.id).receipts.reduce((x, r) => x + r.count, 0), 0), [s, accounts]);
  const openReceipt = (r: ReceiptRow) => {
    const c = r.source === 'collection' ? s.collections.find(x => x.id === r.id) : undefined;
    showDetail(c ? collectionDetail(s, c, R) : otherReceiptDetail(r, accountLabel(s, r.fund)));
  };
  const active = s.students.filter(x => x.active).length;
  const hasFlow = flow.some(m => m.inMonth > 0 || m.outMonth > 0);
  const R = 'HOSTEL_ACCOUNTANT' as const;

  return (
    <div>
      <PageHeader title="Hostel dashboard" subtitle={`${accounts.length === 1 ? accountLabel(s, accounts[0].account.id) : `${accounts.length} hostel accounts together`} · as on ${fmtDate(s.today)}`}>
        <Button variant="soft" className="!bg-white" icon={<ReceiptIndianRupee />} onClick={() => nav('/hostel-accountant/payments?new=1')}>New payment</Button>
        <Button icon={<Plus />} onClick={() => nav('/hostel-accountant/receipts?new=1')}>New receipt</Button>
      </PageHeader>

      {/* the four hostel figures: every hostel account together */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="sky" label="Opening balance" value={inr(f.opening)} sub={`All ${accounts.length} hostel ${accounts.length === 1 ? 'account' : 'accounts'} · brought forward on 1 April`} icon={<PiggyBank />} onClick={() => showDetail(accountsDetail(s, 'HOSTEL', 'opening', R))} />
        <Stat tone="leaf" label="Receipts" value={inr(f.moneyIn)} sub={`${receiptCount} ${receiptCount === 1 ? 'receipt' : 'receipts'} this year`} icon={<HandCoins />} onClick={() => showDetail(accountsDetail(s, 'HOSTEL', 'in', R))} />
        <Stat tone="amber" label="Payments" value={inr(f.spent)} sub={`${Math.round(f.spentPct)}% of opening balance + receipts`} icon={<TrendingDown />} onClick={() => showDetail(accountsDetail(s, 'HOSTEL', 'spent', R))} />
        <Stat tone="leaf" solid label="Balance" value={inr(f.balance)} sub="Opening + receipts − payments" icon={<Wallet />} onClick={() => showDetail(accountsDetail(s, 'HOSTEL', 'balance', R))} />
      </div>

      {/* waiting, free to spend, students */}
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="grid lg:col-span-3">
          <Stat tone="amber" label="Set aside for payments" value={inr(f.pending)} sub={pending.length === 0 ? 'Nothing is on its way' : `${pending.length} ${pending.length === 1 ? 'payment' : 'payments'} not yet paid`} icon={<Hourglass />} onClick={() => showDetail(expensesDetail(s, pending, R))} />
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
              <span>set aside</span>
            </div>
          </div>
          <p className="mt-auto pr-8 pt-3 text-[13px] leading-snug text-body">
            Payments on their way (with the Warden, with the Principal, or approved and not yet paid) cannot be spent again, so they are set aside from the balance until each is paid or sent back.
            {accounts.length > 1 && ' A payment can use only what is free in the account it is paid from.'}
          </p>
        </Tap>
        <div className="grid lg:col-span-3">
          <Stat tone="sky" label="Hostel students" value={active} sub={s.students.length === active ? 'All on the register are active' : `${s.students.length - active} inactive on the register`} icon={<Users />} onClick={() => showDetail(studentsDetail(s, R))} />
        </div>
      </div>

      {/* each hostel account */}
      <HostelAccountsCard className="mt-4" />

      {/* charts */}
      <div className="mt-4 grid grid-cols-12 gap-4">
        <Card className="col-span-12 xl:col-span-7">
          <CardTitle title="Receipts and payments by month" note={accounts.length === 1 ? 'What came into and went out of the hostel account each month' : 'What came into and went out of the hostel accounts each month, all accounts together'}>
            <Legend items={[['Receipts', HEX.leaf], ['Payments', HEX.coral]]} />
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
            <Empty icon={<HandCoins />} title="No money has moved yet" body="Record the first hostel receipt and the chart starts here.">
              <Button size="sm" icon={<Plus />} onClick={() => nav('/hostel-accountant/receipts?new=1')}>New receipt</Button>
            </Empty>
          )}
        </Card>

        <Card className="col-span-12 xl:col-span-5">
          <CardTitle title="Paid payments by head" note={categoryTotal > 0 ? `${inr(categoryTotal)} paid and posted this year` : 'Posted to the hostel account it is paid from when you pay it'} />
          {byCategory.length === 0 ? (
            <Empty icon={<ReceiptIndianRupee />} title="No paid payments yet" body="Payment heads appear here once you pay an approved payment." />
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
              {byCategory.length > 7 && <li className="text-xs text-mute">and {byCategory.length - 7} smaller {byCategory.length - 7 === 1 ? 'head' : 'heads'}, in Hostel reports</li>}
            </ul>
          )}
        </Card>
      </div>

      {/* work lists */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="flex flex-col">
          <CardTitle title="Ready to pay" note="Approved by the Principal">
            {toPay.length > 0 && <Pill tone="leaf">{toPay.length}</Pill>}
          </CardTitle>
          {toPay.length === 0 ? (
            <Empty icon={<BadgeIndianRupee />} title="Nothing to pay" body={pending.length ? `${pending.length} ${pending.length === 1 ? 'payment is' : 'payments are'} with the Warden or the Principal.` : 'Payments appear here once the Principal approves them.'}>
              <Button size="sm" variant="soft" icon={<Plus />} onClick={() => nav('/hostel-accountant/payments?new=1')}>New payment</Button>
            </Empty>
          ) : (
            <ul className="-mx-2 space-y-0.5">
              {toPay.slice(0, 5).map(e => (
                <li key={e.id}>
                  <button type="button" onClick={() => showDetail(expenseDetail(s, e, { label: 'Pay in Payments', to: '/hostel-accountant/payments?tab=topay' }))} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-ground">
                    <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-leaf-tint text-leaf"><BadgeIndianRupee className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{e.description}</span>
                      <span className="block truncate text-[12.5px] text-body">{e.category} · {accountLabel(s, e.fund)} · approved {fmtDate(e.history[e.history.length - 1]?.at ?? e.date)}</span>
                    </span>
                    <span className="num text-[14px] font-semibold">{inr(e.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {toPay.length > 0 && (
            <button type="button" onClick={() => nav('/hostel-accountant/payments?tab=topay')} className="mt-auto flex items-center gap-1.5 self-start pt-3 text-[13px] font-semibold text-brand">Pay in Payments <ArrowRight className="h-3.5 w-3.5" /></button>
          )}
        </Card>

        <Card className="flex flex-col">
          <CardTitle title="Returned to you" note="Correct these and send them again">
            {returned.length > 0 && <Pill tone="rose">{returned.length}</Pill>}
          </CardTitle>
          {returned.length === 0 ? (
            <Empty icon={<CornerUpLeft />} title="Nothing was returned" body="If the Warden or the Principal sends a payment back, the remarks show here." />
          ) : (
            <ul className="space-y-2.5">
              {returned.slice(0, 3).map(e => (
                <li key={e.id}>
                 <Tap detail={() => expenseDetail(s, e, { label: 'Correct this payment', to: '/hostel-accountant/payments?tab=returned' })} chip="none" className="block w-full rounded-tile bg-rose-tint p-4">
                  <div className="flex items-baseline gap-3">
                    <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{e.description}</span>
                    <span className="num text-[14px] font-semibold">{inr(e.amount)}</span>
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-body">{e.expNo} · {e.category} · {accountLabel(s, e.fund)}</div>
                  <div className="mt-2.5 rounded-xl bg-white px-3 py-2 text-[13px] text-ink">
                    <span className="block text-[11.5px] font-bold uppercase tracking-wider text-rose-deep">{setback(e).by}'s remarks</span>
                    {setback(e).remarks || 'No remarks were recorded.'}
                  </div>
                 </Tap>
                </li>
              ))}
            </ul>
          )}
          {returned.length > 0 && (
            <button type="button" onClick={() => nav('/hostel-accountant/payments?tab=returned')} className="mt-auto flex items-center gap-1.5 self-start pt-3 text-[13px] font-semibold text-brand">Correct in Payments <ArrowRight className="h-3.5 w-3.5" /></button>
          )}
        </Card>

        <Card className="flex flex-col">
          <CardTitle title="Latest receipts" note={accounts.length === 1 ? 'Most recent money into the hostel account' : 'Most recent money into the hostel accounts'} />
          {latest.length === 0 ? (
            <Empty icon={<HandCoins />} title="No receipts yet" body="Each receipt you record gets its own number and is posted at once.">
              <Button size="sm" icon={<Plus />} onClick={() => nav('/hostel-accountant/receipts?new=1')}>New receipt</Button>
            </Empty>
          ) : (
            <ul className="-mx-2 space-y-0.5">
              {latest.map(r => (
                <li key={r.key}>
                  <button type="button" onClick={() => openReceipt(r)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-ground">
                    <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-leaf-tint text-leaf"><HandCoins className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{r.from || r.headName}</span>
                      <span className="block truncate text-[12.5px] text-body">{r.receiptNo} · {r.headName} · {fmtDate(r.date)}{accounts.length > 1 ? ` · ${accountLabel(s, r.fund)}` : ''}</span>
                    </span>
                    <span className="num text-[14px] font-semibold text-leaf">{inr(r.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {latest.length > 0 && (
            <button type="button" onClick={() => nav('/hostel-accountant/receipts')} className="mt-auto flex items-center gap-1.5 self-start pt-3 text-[13px] font-semibold text-brand">Open receipts <ArrowRight className="h-3.5 w-3.5" /></button>
          )}
        </Card>
      </div>
    </div>
  );
}
