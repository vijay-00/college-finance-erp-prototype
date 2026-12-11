// The Superintendent's desk: the budget position, the funds in every account, and the payments, purchases,
// tenders and returned budgets waiting here.
import { useMemo, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, BadgeCheck, CornerUpLeft, FileCheck2, Gavel, Hourglass, Landmark, NotebookPen, PieChart, ShoppingCart, Undo2, Wallet } from 'lucide-react';
import { useStore } from '../../lib/store';
import { approvedBudgetTotal, budgetTotal, headRows, purchaseQuote, sanctionTotal } from '../../lib/selectors';
import { BLOCK_GRANT, INSTALMENT } from '../../lib/seed';
import { fmtDate, inr, inrShort } from '../../lib/format';
import { ROLE_PERSON } from '../../lib/types';
import { Button, Card, CardTitle, Empty, HEX, SectionTitle, Stat, StatusPill, cx } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';
import { headLabel } from './Budgets';
import { FundsThisYear } from '../../components/FundsWidget';
import { Tap, showDetail } from '../../components/Detail';
import { auditDetail, availableBudgetDetail, billsDetail, budgetDetail, budgetsDetail, fundDetail, purchasesDetail, tendersDetail, type Detail } from '../../lib/details';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name?: string; value?: number; color?: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-2xl bg-ink px-3.5 py-2.5 text-[12.5px] text-white">
      <div className="mb-1 font-display text-[13.5px] font-semibold text-[#C9C6E0]">{label}</div>
      {payload.map(p => (
        <div key={p.name} className="flex items-center gap-2 text-white/85">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span>{p.name}</span>
          <span className="num ml-auto pl-5 font-semibold text-white">{inr(Number(p.value) || 0)}</span>
        </div>
      ))}
    </div>
  );
}

/** One desk queue: a count, its value and a way in. Amber while something is waiting. */
function QueueCard({ open, icon, label, count, detail, idle }: { open: () => Detail; icon: ReactNode; label: string; count: number; detail: string; idle: string }) {
  const waiting = count > 0;
  return (
    <Tap detail={open} chip="none" className={cx('group flex min-h-[158px] flex-col rounded-[26px] p-[18px]', waiting ? 'bg-amber-tint' : 'bg-white')}>
      <div className="flex items-start gap-3">
        <span className={cx('grid h-9 w-9 flex-none place-items-center rounded-xl [&>svg]:h-[17px] [&>svg]:w-[17px]', waiting ? 'bg-amber text-white' : 'bg-ground text-body')}>{icon}</span>
        <span className="pt-2 text-[13.5px] font-semibold leading-tight text-body">{label}</span>
      </div>
      <div className="mt-auto flex items-end gap-3 pt-4">
        <div className="min-w-0">
          <div className="num font-display text-[34px] font-semibold leading-none tracking-tight">{count}</div>
          <div className={cx('num mt-1.5 text-xs', waiting ? 'font-semibold text-amber-deep' : 'text-body')}>{waiting ? detail : idle}</div>
        </div>
        <span className={cx('ml-auto grid h-9 w-9 flex-none place-items-center rounded-full text-ink transition group-hover:bg-brand group-hover:text-white', waiting ? 'bg-white' : 'bg-ground')}><ArrowRight className="h-4 w-4" /></span>
      </div>
    </Tap>
  );
}

