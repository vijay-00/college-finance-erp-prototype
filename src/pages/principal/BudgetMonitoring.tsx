// Budget monitoring for the Principal: the approved Block Grant budget against what has been paid and what is committed
// to payments still in the pipeline, head by head, with every payment entered under a head. Read-only.
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart as RePieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BadgeCheck, BadgeIndianRupee, Download, Gauge, Hourglass, PieChart, Wallet } from 'lucide-react';
import { useStore } from '../../lib/store';
import { approvedBudgetTotal, headRows, isCommitted, type HeadRow } from '../../lib/selectors';
import { downloadCsv, fmtDate, inr, inrShort } from '../../lib/format';
import type { Bill } from '../../lib/types';
import { Button, Card, CardTitle, DataTable, Empty, HEX, Modal, Progress, Stat, StatusPill, cx, type Column } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';
import { HeadPositionTable, chartHeads, groupHeads, headTotals, shortHead } from '../superintendent/Budgets';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const toneOf = (p: number) => (p >= 90 ? 'rose' : p >= 70 ? 'amber' : 'brand') as 'rose' | 'amber' | 'brand';
const SHARE_COLOURS = [HEX.brand, HEX.coral, HEX.leaf, HEX.sky, HEX.amber, HEX.rose, '#B8B5CC'];

interface Slice { key: string; name: string; value: number; headId?: string; colour: string }

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name?: string; value?: number; color?: string; payload?: { colour?: string } }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-2xl bg-ink px-3.5 py-2.5 text-[12.5px] text-white">
      {label && <div className="mb-1 font-display text-[13.5px] font-semibold text-[#C9C6E0]">{label}</div>}
      {payload.map(p => (
        <div key={p.name} className="flex items-center gap-2 text-white/85">
          <span className="h-2 w-2 rounded-full" style={{ background: p.payload?.colour ?? p.color }} />
          <span>{p.name}</span>
          <span className="num ml-auto pl-5 font-semibold text-white">{inr(Number(p.value) || 0)}</span>
        </div>
      ))}
    </div>
  );
}

function Figure({ label, value, tint, tone }: { label: string; value: string; tint: string; tone?: string }) {
  return (
    <div className={cx('rounded-tile p-4', tint)}>
      <div className="text-[12.5px] font-semibold text-body">{label}</div>
      <div className={cx('num mt-1 font-display text-[19px] font-semibold tracking-tight', tone)}>{value}</div>
    </div>
  );
}

