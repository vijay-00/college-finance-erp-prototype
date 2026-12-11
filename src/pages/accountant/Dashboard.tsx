// The Assistant's desk at a glance: the Block Grant account as one sum, a way into all the college accounts,
// where every payment is sitting, what has come back or is ready to pay, and how the year's spending is moving.
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, BadgeIndianRupee, CircleCheck, CornerUpLeft, FilePlus2, FileText, Layers, PieChart, School } from 'lucide-react';
import { useStore } from '../../lib/store';
import { ROLE_PERSON, type Bill, type BillStatus } from '../../lib/types';
import { BLOCK_GRANT, INSTALMENT } from '../../lib/seed';
import { accountLabel, accountOf, accountRows, approvedBudgetTotal, bankAmount, fundSummary, headRows, monthlyFlow } from '../../lib/selectors';
import { fmtDate, fmtDay, fyStart, inr, inrShort } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { Tap } from '../../components/Detail';
import { accountsTotal, billDetail, billsDetail, fundDetail, headDetail, journalDetail, transferSub, type Detail, type DetailTone, type FundPart } from '../../lib/details';
import { Button, Card, CardTitle, HEX, Progress, SectionTitle, TEXT, TINT, cx, useCountUp, type Tone } from '../../ui';

const TIP = {
  contentStyle: { borderRadius: 16, border: 'none', background: HEX.ink, color: '#fff', fontSize: 13 },
  itemStyle: { color: '#fff' },
  labelStyle: { color: '#C9C6E0' },
};
const AXIS = { tickLine: false, axisLine: false, tick: { fontSize: 12, fill: HEX.body } } as const;

function Figure({ label, value, sub, className, detail }: { label: string; value: number; sub: string; className: string; detail: () => Detail }) {
  const shown = useCountUp(value);
  return (
    <Tap detail={detail} className={cx('flex min-h-[124px] flex-col rounded-tile px-4 pb-3.5 pt-4', className)}>
      <div className="pr-7 text-[13px] font-semibold leading-tight opacity-80">{label}</div>
      <div className="num mt-auto whitespace-nowrap pt-3 font-display text-[22px] font-semibold tracking-tight">{inr(shown)}</div>
      <div className="mt-0.5 text-xs opacity-80">{sub}</div>
    </Tap>
  );
}
const Op = ({ children }: { children: string }) => <div className="hidden place-self-center font-display text-2xl font-medium text-mute xl:block">{children}</div>;

/** One block of the payment pipeline. The whole block opens its short detail, which links to that tab of the Payments page. */
function Stage({ detail, label, where, count, amount, tone }: { detail: () => Detail; label: string; where: string; count: number; amount: number; tone: Tone }) {
  return (
    <Tap detail={detail} className={cx('flex min-h-[136px] flex-col rounded-tile p-4', TINT[tone])}>
      <div className="pr-7 text-[13.5px] font-semibold leading-tight text-ink">{label}</div>
      <div className="mt-0.5 text-xs text-body">{where}</div>
      <div className="mt-auto flex items-baseline gap-1.5 pt-3">
        <span className={cx('num font-display text-[32px] font-semibold leading-none tracking-tight', count > 0 ? TEXT[tone] : 'text-mute')}>{count}</span>
        <span className="text-xs text-body">{count === 1 ? 'payment' : 'payments'}</span>
      </div>
      <div className="num mt-1 text-[13.5px] font-semibold text-ink">{inr(amount)}</div>
    </Tap>
  );
}

const lastReturn = (b: Bill) => [...b.history].reverse().find(h => /Returned/.test(h.action));
const approvedOn = (b: Bill) => [...b.history].reverse().find(h => h.action === 'Approved')?.at ?? b.date;

