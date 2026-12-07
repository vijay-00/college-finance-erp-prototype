import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarCheck, Download, Landmark, Paperclip, PieChart, PiggyBank, Vault } from 'lucide-react';
import { useStore } from '../../lib/store';
import { approvedBudgetTotal, budgetTotal, fundSummary, sanctionTotal } from '../../lib/selectors';
import { downloadCsv, fmtDate, inr, inrShort, quarterOf } from '../../lib/format';
import type { Sanction } from '../../lib/types';
import { Button, Card, CardTitle, DataTable, Empty, HEX, KeyValue, Modal, Pill, Progress, Stat, StatusPill, Timeline, cx, type Column } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { value?: number }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-2xl bg-ink px-3.5 py-2.5 text-[12.5px] text-white">
      <div className="font-display text-[13.5px] font-semibold text-[#C9C6E0]">Quarter {String(label).replace("Q", "")}</div>
      <div className="num mt-0.5 font-semibold text-white">{inr(Number(payload[0].value) || 0)}</div>
    </div>
  );
}

function Line({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'rose' | 'leaf' }) {
  return (
    <div className="flex items-baseline gap-3 py-2">
      <span className={cx('text-[14px]', strong ? 'font-semibold text-ink' : 'text-body')}>{label}</span>
      <span className={cx('num ml-auto', strong ? 'font-display text-[17px] font-semibold' : 'text-[14.5px] font-medium', tone === 'rose' && 'text-rose-deep', tone === 'leaf' && 'text-leaf')}>{value}</span>
    </div>
  );
}