export default function BudgetMonitoring() {
  const s = useStore();
  const [headId, setHeadId] = useState<string | null>(null);

  const m = useMemo(() => {
    const rows = headRows(s);
    const approved = approvedBudgetTotal(s);
    const paid = sum(rows.map(r => r.paid));
    const committed = sum(rows.map(r => r.committed));
    const funded = rows.filter(r => r.allocated > 0);
    const ranked = [...funded].sort((a, b) => b.allocated - a.allocated);
    const top = ranked.slice(0, 6);
    const rest = ranked.slice(6);
    const slices: Slice[] = top.map((r, i) => ({ key: r.headId, name: `${r.code} · ${r.name}`, value: r.allocated, headId: r.headId, colour: SHARE_COLOURS[i] }));
    if (rest.length) slices.push({ key: 'rest', name: `${rest.length} other ${rest.length === 1 ? 'head' : 'heads'}`, value: sum(rest.map(r => r.allocated)), colour: SHARE_COLOURS[6] });
    return {
      rows, approved, paid, committed, slices,
      // what each head has left, so budget held in a re-appropriation note waiting for your order is not counted as free
      available: sum(rows.map(r => r.available)),
      used: approved > 0 ? ((approved - sum(rows.map(r => r.available))) / approved) * 100 : 0,
      budgets: s.budgets.filter(b => b.status === 'Approved').length,
      high: funded.filter(r => r.usedPct >= 90).length,
      chart: chartHeads(rows),
    };
  }, [s]);

  const head = m.rows.find(r => r.headId === headId);
  const bills = useMemo(() => (headId ? s.bills.filter(b => b.headId === headId).sort((a, b) => b.date.localeCompare(a.date) || b.billNo.localeCompare(a.billNo)) : []), [s.bills, headId]);
  const billPaid = sum(bills.filter(b => b.status === 'Paid').map(b => b.amount));
  const billCommitted = sum(bills.filter(isCommitted).map(b => b.amount));
  const billOther = sum(bills.map(b => b.amount)) - billPaid - billCommitted;

  const billCols: Column<Bill>[] = [
    { key: 'no', header: 'Payment no.', render: b => <span className="num whitespace-nowrap font-semibold">{b.billNo}</span>, sort: b => b.billNo },
    { key: 'date', header: 'Date', render: b => <span className="whitespace-nowrap">{fmtDate(b.date)}</span>, sort: b => b.date },
    { key: 'vendor', header: 'Vendor', render: b => <div className="max-w-[280px]"><div className="truncate font-medium">{b.vendor}</div><div className="truncate text-[12.5px] text-body">{b.description}</div></div>, sort: b => b.vendor },
    { key: 'amount', header: 'Amount', align: 'right', render: b => <span className="font-semibold">{inr(b.amount)}</span>, sort: b => b.amount },
    { key: 'status', header: 'Status', render: b => <StatusPill status={b.status} />, sort: b => b.status },
  ];

  const exportCsv = () => {
    const line = (label: string, xs: HeadRow[]) => { const t = headTotals(xs); return ['', '', label, t.moved, t.allocated, t.paid, t.committed, t.available, Math.round(t.usedPct)]; };
    downloadCsv(`block-grant-budget-monitoring-${s.fy}.csv`, [
      ['Group', 'Code', 'Financial head', 'Moved (+/-)', 'Allocated', 'Paid', 'Committed', 'Available', 'Utilisation %'],
      ...groupHeads(s.heads, m.rows, r => r.headId).flatMap(g => [
        ...g.items.map(r => [g.group, r.code, r.name, r.movedIn - r.movedOut, r.allocated, r.paid, r.committed, r.available, Math.round(r.usedPct)]),
        line(`${g.group} total`, g.items),
      ]),
      line('Grand total', m.rows),
    ]);
  };
  const exportBills = () => head && downloadCsv(`payments-${`${head.code} ${head.name}`.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}.csv`, [
    ['Payment number', 'Payment date', 'Vendor', 'Description', 'Amount', 'Status'],
    ...bills.map(b => [b.billNo, fmtDate(b.date), b.vendor, b.description, b.amount, b.status]),
  ]);

  return (
    <div>
      <PageHeader title="Budget monitoring" subtitle="The approved Block Grant budget against what has been paid and what is still in the pipeline, head by head. Read-only.">
        <Button variant="soft" className="!bg-white" icon={<Download />} onClick={exportCsv}>Export CSV</Button>
      </PageHeader>

      <div className="five-up">
        <Stat tone="brand" solid icon={<BadgeCheck />} label="Approved budget" value={inr(m.approved)} sub={`${m.budgets} ${m.budgets === 1 ? 'budget' : 'budgets'} approved`} />
        <Stat tone="leaf" icon={<BadgeIndianRupee />} label="Paid" value={inr(m.paid)} sub="Paid and posted to the ledger" />
        <Stat tone="amber" icon={<Hourglass />} label="Committed" value={inr(m.committed)} sub="Unpaid payments and purchase orders awarded" />
        <Stat tone={m.available < 0 ? 'rose' : 'sky'} icon={<Wallet />} label="Available" value={inr(m.available)} sub="Approved less paid and committed" />
        <Stat tone="brand" icon={<Gauge />} label="Overall utilisation" value={`${Math.round(m.used)}%`} sub={m.high ? `${m.high} ${m.high === 1 ? 'head is' : 'heads are'} above 90%` : 'No head is above 90%'} />
      </div>

      <div className="mt-4 grid grid-cols-12 gap-4">
        <Card className="col-span-12 xl:col-span-8">
          <CardTitle title="Budget and actual, by head" note={m.chart.others > 0 ? `The eight largest heads by budget; the other ${m.chart.others} are added together as Other heads. Select a head to see its payments.` : 'Select a head to see its payments'}>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><span className="h-2.5 w-2.5 rounded-full bg-brand" />Budget</span>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><span className="h-2.5 w-2.5 rounded-full bg-coral" />Paid</span>
          </CardTitle>
          {m.chart.bars.length === 0 ? (
            <Empty icon={<PieChart />} title="No approved budget yet" body="When you approve the Superintendent's budget in the Approval centre, each head appears here." />
          ) : (
            <div className="h-[370px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={m.chart.bars} margin={{ top: 8, right: 4, left: 20, bottom: 0 }} barGap={3} barCategoryGap="22%" style={{ cursor: 'pointer' }}
                  onClick={st => { const id = st?.activePayload?.[0]?.payload?.headId; if (typeof id === 'string' && id) setHeadId(id); }}>
                  <CartesianGrid stroke={HEX.grid} vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} interval={0} angle={-28} textAnchor="end" height={104} tick={{ fontSize: 11.5, fill: HEX.body }} tickFormatter={(v: string) => shortHead(v)} />
                  <YAxis axisLine={false} tickLine={false} width={74} tick={{ fontSize: 12, fill: HEX.body }} tickFormatter={(v: number) => inrShort(v)} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#F4F3F8' }} />
                  <Bar dataKey="Budget" fill={HEX.brand} radius={[8, 8, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="Paid" fill={HEX.coral} radius={[8, 8, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="col-span-12 flex flex-col xl:col-span-4">
          <CardTitle title="Allocation share" note="Where the approved budget is placed" />
          {m.slices.length === 0 ? (
            <Empty title="Nothing allocated yet" body="Shares appear once a budget is approved." />
          ) : (
            <>
              <div className="relative mx-auto h-[190px] w-full max-w-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <RePieChart>
                    <Pie data={m.slices} dataKey="value" nameKey="name" innerRadius={62} outerRadius={90} paddingAngle={2} cornerRadius={6} stroke="none" startAngle={90} endAngle={-270}
                      onClick={(d: { headId?: string }) => { if (d?.headId) setHeadId(d.headId); }}>
                      {m.slices.map(x => <Cell key={x.key} fill={x.colour} style={{ cursor: x.headId ? 'pointer' : 'default', outline: 'none' }} />)}
                    </Pie>
                    <Tooltip content={<ChartTip />} />
                  </RePieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <div className="text-[11.5px] font-semibold text-mute">Approved</div>
                  <div className="num font-display text-[17px] font-semibold tracking-tight">{inrShort(m.approved)}</div>
                </div>
              </div>
              <ul className="-mx-2 mt-3 space-y-0.5">
                {m.slices.map(x => {
                  const inner = (
                    <>
                      <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: x.colour }} />
                      <span className="min-w-0 flex-1 truncate text-left text-[13.5px] font-medium">{x.name}</span>
                      <span className="num text-[12.5px] text-body">{inr(x.value)}</span>
                      <span className="num w-9 text-right text-[13px] font-semibold">{m.approved > 0 ? Math.round((x.value / m.approved) * 100) : 0}%</span>
                    </>
                  );
                  return (
                    <li key={x.key}>
                      {x.headId
                        ? <button type="button" onClick={() => setHeadId(x.headId ?? null)} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 transition hover:bg-ground">{inner}</button>
                        : <div className="flex items-center gap-2.5 px-2 py-1.5">{inner}</div>}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <CardTitle title="Head-wise position" note="Allocated includes budget moved by your note orders. Select a row to see every payment entered under that head." />
        <HeadPositionTable rows={m.rows} heads={s.heads} onRowClick={r => setHeadId(r.headId)} />
      </Card>

      <Modal open={!!head} onClose={() => setHeadId(null)} wide title={head ? `${head.code} · ${head.name}` : ''} note={head ? `${s.heads.find(h => h.id === head.headId)?.group ?? 'Financial head'} · ${bills.length} ${bills.length === 1 ? 'payment' : 'payments'} this year` : undefined}
        footer={<>{bills.length > 0 && <Button variant="soft" icon={<Download />} onClick={exportBills}>Export payments</Button>}<Button variant="soft" onClick={() => setHeadId(null)}>Close</Button></>}>
        {head && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Figure label="Allocated" value={inr(head.allocated)} tint="bg-brand-tint" />
              <Figure label="Paid" value={inr(head.paid)} tint="bg-leaf-tint" />
              <Figure label="Committed" value={inr(head.committed)} tint="bg-amber-tint" />
              <Figure label="Available" value={inr(head.available)} tint={head.available < 0 ? 'bg-rose-tint' : 'bg-sky-tint'} tone={head.available < 0 ? 'text-rose-deep' : undefined} />
            </div>
            <div>
              <div className="mb-1.5 flex items-baseline text-[13px] text-body">
                <span className="font-semibold">Utilisation</span>
                <span className="num ml-auto font-semibold text-ink">{Math.round(head.usedPct)}% of the allocation is paid or committed</span>
              </div>
              <Progress value={head.usedPct} tone={toneOf(head.usedPct)} />
            </div>
            <DataTable<Bill>
              rows={bills}
              columns={billCols}
              rowKey={b => b.id}
              pageSize={6}
              search={b => `${b.billNo} ${b.vendor} ${b.description} ${b.status}`}
              placeholder="Search payment or vendor"
              empty={<Empty title="No payments under this head yet" body={head.allocated > 0 ? 'The Assistant has not entered a payment under this head this year.' : 'This head has no approved budget, so no payment can be entered under it.'} />}
            />
            {bills.length > 0 && (
              <div className="grid grid-cols-1 gap-x-6 rounded-tile bg-ground px-4 py-2 md:grid-cols-3">
                {([['Paid', billPaid], ['In the pipeline', billCommitted], ['Draft, returned or rejected', billOther]] as [string, number][]).map(([label, value]) => (
                  <div key={label} className="flex items-baseline gap-3 py-1.5">
                    <span className="text-[13px] text-body">{label}</span>
                    <span className="num ml-auto font-display text-[15.5px] font-semibold">{inr(value)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
