// The Principal's executive dashboard — the approved "design 10".
// Funds as a sum per account → the same figures as bars → what is waiting for a decision → trend and budget use.
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, BedDouble, Bell, CircleCheck, School } from 'lucide-react';
import { useStore } from '../../lib/store';
import type { Fund } from '../../lib/types';
import { BANK_LABEL, FUND_LABEL } from '../../lib/seed';
import { fundSummary, headRows, monthlyFlow, principalCounts, principalQueue, type ApprovalItem, type ApprovalKind, type FundSummary } from '../../lib/selectors';
import { fmtDate, fmtDay, fyStart, inr, inrShort } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { Card, CardTitle, HEX, Progress, SectionTitle, cx, useCountUp } from '../../ui';

const FUND_STYLE: Record<Fund, { solid: string; tint: string; hex: string; icon: typeof School; inLabel: string; inShort: string }> = {
  COLLEGE: { solid: 'bg-brand', tint: 'bg-brand-tint', hex: HEX.brand, icon: School, inLabel: 'Government sanctioned', inShort: 'Govt sanctioned' },
  HOSTEL: { solid: 'bg-leaf', tint: 'bg-leaf-tint', hex: HEX.leaf, icon: BedDouble, inLabel: 'Collection', inShort: 'Collection' },
};

function Figure({ label, value, sub, className }: { label: string; value: number; sub: string; className: string }) {
  const shown = useCountUp(value);
  return (
    <div className={cx('flex min-h-[124px] flex-col rounded-tile px-4 pb-3.5 pt-4', className)}>
      <div className="text-[13px] font-semibold opacity-80">{label}</div>
      <div className="num mt-auto whitespace-nowrap pt-3 font-display text-[22px] font-semibold tracking-tight">{inr(shown)}</div>
      <div className="mt-0.5 text-xs opacity-80">{sub}</div>
    </div>
  );
}
const Op = ({ children }: { children: string }) => <div className="hidden place-self-center font-display text-2xl font-medium text-mute xl:block">{children}</div>;

/** One account as one sum: opening + money in − spent = balance. */
function EquationRow({ f, inSub, fy }: { f: FundSummary; inSub: string; fy: string }) {
  const st = FUND_STYLE[f.fund];
  const Icon = st.icon;
  const spent = Math.round(f.spentPct);
  return (
    <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-[168px_minmax(0,1fr)_18px_minmax(0,1fr)_18px_minmax(0,1fr)_18px_minmax(0,1.15fr)]">
      <div className={cx('col-span-2 flex flex-col rounded-[26px] p-4 text-white sm:col-span-4 xl:col-span-1', st.solid)}>
        <span className="grid h-[42px] w-[42px] place-items-center rounded-[14px] bg-white/20"><Icon className="h-[18px] w-[18px]" /></span>
        <b className="mt-auto pt-4 font-display text-base font-semibold">{FUND_LABEL[f.fund]}</b>
        <small className="whitespace-nowrap text-[11.5px] opacity-90">{BANK_LABEL[f.fund]}</small>
      </div>
      <Figure label="Opening balance" value={f.opening} sub={`On ${fmtDate(fyStart(fy))}`} className="bg-sky-tint text-ink" />
      <Op>+</Op>
      <Figure label={st.inLabel} value={f.moneyIn} sub={inSub} className="bg-leaf-tint text-ink" />
      <Op>−</Op>
      <Figure label="Spent" value={f.spent} sub={`${spent}% of this year's funds`} className="bg-amber-tint text-ink" />
      <Op>=</Op>
      <Figure label="Balance" value={f.balance} sub={`${100 - spent}% still available`} className={cx(st.solid, 'text-white')} />
    </div>
  );
}