export default function SanctionOverview() {
  const s = useStore();
  const nav = useNavigate();
  const [openId, setOpenId] = useState<string | null>(null);

  const m = useMemo(() => {
    const posted = s.sanctions.filter(x => x.status === 'Posted').sort((a, b) => b.date.localeCompare(a.date));
    const sanctioned = sanctionTotal(s);
    const opening = fundSummary(s, 'COLLEGE').opening;
    const approved = approvedBudgetTotal(s);
    return {
      posted, sanctioned, opening, approved,
      quarters: new Set(posted.map(x => x.quarter)).size,
      notBudgeted: opening + sanctioned - approved,
      awaiting: sum(s.budgets.filter(b => b.status === 'Submitted').map(budgetTotal)),
      byQuarter: ([1, 2, 3, 4] as const).map(q => ({ quarter: `Q${q}`, amount: sum(posted.filter(x => x.quarter === q).map(x => x.amount)) })),
    };
  }, [s]);

  const funds = m.opening + m.sanctioned;
  const open = m.posted.find(x => x.id === openId);
  const nowQ = quarterOf(s.today);
  // The same page serves the Principal, who reads it, and the Superintendent, who budgets against it.
  const principal = s.role === 'PRINCIPAL';
  const next = principal ? { label: 'Budget monitoring', to: '/principal/budget' } : { label: 'Prepare budget', to: '/superintendent/budgets' };

  const columns: Column<Sanction>[] = [
    { key: 'ref', header: 'Reference', render: r => <span className="font-semibold">{r.refNo}</span>, sort: r => r.refNo },
    { key: 'q', header: 'Quarter', render: r => <Pill tone="brand">Q{r.quarter}</Pill>, sort: r => r.quarter },
    { key: 'date', header: 'Date', render: r => fmtDate(r.date), sort: r => r.date },
    { key: 'dept', header: 'Department', render: r => <span className="text-body">{r.department}</span>, sort: r => r.department },
    { key: 'amount', header: 'Amount', align: 'right', render: r => <span className="font-semibold">{inr(r.amount)}</span>, sort: r => r.amount },
  ];

  const exportCsv = () => downloadCsv(`government-sanctions-${s.fy}.csv`, [
    ['Reference', 'Quarter', 'Date', 'Department', 'Amount'],
    ...m.posted.map(x => [x.refNo, `Q${x.quarter}`, fmtDate(x.date), x.department, x.amount]),
  ]);

  return (
    <div>
      <PageHeader title="Government sanction" subtitle={principal ? 'Sanction orders received from the government and posted to the college account by the Accountant.' : 'Sanction orders posted to the college account. The Accountant records them; you budget against them.'}>
        <Button icon={<PieChart />} onClick={() => nav(next.to)}>{next.label}</Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="brand" solid icon={<Landmark />} label={`Sanctioned in FY ${s.fy}`} value={inr(m.sanctioned)} sub={`${m.posted.length} ${m.posted.length === 1 ? 'order' : 'orders'} posted`} />
        <Stat tone="brand" icon={<CalendarCheck />} label="Quarters received" value={`${m.quarters} of 4`} sub={`The year is in Q${nowQ} now`} />
        <Stat tone="sky" icon={<Vault />} label="College opening balance" value={inr(m.opening)} sub="Brought forward on 1 April" />
        <Stat tone={m.notBudgeted < 0 ? 'rose' : 'leaf'} icon={<PiggyBank />} label="Not yet budgeted" value={inr(m.notBudgeted)} sub={m.notBudgeted < 0 ? 'Approved budget is ahead of funds received' : 'Opening and sanctioned, less approved budget'} />
      </div>

      <div className="mt-4 grid grid-cols-12 gap-4">
        <Card className="col-span-12 xl:col-span-7">
          <CardTitle title="Sanction by quarter" note="Amount released by the government in each quarter" />
          {m.posted.length === 0 ? (
            <Empty icon={<Landmark />} title="No sanction posted yet" body={principal ? 'When the Accountant records and posts a sanction order, it appears here.' : 'When the Accountant records and posts a sanction order, it appears here and you can prepare the budget against it.'} />
          ) : (
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={m.byQuarter} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} barCategoryGap="34%">
                  <CartesianGrid stroke={HEX.grid} vertical={false} />
                  <XAxis dataKey="quarter" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: HEX.body }} />
                  <YAxis axisLine={false} tickLine={false} width={74} tick={{ fontSize: 12, fill: HEX.body }} tickFormatter={(v: number) => inrShort(v)} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#F4F3F8' }} />
                  <Bar dataKey="amount" name="Sanctioned" fill={HEX.brand} radius={[8, 8, 0, 0]} maxBarSize={64} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="col-span-12 flex flex-col xl:col-span-5">
          <CardTitle title="From sanction to budget" note="What the college has received and how much of it is budgeted" />
          <div className="rounded-tile bg-ground px-4 py-2">
            <Line label="Opening balance" value={inr(m.opening)} />
            <Line label="Government sanctioned" value={inr(m.sanctioned)} />
            <div className="my-1 h-0.5 rounded-full bg-white" />
            <Line label="Funds to budget" value={inr(funds)} strong />
          </div>
          <div className="mt-3 px-4">
            <Line label="Approved budget" value={inr(m.approved)} />
            {m.awaiting > 0 && <Line label="Awaiting Principal approval" value={inr(m.awaiting)} />}
            <Line label="Not yet budgeted" value={inr(m.notBudgeted)} strong tone={m.notBudgeted < 0 ? 'rose' : 'leaf'} />
          </div>
          <div className="mt-2 px-4">
            <Progress value={funds > 0 ? (m.approved / funds) * 100 : 0} tone={m.notBudgeted < 0 ? 'rose' : 'brand'} />
            <div className="mt-1.5 text-xs text-body">
              {funds > 0 ? `${Math.round((m.approved / funds) * 100)}% of funds received is under an approved budget.` : 'No funds recorded for this year yet.'}
              {m.notBudgeted < 0 && ' The budget counts on sanctions still to come.'}
            </div>
          </div>
          <div className="mt-auto flex justify-end pt-5">
            <Button variant="soft" icon={<PieChart />} onClick={() => nav(next.to)}>{next.label}</Button>
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <CardTitle title="Posted sanctions" note="Read-only. Select a row to see the order and its history." />
        <DataTable<Sanction>
          rows={m.posted}
          columns={columns}
          rowKey={r => r.id}
          search={r => `${r.refNo} ${r.department} Q${r.quarter} ${r.remarks}`}
          placeholder="Search reference or department"
          onRowClick={r => setOpenId(r.id)}
          toolbar={m.posted.length > 0 ? <Button variant="soft" size="sm" icon={<Download />} onClick={exportCsv}>Export CSV</Button> : undefined}
          empty={<Empty icon={<Landmark />} title="No sanction posted yet" body="Sanction orders are recorded by the Accountant. You will be notified when one is posted." />}
        />
      </Card>

      <Modal open={!!open} onClose={() => setOpenId(null)} title={open ? `Sanction ${open.refNo}` : ''} note={open ? `Quarter ${open.quarter} · FY ${open.fy}` : undefined}
        footer={<><Button variant="soft" onClick={() => setOpenId(null)}>Close</Button><Button icon={<PieChart />} onClick={() => nav('/superintendent/budgets')}>Prepare budget</Button></>}>
        {open && (
          <div className="space-y-5">
            <div className="flex items-center gap-4 rounded-tile bg-brand-tint p-4">
              <span className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-brand text-white"><Landmark className="h-5 w-5" /></span>
              <div>
                <div className="text-[13px] font-semibold text-body">Amount sanctioned</div>
                <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(open.amount)}</div>
              </div>
              <div className="ml-auto"><StatusPill status={open.status} /></div>
            </div>
            <KeyValue items={[
              ['Reference number', open.refNo],
              ['Quarter', `Q${open.quarter} · FY ${open.fy}`],
              ['Sanction date', fmtDate(open.date)],
              ['Department', open.department],
              ['Credited to', open.bankAccount],
              ['Remarks', open.remarks || '—'],
            ]} />
            <div className="flex items-center gap-3 rounded-2xl bg-ground px-4 py-3 text-[14px]">
              <Paperclip className="h-4 w-4 flex-none text-body" />
              <span className={cx('truncate', open.document ? 'font-medium text-ink' : 'text-mute')}>{open.document ?? 'No sanction order attached'}</span>
            </div>
            <div>
              <div className="mb-3 font-display text-[16px] font-semibold">History</div>
              <Timeline events={open.history} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