export default function Dashboard() {
  const s = useStore();
  const nav = useNavigate();

  const m = useMemo(() => {
    const rows = headRows(s);
    const approved = approvedBudgetTotal(s);
    const paid = sum(rows.map(r => r.paid));
    const committed = sum(rows.map(r => r.committed));
    const submitted = s.budgets.filter(b => b.status === 'Submitted');
    const returned = s.budgets.filter(b => b.status === 'Returned');
    const returnedNotes = (s.reappropriations ?? []).filter(n => n.status === 'Returned');
    const bills = s.bills.filter(b => b.status === 'Pending Verification');
    const purchases = s.purchases.filter(p => p.status === 'Pending Verification');
    const tenders = s.tenders.filter(t => t.status === 'Pending Verification');
    const mine = s.audit.filter(a => a.by === 'SUPERINTENDENT');
    return {
      rows, approved, paid, committed,
      sanctioned: sanctionTotal(s),
      sanctions: s.sanctions.filter(x => x.status === 'Posted').length,
      prepared: sum(s.budgets.filter(b => b.status !== 'Rejected').map(budgetTotal)),
      preparedCount: s.budgets.filter(b => b.status !== 'Rejected').length,
      awaiting: sum(submitted.map(budgetTotal)), awaitingCount: submitted.length,
      approvedCount: s.budgets.filter(b => b.status === 'Approved').length,
      // what each head has left, so budget held in a re-appropriation note waiting for the Principal is not counted as free
      available: sum(rows.map(r => r.available)), held: sum(rows.map(r => r.reservedOut)),
      returnedNotes, returnedNoteAmount: sum(returnedNotes.map(n => n.amount)),
      bills, billAmount: sum(bills.map(b => b.amount)),
      purchases, purchaseAmount: sum(purchases.map(purchaseQuote)),
      tenders, tenderAmount: sum(tenders.map(t => t.estimate)),
      returned, returnedAmount: sum(returned.map(budgetTotal)),
      billsVerified: mine.filter(a => a.entity === 'Payment' && a.action.startsWith('Verified')).length,
      billsReturned: mine.filter(a => a.entity === 'Payment' && a.action.startsWith('Returned')).length,
      billsRejected: mine.filter(a => a.entity === 'Payment' && a.action.startsWith('Rejected')).length,
      chart: rows.filter(r => r.allocated > 0 || r.paid > 0).map(r => ({ name: r.name, Budget: r.allocated, Paid: r.paid })),
      budgets: [...s.budgets].reverse(),
    };
  }, [s]);

  const returnedCount = m.returned.length + m.returnedNotes.length;
  const waitingTotal = m.bills.length + m.purchases.length + m.tenders.length + returnedCount;
  const R = 'SUPERINTENDENT' as const;
  /** Budgets and re-appropriation notes the Principal sent back: both wait here for correction. */
  const returnedDetail = (): Detail => ({
    kicker: 'Returned by the Principal', tone: returnedCount ? 'rose' : 'neutral', label: 'Returned to you', value: inr(m.returnedAmount + m.returnedNoteAmount),
    sub: returnedCount ? `${returnedCount} to correct` : 'Nothing to correct', title: 'To correct',
    rows: [
      ...m.returned.map(b => ({ label: b.title, sub: `Budget · ${INSTALMENT[b.quarter]}`, value: inr(budgetTotal(b)) })),
      ...m.returnedNotes.map(n => ({ label: `${headLabel(s, n.fromHeadId)} to ${headLabel(s, n.toHeadId)}`, sub: 'Re-appropriation note', value: inr(n.amount) })),
    ],
    empty: 'No budget or re-appropriation note needs correction.',
    note: "Open it, read the Principal's remarks, correct it and put it up again.",
    action: { label: 'Open budget management', to: m.returnedNotes.length && !m.returned.length ? '/superintendent/budgets?tab=reapp' : '/superintendent/budgets' },
  });
  const live = s.budgets.filter(b => b.status !== 'Rejected');
  const mine = s.audit.filter(a => a.by === R && a.entity === 'Payment');

  return (
    <div>
      <PageHeader title="Dashboard" subtitle={`${ROLE_PERSON.SUPERINTENDENT} · budget position and the work waiting at your desk`}>
        <Button icon={<PieChart />} onClick={() => nav('/superintendent/budgets')}>Prepare budget</Button>
      </PageHeader>

      <FundsThisYear />

      <SectionTitle title="Block Grant budget" note="What has been received from the government, and the budget prepared and approved against it." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6 xl:grid-cols-5">
        <Stat className="md:col-span-3 xl:col-span-1" tone="brand" solid icon={<Landmark />} label="Block Grant received" value={inr(m.sanctioned)} sub={`${m.sanctions} ${m.sanctions === 1 ? 'instalment' : 'instalments'} received this year`} onClick={() => showDetail(fundDetail(s, BLOCK_GRANT, 'in', R))} />
        <Stat className="md:col-span-3 xl:col-span-1" tone="brand" icon={<NotebookPen />} label="Budget prepared" value={inr(m.prepared)} sub={`${m.preparedCount} ${m.preparedCount === 1 ? 'budget' : 'budgets'}, drafts included`} onClick={() => showDetail(budgetsDetail(s, 'Budget prepared', 'Drafts included', 'brand', live, 'No budget has been prepared yet. Start once the first instalment of the Block Grant is received.', 'Every budget prepared this year is counted, whatever its status, except rejected ones.', R))} />
        <Stat className="md:col-span-2 xl:col-span-1" tone="amber" icon={<Hourglass />} label="Awaiting Principal approval" value={inr(m.awaiting)} sub={m.awaitingCount ? `${m.awaitingCount} submitted` : 'Nothing with the Principal'} onClick={() => showDetail(budgetsDetail(s, 'Awaiting Principal approval', m.awaitingCount ? `${m.awaitingCount} submitted` : 'Nothing with the Principal', 'amber', live.filter(b => b.status === 'Submitted'), 'Nothing is with the Principal right now.', 'A submitted budget cannot be edited until the Principal approves or returns it.', R))} />
        <Stat className="md:col-span-2 xl:col-span-1" tone="sky" icon={<BadgeCheck />} label="Approved budget" value={inr(m.approved)} sub={`${m.approvedCount} approved`} onClick={() => showDetail(budgetsDetail(s, 'Approved budget', `${m.approvedCount} approved`, 'sky', live.filter(b => b.status === 'Approved'), 'No budget has been approved yet.', 'Payments can be entered only against heads in an approved budget.', R))} />
        <Stat className="col-span-2 md:col-span-2 xl:col-span-1" tone={m.available < 0 ? 'rose' : 'leaf'} icon={<Wallet />} label="Available budget" value={inr(m.available)} sub={m.held > 0 ? 'Approved less paid, committed and held in notes' : 'Approved less paid and committed'} onClick={() => showDetail(availableBudgetDetail(s, R))} />
      </div>


      <SectionTitle title="Waiting at your desk" note={waitingTotal ? `${waitingTotal} ${waitingTotal === 1 ? 'item needs' : 'items need'} your attention` : 'Your desk is clear'} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <QueueCard open={() => billsDetail('Waiting at your desk', 'Payments awaiting verification', 'from the Assistant', m.bills.length ? 'amber' : 'neutral', m.bills, 'No payment is waiting. One arrives here as soon as the Assistant submits it.', m.bills.length ? 'Check the document, the amount and the budget head or payment head, then forward to the Principal.' : undefined, { label: 'Open payment verification', to: '/superintendent/payments' })} icon={<FileCheck2 />} label="Payments awaiting verification" count={m.bills.length} detail={inr(m.billAmount)} idle="No payments to verify" />
        <QueueCard open={() => purchasesDetail(s, m.purchases, R)} icon={<ShoppingCart />} label="Purchases awaiting verification" count={m.purchases.length} detail={inr(m.purchaseAmount)} idle="No purchase requests waiting" />
        <QueueCard open={() => tendersDetail(s, m.tenders, R)} icon={<Gavel />} label="Tenders awaiting review" count={m.tenders.length} detail={`Estimate ${inr(m.tenderAmount)}`} idle="No tenders to review" />
        <QueueCard open={returnedDetail} icon={<Undo2 />} label="Budgets and notes returned to you" count={returnedCount} detail={inr(m.returnedAmount + m.returnedNoteAmount)} idle="Nothing needs correction" />
      </div>

      <div className="mt-4 grid grid-cols-12 gap-4">
        <Card className="col-span-12 xl:col-span-8">
          <CardTitle title="Budget and paid, by head" note="Block Grant: approved allocation against what has been paid so far">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><span className="h-2.5 w-2.5 rounded-full bg-brand" />Budget</span>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-body"><span className="h-2.5 w-2.5 rounded-full bg-coral" />Paid</span>
          </CardTitle>
          {m.chart.length === 0 ? (
            <Empty icon={<PieChart />} title="No approved budget yet" body="Once the Principal approves a budget, each head's allocation and spending appears here.">
              <Button size="sm" onClick={() => nav('/superintendent/budgets')}>Prepare budget</Button>
            </Empty>
          ) : (
            <div className="h-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={m.chart} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} barGap={3} barCategoryGap="22%">
                  <CartesianGrid stroke={HEX.grid} vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} interval={0} angle={-28} textAnchor="end" height={78} tick={{ fontSize: 11.5, fill: HEX.body }} />
                  <YAxis axisLine={false} tickLine={false} width={74} tick={{ fontSize: 12, fill: HEX.body }} tickFormatter={(v: number) => inrShort(v)} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#F4F3F8' }} />
                  <Bar dataKey="Budget" fill={HEX.brand} radius={[8, 8, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="Paid" fill={HEX.coral} radius={[8, 8, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <div className="col-span-12 flex flex-col gap-4 xl:col-span-4">
          <Card>
            <CardTitle title="Your payment verification" note="From the audit trail of this desk">
              <Link to="/superintendent/history" className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-brand hover:bg-brand-tint">History</Link>
            </CardTitle>
            <div className="grid grid-cols-2 gap-3">
              <Tap detail={() => auditDetail('Payments verified', 'forwarded to the Principal', 'leaf', mine.filter(a => a.action.startsWith('Verified')), 'You have not verified a payment yet.', R)} className="rounded-tile bg-leaf-tint p-4">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-body"><BadgeCheck className="h-4 w-4 text-leaf" />Verified</div>
                <div className="num mt-2 font-display text-[28px] font-semibold leading-none tracking-tight">{m.billsVerified}</div>
                <div className="mt-1 text-xs text-body">forwarded to Principal</div>
              </Tap>
              <Tap detail={() => auditDetail('Payments returned', 'sent back for correction', 'rose', mine.filter(a => a.action.startsWith('Returned') || a.action.startsWith('Rejected')), 'You have not returned or rejected a payment.', R)} className="rounded-tile bg-rose-tint p-4">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-body"><CornerUpLeft className="h-4 w-4 text-rose-deep" />Returned</div>
                <div className="num mt-2 font-display text-[28px] font-semibold leading-none tracking-tight">{m.billsReturned}</div>
                <div className="mt-1 text-xs text-body">{m.billsRejected ? `and ${m.billsRejected} rejected` : 'sent back for correction'}</div>
              </Tap>
            </div>
          </Card>

          <Card className="flex-1">
            <CardTitle title="Budgets and their status" />
            {m.budgets.length === 0 ? (
              <Empty title="No budget prepared yet" body="Start with the original budget for the year once the first instalment of the Block Grant is received.">
                <Button size="sm" onClick={() => nav('/superintendent/budgets')}>Prepare budget</Button>
              </Empty>
            ) : (
              <ul className="-mx-2 space-y-0.5">
                {m.budgets.slice(0, 6).map(b => (
                  <li key={b.id}>
                    <button type="button" onClick={() => showDetail(budgetDetail(s, b, R))} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-ground">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14.5px] font-semibold">{b.title}</span>
                        <span className="block truncate text-[12.5px] text-body">{INSTALMENT[b.quarter]} · {b.kind} · {fmtDate(b.history[b.history.length - 1]?.at ?? s.today)}</span>
                      </span>
                      <span className="flex flex-none flex-col items-end gap-1">
                        <span className="num text-[14px] font-semibold">{inr(budgetTotal(b))}</span>
                        <StatusPill status={b.status} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
