// Budget overview for the Assistant: read-only. Shows what the Principal has approved for each Block Grant head,
// how much of it is paid or committed to payments in progress, and what is still free for new payments.
import { Fragment, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BadgeIndianRupee, Download, Hourglass, Info, PieChart, Wallet } from 'lucide-react';
import { useStore } from '../../lib/store';
import type { Budget, BudgetHead } from '../../lib/types';
import { BLOCK_GRANT, INSTALMENT } from '../../lib/seed';
import { accountLabel, approvedBudgetTotal, budgetTotal, headRows, type HeadRow } from '../../lib/selectors';
import { downloadCsv, fmtDate, inr, inrShort, pct } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { Card, CardTitle, Button, Empty, HEX, KeyValue, Modal, Pill, Stat, StatusPill, Timeline, cx } from '../../ui';
import { HeadPositionTable, chartHeads, groupHeads, headLabel, headTotals, shortHead } from '../superintendent/Budgets';

const TIP = {
  contentStyle: { borderRadius: 16, border: 'none', background: HEX.ink, color: '#fff', fontSize: 13 },
  itemStyle: { color: '#fff' },
  labelStyle: { color: '#C9C6E0' },
};
const AXIS = { tickLine: false, axisLine: false } as const;

export default function BudgetOverview() {
  const s = useStore();
  const [openId, setOpenId] = useState<string | null>(null);

  const all = useMemo(() => headRows(s), [s]);
  const rows = useMemo(() => all.filter(r => r.allocated > 0), [all]);
  const unfunded = all.length - rows.length;
  const approved = useMemo(() => approvedBudgetTotal(s), [s]);
  const paid = rows.reduce((a, r) => a + r.paid, 0);
  const committed = rows.reduce((a, r) => a + r.committed, 0);
  const available = rows.reduce((a, r) => a + r.available, 0);
  const chart = useMemo(() => chartHeads(rows), [rows]);
  const budgets = useMemo(() => [...s.budgets].sort((a, b) => b.refNo.localeCompare(a.refNo)), [s.budgets]);
  const waiting = budgets.filter(b => b.status === 'Submitted');
  const open = s.budgets.find(b => b.id === openId) ?? null;

  const exportCsv = () => {
    const line = (label: string, xs: HeadRow[]) => { const t = headTotals(xs); return ['', '', label, t.moved, t.allocated, t.paid, t.committed, t.available, Math.round(t.usedPct)]; };
    downloadCsv(`block-grant-budget-by-head-${s.fy}.csv`, [
      ['Group', 'Code', 'Budget head', 'Moved (+/-)', 'Allocated', 'Paid', 'Committed', 'Available', 'Utilisation %'],
      ...groupHeads(s.heads, rows, r => r.headId).flatMap(g => [
        ...g.items.map(r => [g.group, r.code, r.name, r.movedIn - r.movedOut, r.allocated, r.paid, r.committed, r.available, Math.round(r.usedPct)]),
        line(`${g.group} total`, g.items),
      ]),
      line('Grand total', rows),
    ]);
  };

  return (
    <>
      <PageHeader title="Budget overview" subtitle={`The approved Block Grant budget for each head, and how much of it is still free for new payments from the ${accountLabel(s, BLOCK_GRANT)}. This view is read-only.`} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat solid tone="brand" label="Approved budget" value={inr(approved)} sub={`${rows.length} ${rows.length === 1 ? 'head' : 'heads'} with an allocation`} icon={<PieChart />} />
        <Stat tone="leaf" label="Paid" value={inr(paid)} sub={`${pct(paid, approved)}% of the approved budget`} icon={<BadgeIndianRupee />} />
        <Stat tone="amber" label="Committed" value={inr(committed)} sub="Payments submitted or approved, not yet paid" icon={<Hourglass />} />
        <Stat tone="sky" label="Available" value={inr(available)} sub="Free for new payments" icon={<Wallet />} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardTitle title="Budget and paid, by head" note={chart.others > 0 ? `The eight largest heads by budget. The other ${chart.others} are added together as Other heads.` : 'Approved allocation beside what has actually been paid'}>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><i className="h-2.5 w-2.5 rounded-full bg-brand" />Budget</span>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><i className="h-2.5 w-2.5 rounded-full bg-coral" />Paid</span>
          </CardTitle>
          {chart.bars.length === 0 ? (
            <Empty icon={<PieChart />} title="No approved budget yet" body="The Superintendent prepares the budget after a Block Grant instalment is posted, and the Principal approves it. The heads appear here as soon as that happens." />
          ) : (
            <div className="h-[350px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart.bars} margin={{ top: 8, right: 8, left: 24, bottom: 0 }} barGap={3} barCategoryGap="22%">
                  <CartesianGrid stroke={HEX.grid} vertical={false} />
                  <XAxis dataKey="name" {...AXIS} interval={0} height={104} angle={-28} textAnchor="end" tick={{ fontSize: 11.5, fill: HEX.body }} tickFormatter={(v: string) => shortHead(v)} />
                  <YAxis {...AXIS} width={62} tick={{ fontSize: 12, fill: HEX.body }} tickFormatter={(v: number) => inrShort(v)} />
                  <Tooltip {...TIP} cursor={{ fill: HEX.grid, opacity: 0.6 }} formatter={(v: number, name: string) => [inr(v), name]} />
                  <Bar dataKey="Budget" fill={HEX.brand} radius={[8, 8, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="Paid" fill={HEX.coral} radius={[8, 8, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="flex flex-col xl:col-span-4">
          <CardTitle title="Budget documents" note={`Block Grant · FY ${s.fy}`} />
          {budgets.length === 0 ? (
            <div className="grid flex-1 place-content-center py-8 text-center text-sm text-body">No budget has been prepared yet.</div>
          ) : (
            <div className="grid gap-2.5">
              {budgets.map(b => (
                <button key={b.id} type="button" onClick={() => setOpenId(b.id)} className={cx('rounded-tile p-3.5 text-left transition hover:brightness-[.98] active:scale-[.995]', b.status === 'Approved' ? 'bg-sky-tint' : b.status === 'Submitted' ? 'bg-amber-tint' : b.status === 'Returned' || b.status === 'Rejected' ? 'bg-rose-tint' : 'bg-ground')}>
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[14.5px] font-semibold">{b.title}</span>
                    <span className="ml-auto flex-none"><StatusPill status={b.status} /></span>
                  </span>
                  <span className="mt-0.5 block text-[12.5px] text-body">{b.refNo} · {b.kind} · {INSTALMENT[b.quarter]}</span>
                  <span className="num mt-2 block font-display text-[17px] font-semibold">{inr(budgetTotal(b))}</span>
                </button>
              ))}
            </div>
          )}
          <div className="mt-auto flex items-start gap-2.5 pt-4 text-[13px] leading-relaxed text-body">
            <Info className="mt-0.5 h-4 w-4 flex-none text-brand" />
            <span>
              Block Grant payments can be entered only against approved budgets. The other college accounts have no budget.
              {waiting.length > 0 && ` ${waiting.length === 1 ? 'One budget is' : `${waiting.length} budgets are`} with the Principal and ${waiting.length === 1 ? 'does' : 'do'} not add to any head until approved.`}
            </span>
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <CardTitle title="Head-wise position" note={unfunded > 0 ? `${unfunded} ${unfunded === 1 ? 'head has' : 'heads have'} no approved allocation, so no payment can be entered against ${unfunded === 1 ? 'it' : 'them'}` : 'Paid comes from the ledger. Committed is payments in progress.'} />
        <HeadPositionTable
          rows={rows}
          heads={s.heads}
          placeholder="Search a budget head"
          toolbar={rows.length > 0 ? <Button size="sm" variant="soft" icon={<Download />} onClick={exportCsv}>Export</Button> : undefined}
          empty={<Empty icon={<PieChart />} title="No head has an approved allocation" body="Block Grant payments can be entered only after the Principal approves a budget. Ask the Superintendent to submit one once the instalment is posted." />}
        />
      </Card>

      <Modal open={!!open} onClose={() => setOpenId(null)} title={open?.title ?? ''} note={open ? `${open.refNo} · ${open.kind} budget · ${INSTALMENT[open.quarter]}` : undefined}>
        {open && <BudgetDetail budget={open} heads={s.heads} />}
      </Modal>
    </>
  );
}

function BudgetDetail({ budget, heads }: { budget: Budget; heads: BudgetHead[] }) {
  const total = budgetTotal(budget);
  const approvedOn = budget.history.find(h => h.action === 'Approved')?.at;
  const ROW = 'grid grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-3 rounded-xl px-3 py-2 text-[14px]';
  return (
    <div className="grid gap-5">
      <div className={cx('flex flex-wrap items-center gap-3 rounded-tile p-5', budget.status === 'Approved' ? 'bg-sky-tint' : budget.status === 'Submitted' ? 'bg-amber-tint' : 'bg-ground')}>
        <div>
          <div className="text-[13px] font-semibold text-body">Budget total</div>
          <div className="num font-display text-[30px] font-semibold leading-tight tracking-tight">{inr(total)}</div>
        </div>
        <div className="ml-auto text-right">
          <StatusPill status={budget.status} />
          <div className="mt-1 text-[12.5px] text-body">{budget.status === 'Approved' ? 'Counts towards the heads below' : 'Does not count towards any head yet'}</div>
        </div>
      </div>
      <KeyValue items={[
        ['Reference', budget.refNo],
        ['Kind', <Pill key="k" tone={budget.kind === 'Original' ? 'brand' : 'sky'}>{budget.kind}</Pill>],
        ['Prepared against', `${INSTALMENT[budget.quarter]} of the Block Grant`],
        ['Sanction order', budget.sanctionRef || '—'],
        ['Approved on', approvedOn ? fmtDate(approvedOn) : 'Not approved yet'],
      ]} />
      <div>
        <div className="mb-2 font-display text-[16px] font-semibold">Allocation by head</div>
        <div className="grid gap-1">
          {groupHeads(heads, budget.lines, l => l.headId).map(g => {
            const groupTotal = g.items.reduce((a, l) => a + l.amount, 0);
            return (
              <Fragment key={g.group}>
                <div className="px-3 pb-0.5 pt-3 font-display text-[14.5px] font-semibold">{g.group}</div>
                {g.items.map(l => (
                  <div key={l.headId} className={ROW}>
                    <span className="truncate" title={headLabel({ heads }, l.headId)}>{headLabel({ heads }, l.headId)}</span>
                    <span className="num font-semibold">{inr(l.amount)}</span>
                    <span className="num text-right text-[12.5px] text-body">{pct(l.amount, total)}%</span>
                  </div>
                ))}
                <div className={cx(ROW, 'bg-ground font-semibold')}>
                  <span>{g.group} total</span>
                  <span className="num">{inr(groupTotal)}</span>
                  <span className="num text-right text-[12.5px] font-normal text-body">{pct(groupTotal, total)}%</span>
                </div>
              </Fragment>
            );
          })}
          <div className={cx(ROW, 'mt-2 bg-brand-tint font-display font-semibold')}>
            <span>Grand total</span>
            <span className="num text-[16px]">{inr(total)}</span>
            <span className="num text-right text-[12.5px] font-normal text-body">100%</span>
          </div>
        </div>
      </div>
      {budget.remarks && (
        <div>
          <div className="text-xs font-semibold text-mute">Remarks</div>
          <div className="mt-1 text-[14.5px]">{budget.remarks}</div>
        </div>
      )}
      <div>
        <div className="mb-3 font-display text-[16px] font-semibold">History</div>
        <Timeline events={budget.history} />
      </div>
    </div>
  );
}