/** The same four figures as bars standing on one baseline, balance called out on top. */
function BarsTile({ f }: { f: FundSummary }) {
  const st = FUND_STYLE[f.fund];
  const Icon = st.icon;
  const total = f.opening + f.moneyIn || 1;
  const h = (n: number) => Math.max(0, Math.min(100, (n / total) * 100));
  const balance = useCountUp(f.balance);
  const cols = [
    { name: 'Opening balance', label: inr(f.opening), short: inrShort(f.opening), base: 0, height: h(f.opening), color: '#fff', opacity: 1 },
    { name: st.inShort, label: `+ ${inr(f.moneyIn)}`, short: `+ ${inrShort(f.moneyIn)}`, base: h(f.opening), height: h(f.moneyIn), color: st.hex, opacity: 0.5 },
    { name: 'Spent', label: `− ${inr(f.spent)}`, short: `− ${inrShort(f.spent)}`, base: 0, height: h(f.spent), color: HEX.coral, opacity: 1 },
    { name: 'Balance', label: inr(f.balance), short: inrShort(f.balance), base: 0, height: h(f.balance), color: st.hex, opacity: 1 },
  ];
  return (
    <div className={cx('rounded-panel px-6 py-[22px]', st.tint)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={cx('grid h-11 w-11 flex-none place-items-center rounded-[15px] text-white', st.solid)}><Icon className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0"><b className="block font-display text-[19px] font-semibold tracking-tight">{FUND_LABEL[f.fund]}</b><small className="text-[12.5px] text-body">{BANK_LABEL[f.fund]}</small></div>
        <div className="ml-auto text-right"><small className="block text-[12.5px] text-body">Balance</small><b className="num block font-display text-[26px] font-semibold leading-tight tracking-tight sm:text-[30px]">{inr(balance)}</b></div>
      </div>
      <div className="mt-3.5 grid grid-cols-4 gap-1.5 sm:gap-3">
        {cols.map(c => (
          <div key={c.name}>
            <div className="relative mt-7 h-[132px] border-b-2 border-ink/15">
              {c.base > 0 && <i className="absolute inset-x-2 bottom-0 bg-white/85" style={{ height: `${c.base}%` }} />}
              <i className="absolute inset-x-2 rounded-t-xl" style={{ bottom: `${c.base}%`, height: `${c.height}%`, background: c.color, opacity: c.opacity }} />
              <b className="num absolute -inset-x-2 whitespace-nowrap pb-1.5 text-center font-display text-[13.5px] font-semibold" style={{ bottom: `${Math.min(100, c.base + c.height)}%` }}><span className="hidden sm:inline">{c.label}</span><span className="sm:hidden">{c.short}</span></b>
            </div>
            <span className="mt-2 block text-center text-[11.5px] font-semibold leading-tight sm:text-[12.5px]">{c.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const KIND_STYLE: Record<ApprovalKind, { tint: string; solid: string; text: string }> = {
  purchases: { tint: 'bg-amber-tint', solid: 'bg-amber', text: 'text-amber' },
  bills: { tint: 'bg-sky-tint', solid: 'bg-sky', text: 'text-sky' },
  budgets: { tint: 'bg-brand-tint', solid: 'bg-brand', text: 'text-brand' },
  hostel: { tint: 'bg-leaf-tint', solid: 'bg-leaf', text: 'text-leaf' },
  tenders: { tint: 'bg-rose-tint', solid: 'bg-rose', text: 'text-rose' },
};
function DecisionCard({ item, onOpen }: { item: ApprovalItem; onOpen: () => void }) {
  const st = KIND_STYLE[item.kind];
  return (
    <button type="button" onClick={onOpen} className={cx('grid min-h-[138px] grid-cols-[minmax(0,1fr)_86px] overflow-hidden rounded-[26px] text-left transition hover:brightness-[.98] active:scale-[.995]', st.tint)}>
      <span className="flex min-w-0 flex-col px-5 pb-[18px] pt-5">
        <span className={cx('text-[11.5px] font-bold uppercase tracking-[.1em]', st.text)}>{item.kindLabel} · {item.stage}</span>
        <span className="mt-2 truncate font-display text-[17px] font-semibold tracking-tight">{item.title}</span>
        <span className="mt-0.5 truncate text-[13px] text-body">{item.sub}</span>
        <span className="num mt-auto pt-3 font-display text-[21px] font-semibold">{inr(item.amount)}</span>
      </span>
      <span className={cx('grid place-content-center rounded-[26px] text-center text-[12.5px] font-medium text-white', st.solid)}>
        <b className="block font-display text-[34px] font-semibold leading-none">{item.daysWaiting}</b>
        {item.daysWaiting === 0 ? 'came in today' : item.daysWaiting === 1 ? 'day waiting' : 'days waiting'}
      </span>
    </button>
  );
}

export default function PrincipalDashboard() {
  const s = useStore();
  const nav = useNavigate();
  const college = useMemo(() => fundSummary(s, 'COLLEGE'), [s]);
  const hostel = useMemo(() => fundSummary(s, 'HOSTEL'), [s]);
  const queue = useMemo(() => principalQueue(s, s.today), [s]);
  const counts = useMemo(() => principalCounts(s, s.today), [s]);
  const flow = useMemo(() => monthlyFlow(s, 'COLLEGE', s.today).map(m => ({ month: m.month, sanctioned: m.received / 1e5, spent: m.spent / 1e5 })), [s]);
  const heads = useMemo(() => headRows(s).filter(h => h.allocated > 0).map(h => ({ ...h, pct: Math.round((h.paid / h.allocated) * 100) })).sort((a, b) => b.pct - a.pct).slice(0, 6), [s]);
  const posted = s.sanctions.filter(x => x.status === 'Posted');
  const quarters = [...new Set(posted.map(x => x.quarter))].sort();
  const sanctionSub = posted.length === 0 ? 'No sanction recorded yet' : quarters.length === 1 ? `Q${quarters[0]} received` : `Q${quarters[0]} to Q${quarters[quarters.length - 1]} received`;
  const totalCount = useCountUp(counts.total, 500);
  // The greeting follows the real time of day; every business date on the page follows the demo clock.
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <PageHeader title={`${greeting}, Principal`} subtitle={`College and hostel funds as on ${fmtDay(s.today)}`} />

      <SectionTitle title="Funds this financial year" note="Each account reads as one sum" />
      <EquationRow f={college} inSub={sanctionSub} fy={s.fy} />
      <EquationRow f={hostel} inSub="Hostel fees from students" fy={s.fy} />
      <div className="mt-0.5 flex flex-wrap items-center gap-x-7 gap-y-1 rounded-[26px] bg-white px-6 py-3.5 text-[13.5px] text-body">
        <b className="mr-auto font-display text-[15px] font-semibold text-ink">Both accounts together</b>
        {[['Opening', college.opening + hostel.opening], ['Money in', college.moneyIn + hostel.moneyIn], ['Spent', college.spent + hostel.spent], ['Balance', college.balance + hostel.balance]].map(([k, v]) => (
          <span key={k as string}>{k}<b className="num ml-1.5 font-display text-[15px] font-semibold text-ink">{inr(v as number)}</b></span>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-2">
        <BarsTile f={college} />
        <BarsTile f={hostel} />
      </div>

      <div className="mt-[26px] grid grid-cols-1 gap-6 rounded-panel bg-sun p-6 lg:grid-cols-[264px_minmax(0,1fr)]">
        <div className="flex flex-col">
          <div className="flex items-center gap-2.5 text-sm font-semibold"><span className="grid h-9 w-9 place-items-center rounded-full bg-white/80"><Bell className="h-4 w-4" /></span>Waiting for you</div>
          <div className="num mt-3 font-display text-[104px] font-bold leading-[.95] tracking-tighter">{totalCount}</div>
          <h2 className="mt-1 text-[23px] font-semibold leading-tight tracking-tight">{counts.total === 1 ? 'approval needs your decision' : 'approvals need your decision'}</h2>
          <p className="mt-1.5 text-[13px] text-[#5B4A1E]">{counts.total > 4 ? 'The 4 oldest are shown here' : counts.total > 0 ? 'Oldest first' : 'Nothing is pending right now'}</p>
          <button type="button" onClick={() => nav('/principal/approvals')} className="mt-auto inline-flex items-center gap-2 self-start rounded-full bg-ink px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#2A2942]">
            {counts.total > 0 ? `Review all ${counts.total}` : 'Open approval centre'}<ArrowRight className="h-4 w-4" />
          </button>
        </div>
        {queue.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {queue.slice(0, 4).map(item => <DecisionCard key={item.kind + item.id} item={item} onOpen={() => nav(`/principal/approvals?tab=${item.kind}`)} />)}
          </div>
        ) : (
          <div className="grid min-h-[200px] place-content-center justify-items-center rounded-[26px] bg-white/60 p-6 text-center">
            <CircleCheck className="h-8 w-8 text-leaf" />
            <div className="mt-2 font-display text-lg font-semibold">Your desk is clear</div>
            <div className="mt-0.5 max-w-xs text-sm text-[#5B4A1E]">New bills, budgets, purchases, tenders and hostel expenses appear here as soon as they reach you.</div>
          </div>
        )}
      </div>

      <div className="mt-[26px] grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardTitle title="Sanctioned and spent" note="College account, cumulative ₹ lakh">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><i className="h-2.5 w-2.5 rounded-full bg-leaf" />Government sanctioned</span>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><i className="h-2.5 w-2.5 rounded-full bg-brand" />Spent</span>
          </CardTitle>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={flow} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                <defs>
                  <linearGradient id="pdSanc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={HEX.leaf} stopOpacity={0.22} /><stop offset="1" stopColor={HEX.leaf} stopOpacity={0} /></linearGradient>
                  <linearGradient id="pdSpent" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={HEX.brand} stopOpacity={0.2} /><stop offset="1" stopColor={HEX.brand} stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke={HEX.grid} vertical={false} />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: HEX.body }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: HEX.body }} />
                <Tooltip formatter={(v: number, name: string) => [inr(v * 1e5), name === 'sanctioned' ? 'Government sanctioned' : 'Spent']} contentStyle={{ borderRadius: 16, border: 'none', background: HEX.ink, color: '#fff', fontSize: 13 }} itemStyle={{ color: '#fff' }} labelStyle={{ color: '#C9C6E0' }} cursor={{ stroke: HEX.grid }} />
                <Area type="stepAfter" dataKey="sanctioned" stroke={HEX.leaf} strokeWidth={2.6} fill="url(#pdSanc)" dot={false} />
                <Area type="monotone" dataKey="spent" stroke={HEX.brand} strokeWidth={2.6} fill="url(#pdSpent)" dot={{ r: 3.2, fill: '#fff', stroke: HEX.brand, strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="xl:col-span-5">
          <CardTitle title="Budget used, by head" note="Spent as a share of each approved head">
            <button type="button" onClick={() => nav('/principal/budget')} className="text-[13px] font-semibold text-brand">All heads</button>
          </CardTitle>
          {heads.length === 0 ? (
            <div className="py-10 text-center text-sm text-body">No budget has been approved yet. The Superintendent prepares it and it comes to you for approval.</div>
          ) : (
            <div className="mt-1 grid gap-3.5">
              {heads.map(h => (
                <div key={h.headId} className="grid grid-cols-[minmax(0,130px)_minmax(0,1fr)_48px] items-center gap-3.5 text-[14.5px]" title={`${inrShort(h.paid)} of ${inrShort(h.allocated)}`}>
                  <span className="truncate">{h.name}</span>
                  <Progress value={h.pct} />
                  <b className="text-right font-display text-[15px] font-semibold">{h.pct}%</b>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
