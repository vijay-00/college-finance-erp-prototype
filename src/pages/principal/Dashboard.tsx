// The Principal's executive dashboard — the approved "design 10".
// Funds as one sum per block of accounts → the same figures as bars → what is waiting for a decision → trend and budget use.
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, Bell, CircleCheck } from 'lucide-react';
import { useStore } from '../../lib/store';
import { accountsOf, headRows, principalCounts, principalQueue, type ApprovalItem, type ApprovalKind } from '../../lib/selectors';
import { fmtDay, inr, inrShort } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { FundsThisYear } from '../../components/FundsWidget';
import { Tap } from '../../components/Detail';
import { accountsFlow, approvalDetail, headDetail, type Detail } from '../../lib/details';
import { Card, CardTitle, HEX, Progress, cx, useCountUp } from '../../ui';

const KIND_STYLE: Record<ApprovalKind, { tint: string; solid: string; text: string }> = {
  purchases: { tint: 'bg-amber-tint', solid: 'bg-amber', text: 'text-amber' },
  bills: { tint: 'bg-sky-tint', solid: 'bg-sky', text: 'text-sky' },
  budgets: { tint: 'bg-brand-tint', solid: 'bg-brand', text: 'text-brand' },
  reapp: { tint: 'bg-brand-tint', solid: 'bg-brand', text: 'text-brand' },
  hostel: { tint: 'bg-leaf-tint', solid: 'bg-leaf', text: 'text-leaf' },
  tenders: { tint: 'bg-rose-tint', solid: 'bg-rose', text: 'text-rose' },
};
function DecisionCard({ item, detail }: { item: ApprovalItem; detail: () => Detail }) {
  const st = KIND_STYLE[item.kind];
  return (
    <Tap detail={detail} chip="none" className={cx('grid min-h-[138px] grid-cols-[minmax(0,1fr)_86px] overflow-hidden rounded-[26px]', st.tint)}>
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
    </Tap>
  );
}

export default function PrincipalDashboard() {
  const s = useStore();
  const nav = useNavigate();
  const queue = useMemo(() => principalQueue(s, s.today), [s]);
  const counts = useMemo(() => principalCounts(s, s.today), [s]);
  // every college account together, month by month (the hostel's accounts have their own page)
  const flow = useMemo(() => accountsFlow(s, accountsOf(s, 'COLLEGE').map(a => a.id)).map(m => ({ month: m.month, sanctioned: m.received / 1e5, spent: m.spent / 1e5 })), [s]);
  const heads = useMemo(() => headRows(s).filter(h => h.allocated > 0).map(h => ({ ...h, pct: Math.round((h.paid / h.allocated) * 100) })).sort((a, b) => b.pct - a.pct).slice(0, 6), [s]);
  const totalCount = useCountUp(counts.total, 500);
  // The greeting follows the real time of day; every business date on the page follows the demo clock.
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <PageHeader title={`${greeting}, Principal`} subtitle={`College and hostel funds as on ${fmtDay(s.today)}`} />

      <FundsThisYear />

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
            {queue.slice(0, 4).map(item => <DecisionCard key={item.kind + item.id} item={item} detail={() => approvalDetail(s, item)} />)}
          </div>
        ) : (
          <div className="grid min-h-[200px] place-content-center justify-items-center rounded-[26px] bg-white/60 p-6 text-center">
            <CircleCheck className="h-8 w-8 text-leaf" />
            <div className="mt-2 font-display text-lg font-semibold">Your desk is clear</div>
            <div className="mt-0.5 max-w-xs text-sm text-[#5B4A1E]">New payments, budgets, re-appropriation notes, purchases, tenders and hostel payments appear here as soon as they reach you.</div>
          </div>
        )}
      </div>

      <div className="mt-[26px] grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardTitle title="Receipts and payments" note="All college accounts, cumulative ₹ lakh">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><i className="h-2.5 w-2.5 rounded-full bg-leaf" />Receipts</span>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><i className="h-2.5 w-2.5 rounded-full bg-brand" />Payments</span>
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
                <Tooltip formatter={(v: number, name: string) => [inr(v * 1e5), name === 'sanctioned' ? 'Receipts' : 'Payments']} contentStyle={{ borderRadius: 16, border: 'none', background: HEX.ink, color: '#fff', fontSize: 13 }} itemStyle={{ color: '#fff' }} labelStyle={{ color: '#C9C6E0' }} cursor={{ stroke: HEX.grid }} />
                <Area type="stepAfter" dataKey="sanctioned" stroke={HEX.leaf} strokeWidth={2.6} fill="url(#pdSanc)" dot={false} />
                <Area type="monotone" dataKey="spent" stroke={HEX.brand} strokeWidth={2.6} fill="url(#pdSpent)" dot={{ r: 3.2, fill: '#fff', stroke: HEX.brand, strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="xl:col-span-5">
          <CardTitle title="Budget used, by head" note="Block Grant spent as a share of each approved head">
            <button type="button" onClick={() => nav('/principal/budget')} className="text-[13px] font-semibold text-brand">All heads</button>
          </CardTitle>
          {heads.length === 0 ? (
            <div className="py-10 text-center text-sm text-body">No budget has been approved yet. The Superintendent prepares it and it comes to you for approval.</div>
          ) : (
            <div className="mt-1 grid gap-0.5">
              {heads.map(h => (
                <Tap key={h.headId} detail={() => headDetail(s, h, 'PRINCIPAL')} chip="none" label={`${h.code} ${h.name}: ${inrShort(h.paid)} of ${inrShort(h.allocated)}`} className="-mx-2 grid grid-cols-[minmax(0,190px)_minmax(0,1fr)_48px] items-center gap-3.5 rounded-2xl px-2 py-2 text-[14.5px] hover:bg-ground">
                  <span className="truncate" title={`${h.code} · ${h.name}`}>{h.code} · {h.name}</span>
                  <Progress value={h.pct} />
                  <b className="text-right font-display text-[15px] font-semibold">{h.pct}%</b>
                </Tap>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