export default function AccountantDashboard() {
  const s = useStore();
  const nav = useNavigate();
  // The figures, charts and ledger entries on this page are the Block Grant account.
  // Every college account, the Block Grant included, is on the Accounts page.
  const grantName = accountLabel(s, BLOCK_GRANT);
  const f = useMemo(() => fundSummary(s, BLOCK_GRANT), [s]);
  const flow = useMemo(() => monthlyFlow(s, BLOCK_GRANT, s.today), [s]);
  const college = useMemo(() => { const rows = accountRows(s, 'COLLEGE'); return { count: rows.length, ...accountsTotal(rows) }; }, [s]);
  const heads = useMemo(() => headRows(s).filter(h => h.allocated > 0).sort((a, b) => b.usedPct - a.usedPct).slice(0, 6), [s]);
  const budget = useMemo(() => approvedBudgetTotal(s), [s]);
  const pipe = useMemo(() => {
    const of = (status: BillStatus) => {
      const list = s.bills.filter(b => b.status === status);
      return { list, count: list.length, amount: list.reduce((a, b) => a + b.amount, 0) };
    };
    return { draft: of('Draft'), verify: of('Pending Verification'), principal: of('Pending Principal Approval'), approved: of('Approved'), returned: of('Returned') };
  }, [s.bills]);
  const recent = useMemo(
    () => s.journals.map((j, i) => ({ j, i })).filter(x => x.j.fund === BLOCK_GRANT).sort((a, b) => b.j.date.localeCompare(a.j.date) || b.i - a.i).slice(0, 6).map(x => x.j),
    [s.journals],
  );

  // which Block Grant instalments have come in
  const got = [...new Set(s.sanctions.filter(x => x.status === 'Posted').map(x => x.quarter))].sort();
  const sanctionSub = got.length === 0 ? 'No instalment received yet' : got.length === 1 ? `${INSTALMENT[got[0]]} received` : `${INSTALMENT[got[0]].split(' ')[0]} to ${INSTALMENT[got[got.length - 1]]} received`;
  const spentPct = Math.round(f.spentPct);
  const fund = (part: FundPart) => () => fundDetail(s, BLOCK_GRANT, part, 'ACCOUNTANT');
  const stage = (label: string, where: string, tone: DetailTone, list: Bill[], to: string, open: string, empty: string, note: string) => () =>
    billsDetail('Payment pipeline', label, where, tone, list, empty, note, { label: open, to });

  // Wall-clock hour is used only to choose the greeting; every business date on this page comes from the demo clock.
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const waiting: string[] = [];
  if (pipe.approved.count) waiting.push(`${pipe.approved.count} approved ${pipe.approved.count === 1 ? 'payment is' : 'payments are'} ready to pay`);
  if (pipe.returned.count) waiting.push(`${pipe.returned.count} ${pipe.returned.count === 1 ? 'payment has' : 'payments have'} come back to you`);
  const subtitle = `${fmtDay(s.today)} · ${waiting.length ? waiting.join(' and ') : 'Nothing is waiting on your desk'}`;

  // what a payment sits on: a budget head when paid from the Block Grant account, otherwise its payment head and account
  const payLabel = (b: Bill) => {
    if (b.fund !== BLOCK_GRANT) return `${b.category ?? 'Payment'} · ${accountLabel(s, b.fund)}`;
    const h = s.heads.find(x => x.id === b.headId);
    return h ? `${h.code} · ${h.name}` : '—';
  };

  const peak = flow.reduce((best, m) => (m.outMonth > best.outMonth ? m : best), flow[0]);
  const monthsWithSpend = flow.filter(m => m.outMonth > 0).length;

  return (
    <>
      <PageHeader title={`${greeting}, ${ROLE_PERSON.ACCOUNTANT}`} subtitle={subtitle}>
        <Button variant="soft" className="!bg-white hover:!bg-brand-tint" icon={<ArrowDownLeft />} onClick={() => nav('/accountant/receipts?new=1')}>New receipt</Button>
        <Button icon={<FilePlus2 />} onClick={() => nav('/accountant/payments?new=1')}>New payment</Button>
      </PageHeader>

      {/* the Block Grant account as one sum */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-[168px_minmax(0,1fr)_18px_minmax(0,1fr)_18px_minmax(0,1fr)_18px_minmax(0,1.15fr)]">
        <Tap detail={fund('account')} className="col-span-2 flex flex-col rounded-[26px] bg-brand p-4 text-white sm:col-span-4 xl:col-span-1 [&>span:last-child]:bg-white/25 [&>span:last-child]:text-white">
          <span className="grid h-[42px] w-[42px] place-items-center rounded-[14px] bg-white/20"><School className="h-[18px] w-[18px]" /></span>
          <b className="mt-auto pt-4 font-display text-base font-semibold leading-tight">{grantName}</b>
          <small className="mt-0.5 whitespace-nowrap text-[11.5px] opacity-90">{accountOf(s, BLOCK_GRANT)?.group ?? ''}</small>
        </Tap>
        <Figure label="Opening balance" value={f.opening} sub={`${grantName} · on ${fmtDate(fyStart(s.fy))}`} className="bg-sky-tint text-ink" detail={fund('opening')} />
        <Op>+</Op>
        <Figure label="Receipts" value={f.moneyIn} sub={sanctionSub} className="bg-leaf-tint text-ink" detail={fund('in')} />
        <Op>−</Op>
        <Figure label="Payments" value={f.spent} sub={`${spentPct}% of this year's funds`} className="bg-amber-tint text-ink" detail={fund('spent')} />
        <Op>=</Op>
        <Figure label="Balance" value={f.balance} sub={f.pending > 0 ? `${inr(f.available)} free after payments in progress` : transferSub(f) || `${100 - spentPct}% still available`} className="bg-brand text-white [&>span:last-child]:bg-white/25 [&>span:last-child]:text-white" detail={fund('balance')} />
      </div>

      {/* every college account, the Block Grant included */}
      <Link to="/accountant/accounts" className="group mt-3 flex flex-wrap items-center gap-x-6 gap-y-1.5 rounded-[26px] bg-white px-5 py-3.5 text-[13.5px] text-body transition hover:bg-brand-tint">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-brand-tint text-brand transition group-hover:bg-white"><Layers className="h-[17px] w-[17px]" /></span>
        <b className="mr-auto font-display text-[15px] font-semibold text-ink">All college accounts</b>
        <span><b className="num mr-1.5 font-display text-[15px] font-semibold text-ink">{college.count}</b>{college.count === 1 ? 'account' : 'accounts'}</span>
        <span>Opening balance<b className="num ml-1.5 font-display text-[15px] font-semibold text-ink">{inr(college.opening)}</b></span>
        <span>Total balance<b className="num ml-1.5 font-display text-[15px] font-semibold text-ink">{inr(college.balance)}</b></span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-brand">Open accounts<ArrowRight className="h-3.5 w-3.5" /></span>
      </Link>

      {/* payment pipeline */}
      <Card className="mt-4">
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="mr-auto">
            <h3 className="text-[19px] font-semibold tracking-tight">Payment pipeline</h3>
            <div className="mt-0.5 text-[13.5px] text-body">Where every payment that is not yet paid is sitting right now, from any college account. A payment reaches the ledger only when you pay it.</div>
          </div>
          <Link to="/accountant/budget" className="flex items-center gap-2 rounded-full bg-ground px-4 py-2 text-[13px] text-body transition hover:bg-brand-tint">
            <PieChart className="h-4 w-4 text-brand" />Approved budget<b className="num font-display text-[14.5px] font-semibold text-ink">{inr(budget)}</b>
          </Link>
          <Link to="/accountant/payments" className="flex items-center gap-2 rounded-full bg-ground px-4 py-2 text-[13px] text-body transition hover:bg-brand-tint">
            <FileText className="h-4 w-4 text-brand" />Payments entered<b className="num font-display text-[14.5px] font-semibold text-ink">{s.bills.length}</b>
          </Link>
        </div>
        <div className="five-up">
          <Stage detail={stage('Drafts', 'with you, not yet submitted', 'brand', pipe.draft.list, '/accountant/payments?tab=draft', 'Open drafts', 'No draft is waiting. A payment you save without submitting stays here.', 'A draft does not reserve budget or balance until you submit it.')} label="Drafts" where="With you, not yet submitted" count={pipe.draft.count} amount={pipe.draft.amount} tone="brand" />
          <Stage detail={stage('Awaiting verification', 'with the Superintendent', 'amber', pipe.verify.list, '/accountant/payments?tab=verification', 'Open these payments', 'No payment is with the Superintendent.', 'These payments already reserve the budget of their head, or the balance of the account they are paid from.')} label="Awaiting verification" where="With the Superintendent" count={pipe.verify.count} amount={pipe.verify.amount} tone="amber" />
          <Stage detail={stage('Awaiting Principal', 'verified, final approval due', 'amber', pipe.principal.list, '/accountant/payments?tab=principal', 'Open these payments', 'No payment is with the Principal.', 'The Superintendent has verified these. The Principal decides next.')} label="Awaiting Principal" where="Verified, final approval due" count={pipe.principal.count} amount={pipe.principal.amount} tone="amber" />
          <Stage detail={stage('Approved, ready to pay', 'waiting for you to pay', 'sky', pipe.approved.list, '/accountant/payments?tab=approved', 'Open ready to pay', 'Nothing is ready to pay. A payment arrives here when the Principal approves it.', 'Paying posts the amount to the ledger, issues the voucher and reduces the balance.')} label="Approved, ready to pay" where="Waiting for you to pay" count={pipe.approved.count} amount={pipe.approved.amount} tone="sky" />
          <Stage detail={stage('Returned', 'back with you for correction', 'rose', pipe.returned.list, '/accountant/payments?tab=returned', 'Open returned payments', 'Nothing has been returned.', 'Correct each payment using the remarks and send it again.')} label="Returned" where="Back with you for correction" count={pipe.returned.count} amount={pipe.returned.amount} tone="rose" />
        </div>
      </Card>

      {/* what needs the Assistant today */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="flex flex-col">
          <CardTitle title="Returned to you" note="Correct these and send them again">
            <Link to="/accountant/payments?tab=returned" className="text-[13px] font-semibold text-brand">Open returned</Link>
          </CardTitle>
          {pipe.returned.count === 0 ? (
            <div className="grid flex-1 place-content-center justify-items-center py-8 text-center">
              <CircleCheck className="h-7 w-7 text-leaf" />
              <div className="mt-2 font-display text-[17px] font-semibold">Nothing has been returned</div>
              <div className="mt-0.5 max-w-xs text-[13.5px] text-body">If the Superintendent or the Principal sends a payment back, it appears here with their remarks.</div>
            </div>
          ) : (
            <div className="grid gap-2.5">
              {pipe.returned.list.slice(0, 4).map(b => {
                const r = lastReturn(b);
                return (
                  <Tap key={b.id} chip="none" detail={() => billDetail(s, b, { label: 'Correct this payment', to: '/accountant/payments?tab=returned' })} className="group grid grid-cols-[40px_minmax(0,1fr)_auto] items-start gap-3 rounded-tile bg-rose-tint p-3.5">
                    <span className="grid h-10 w-10 place-items-center rounded-[14px] bg-rose text-white"><CornerUpLeft className="h-[17px] w-[17px]" /></span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14.5px] font-semibold">{b.vendor}</span>
                      <span className="block truncate text-[12.5px] text-body">{b.billNo} · {b.description}</span>
                      {r?.remarks && <span className="mt-1.5 block rounded-xl bg-white/70 px-3 py-2 text-[13px] text-rose-deep">{r.remarks}</span>}
                    </span>
                    <span className="text-right">
                      <b className="num block font-display text-[16px] font-semibold">{inr(b.amount)}</b>
                      {r && <span className="block text-[11.5px] text-body">{fmtDate(r.at)}</span>}
                    </span>
                  </Tap>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="flex flex-col">
          <CardTitle title="Approved, ready to pay" note="The Principal has approved these">
            <Link to="/accountant/payments?tab=approved" className="text-[13px] font-semibold text-brand">Open ready to pay</Link>
          </CardTitle>
          {pipe.approved.count === 0 ? (
            <div className="grid flex-1 place-content-center justify-items-center py-8 text-center">
              <BadgeIndianRupee className="h-7 w-7 text-sky" />
              <div className="mt-2 font-display text-[17px] font-semibold">Nothing is ready to pay</div>
              <div className="mt-0.5 max-w-xs text-[13.5px] text-body">A payment arrives here as soon as the Principal approves it. Paying it posts it to the ledger.</div>
            </div>
          ) : (
            <div className="grid gap-2.5">
              {pipe.approved.list.slice(0, 4).map(b => (
                <Tap key={b.id} chip="none" detail={() => billDetail(s, b, { label: 'Pay now', to: `/accountant/payments?pay=${b.id}` })} className="group grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 rounded-tile bg-sky-tint p-3.5">
                  <span className="grid h-10 w-10 place-items-center rounded-[14px] bg-sky text-white"><BadgeIndianRupee className="h-[17px] w-[17px]" /></span>
                  <span className="min-w-0">
                    <span className="block truncate text-[14.5px] font-semibold">{b.vendor}</span>
                    <span className="block truncate text-[12.5px] text-body">{b.billNo} · {payLabel(b)} · approved {fmtDate(approvedOn(b))}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <b className="num font-display text-[16px] font-semibold">{inr(b.amount)}</b>
                    <span className="hidden rounded-full bg-white px-3 py-1.5 text-[12.5px] font-semibold text-sky transition group-hover:bg-sky group-hover:text-white sm:block">Pay</span>
                  </span>
                </Tap>
              ))}
              {pipe.approved.count > 4 && <div className="px-1 text-[12.5px] text-body">and {pipe.approved.count - 4} more under Ready to pay</div>}
            </div>
          )}
        </Card>
      </div>

      <SectionTitle title="Spending this year" note={`${grantName}, from posted ledger entries`} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardTitle title="Money spent per month" note={monthsWithSpend > 0 ? `Highest in ${peak.month}: ${inr(peak.outMonth)}` : 'No payment has been posted yet'}>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><i className="h-2.5 w-2.5 rounded-full bg-coral" />Payments</span>
          </CardTitle>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={flow} margin={{ top: 8, right: 8, left: 6, bottom: 0 }}>
                <CartesianGrid stroke={HEX.grid} vertical={false} />
                <XAxis dataKey="month" {...AXIS} />
                <YAxis {...AXIS} width={62} tickFormatter={(v: number) => inrShort(v)} />
                <Tooltip {...TIP} cursor={{ fill: HEX.grid, opacity: 0.6 }} formatter={(v: number) => [inr(v), 'Payments']} />
                <Bar dataKey="outMonth" fill={HEX.coral} radius={[8, 8, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="xl:col-span-5">
          <CardTitle title="Receipts and payments" note="Cumulative since April">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><i className="h-2.5 w-2.5 rounded-full bg-leaf" />Receipts</span>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><i className="h-2.5 w-2.5 rounded-full bg-coral" />Payments</span>
          </CardTitle>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={flow} margin={{ top: 8, right: 8, left: 6, bottom: 0 }}>
                <defs>
                  <linearGradient id="adSanc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={HEX.leaf} stopOpacity={0.22} /><stop offset="1" stopColor={HEX.leaf} stopOpacity={0} /></linearGradient>
                  <linearGradient id="adSpent" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={HEX.coral} stopOpacity={0.22} /><stop offset="1" stopColor={HEX.coral} stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke={HEX.grid} vertical={false} />
                <XAxis dataKey="month" {...AXIS} />
                <YAxis {...AXIS} width={62} tickFormatter={(v: number) => inrShort(v)} />
                <Tooltip {...TIP} cursor={{ stroke: HEX.grid }} formatter={(v: number, name: string) => [inr(v), name === 'received' ? 'Receipts' : 'Payments']} />
                <Area type="stepAfter" dataKey="received" stroke={HEX.leaf} strokeWidth={2.6} fill="url(#adSanc)" dot={false} />
                <Area type="monotone" dataKey="spent" stroke={HEX.coral} strokeWidth={2.6} fill="url(#adSpent)" dot={{ r: 3.2, fill: '#fff', stroke: HEX.coral, strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-5">
          <CardTitle title="Budget use by head" note="Block Grant paid and committed against the approved budget">
            <Link to="/accountant/budget" className="text-[13px] font-semibold text-brand">All heads</Link>
          </CardTitle>
          {heads.length === 0 ? (
            <div className="py-10 text-center text-sm text-body">No budget has been approved yet. The Superintendent prepares it and the Principal approves it. Payments can be entered after that.</div>
          ) : (
            <div className="grid gap-1">
              {heads.map(h => {
                const used = Math.round(h.usedPct);
                return (
                  <Tap key={h.headId} chip="none" detail={() => headDetail(s, h, 'ACCOUNTANT')} className="-mx-2 block rounded-2xl px-2 py-2 hover:bg-ground">
                    <div className="mb-1.5 flex items-baseline gap-2 text-[14px]">
                      <span className="truncate font-medium">{h.code} · {h.name}</span>
                      <span className="num ml-auto whitespace-nowrap text-[12.5px] text-body">{inr(h.paid + h.committed)} of {inr(h.allocated)}</span>
                      <b className="w-11 text-right font-display text-[15px] font-semibold">{used}%</b>
                    </div>
                    <Progress value={h.usedPct} tone={used >= 90 ? 'rose' : used >= 75 ? 'amber' : 'brand'} />
                  </Tap>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="xl:col-span-7">
          <CardTitle title="Recent ledger entries" note={`Latest postings on the ${grantName}`}>
            <Link to="/accountant/ledger" className="text-[13px] font-semibold text-brand">General ledger</Link>
          </CardTitle>
          {recent.length === 0 ? (
            <div className="py-10 text-center text-sm text-body">The ledger is empty. Entries appear when a receipt is posted or a payment is paid.</div>
          ) : (
            <div className="grid gap-1">
              {recent.map(j => {
                const amt = bankAmount(s, j, BLOCK_GRANT);
                const moneyIn = amt >= 0;
                return (
                  <Tap key={j.id} chip="none" detail={() => journalDetail(s, j, 'ACCOUNTANT')} className="grid w-full grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-2 py-2.5 hover:bg-ground">
                    <span className={cx('grid h-9 w-9 place-items-center rounded-xl', moneyIn ? 'bg-leaf-tint text-leaf' : 'bg-amber-tint text-amber-deep')}>
                      {moneyIn ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-medium">{j.narration}</span>
                      <span className="block text-[12.5px] text-body">{j.voucherNo} · {fmtDate(j.date)} · {j.kind}</span>
                    </span>
                    <b className={cx('num whitespace-nowrap font-display text-[15px] font-semibold', moneyIn && 'text-leaf')}>{moneyIn ? '+ ' : ''}{inr(amt)}</b>
                  </Tap>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
