// Purchase verification. Each purchase reaches the Superintendent twice: first its need (the requisition at its
// estimate, checked against the budget head), then its award (the comparative statement and the recommended bid,
// which is held on the head once the Principal awards it).
import { useMemo, useState, type ReactNode } from 'react';
import { BadgeCheck, CornerUpLeft, Gavel, Hourglass, Send, ShoppingCart } from 'lucide-react';
import { useStore, type Decision } from '../../lib/store';
import { headRow, lastEventAt, lowestBid, purchaseStage, purchaseTotal, purchaseValue, recommendedBid, vendorName } from '../../lib/selectors';
import { daysBetween, fmtDate, inr } from '../../lib/format';
import { ROLE_LABEL, ROLE_PERSON, type BudgetHead, type Purchase } from '../../lib/types';
import { Button, Card, CardTitle, DataTable, DecisionPanel, Empty, KeyValue, Modal, Pill, SectionTitle, Stat, StatusPill, Timeline, cx, report, type Column } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';
import { ComparativeStatement, ItemsTable, OrderPanel, PurchaseTrack, SetbackNote, Warn } from '../../components/PurchaseParts';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** A Block Grant budget head as the government prints it: code, then name. */
const headLabel = (d: { heads: BudgetHead[] }, id: string) => { const h = d.heads.find(x => x.id === id); return h ? `${h.code} · ${h.name}` : '—'; };
const waitingLabel = (days: number) => (days <= 0 ? 'Came in today' : days === 1 ? 'Waiting 1 day' : `Waiting ${days} days`);
const DONE: Record<'need' | 'award', Record<Decision, string>> = {
  need: { approve: 'Need verified and sent to the Principal', return: 'Requisition returned to the Assistant', reject: 'Purchase rejected' },
  award: { approve: 'Bid evaluation verified and sent to the Principal', return: 'Bid evaluation returned to the Assistant', reject: 'Purchase rejected' },
};
const waiting = (p: Purchase) => p.status === 'Need Verification' || p.status === 'Award Verification';

function Line({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'rose' | 'leaf' }) {
  return (
    <div className="flex items-baseline gap-3 py-1.5">
      <span className={cx('text-[13.5px]', strong ? 'font-semibold text-ink' : 'text-body')}>{label}</span>
      <span className={cx('num ml-auto', strong ? 'font-display text-[16px] font-semibold' : 'text-[14px] font-medium', tone === 'rose' && 'text-rose-deep', tone === 'leaf' && 'text-leaf')}>{value}</span>
    </div>
  );
}

function PurchaseBody({ purchase: p, onDone }: { purchase: Purchase; onDone: () => void }) {
  const s = useStore();
  const pending = waiting(p);
  const stage = p.status === 'Award Verification' || p.tender ? 'award' : 'need';
  const row = headRow(s, p.headId);
  const estimate = purchaseTotal(p);
  const rec = recommendedBid(p);
  const l1 = lowestBid(p);
  const amount = stage === 'award' ? rec?.amount ?? estimate : estimate;
  const after = row.available - amount;
  const raisedBy = p.history[0]?.by ?? 'ACCOUNTANT';
  const decide = (decision: Decision, remarks: string) => { if (report(s.verifyPurchase(p.id, decision, remarks), DONE[stage][decision])) onDone(); };
  const facts: [string, ReactNode][] = [
    ['Requisition', <span className="num">{p.reqNo} · {fmtDate(p.date)}</span>],
    ['Block Grant budget head', `${row.code} · ${row.name}`],
    ['Raised by', `${ROLE_PERSON[raisedBy]} · ${ROLE_LABEL[raisedBy]}`],
  ];
  if (p.tender) facts.push(['Tender', <span className="num">{p.tender.refNo} · published {fmtDate(p.tender.published)}</span>], ['Bids', `${p.tender.bids.length} received · ${p.tender.bids.filter(b => b.qualified).length} qualified`]);

  return (
    <div className="space-y-5">
      <PurchaseTrack d={s} p={p} />
      <SetbackNote p={p} />
      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-4 md:col-span-7">
          <div className="flex items-center gap-4 rounded-tile bg-brand-tint p-4">
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-body">{stage === 'award' ? (p.award ? 'Awarded amount' : 'Recommended bid') : 'Estimated value'}</div>
              <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(p.award?.amount ?? amount)}</div>
              <div className="truncate text-xs text-body">{stage === 'award' ? vendorName(s, p.award?.vendorId ?? rec?.vendorId) : `${p.items.length} ${p.items.length === 1 ? 'item' : 'items'} at estimated rates`}</div>
            </div>
            <div className="ml-auto"><StatusPill status={p.status} /></div>
          </div>
          <KeyValue items={facts} />
          <div>
            <div className="text-xs font-semibold text-mute">Justification</div>
            <div className="mt-1 rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-ink">{p.justification || 'No justification given.'}</div>
          </div>
        </div>
        <div className="col-span-12 space-y-3 md:col-span-5">
          <div className={cx('rounded-tile p-4', pending && after < 0 ? 'bg-rose-tint' : 'bg-sky-tint')}>
            <div className="mb-1 font-display text-[16px] font-semibold">Budget for {row.code} · {row.name}</div>
            <Line label="Allocated" value={inr(row.allocated)} />
            <Line label="Paid" value={inr(row.paid)} />
            <Line label="Payments in progress" value={inr(row.committed - row.held)} />
            <Line label="Held by purchase orders" value={inr(row.held)} />
            <Line label="Available" value={inr(row.available)} strong />
            {pending && <>
              <div className="my-1 h-0.5 rounded-full bg-white/70" />
              <Line label={stage === 'award' ? 'Recommended bid' : 'Estimated value'} value={inr(amount)} />
              <Line label={stage === 'award' ? 'Left after the award' : 'Left if bought at the estimate'} value={inr(after)} strong tone={after < 0 ? 'rose' : 'leaf'} />
            </>}
          </div>
          {pending && after < 0 && <Warn>The head is short by {inr(-after)}. This cannot be forwarded; return it to the Assistant.</Warn>}
          {pending && stage === 'need' && <div className="rounded-2xl bg-ground px-4 py-3 text-[13px] text-body">Nothing is held on the head yet. Once the Principal approves the need, the Assistant publishes the tender; the amount is held only when the tender is awarded.</div>}
          {pending && stage === 'award' && rec && l1 && <div className="rounded-2xl bg-ground px-4 py-3 text-[13px] text-body">Estimate {inr(estimate)} · lowest qualified bid {inr(l1.amount)}. On award the purchase order is issued and {inr(rec.amount)} is held on the head until it is paid.</div>}
        </div>
      </div>

      {p.award && <OrderPanel d={s} p={p} />}

      <div>
        <div className="mb-2 font-display text-[16px] font-semibold">Items needed</div>
        <ItemsTable p={p} />
      </div>

      {p.tender && (
        <div>
          <div className="mb-2 flex items-baseline gap-3">
            <div className="font-display text-[16px] font-semibold">Comparative statement</div>
            <span className="text-[12.5px] text-body">Qualified bids ranked by amount</span>
          </div>
          <ComparativeStatement d={s} p={p} />
        </div>
      )}

      {pending && <DecisionPanel approveLabel="Verify and forward" onDecide={decide} />}

      <div className="rounded-tile bg-ground p-4">
        <div className="mb-3 font-display text-[16px] font-semibold">History</div>
        <Timeline events={p.history} />
      </div>
    </div>
  );
}

export default function PurchaseVerification() {
  const s = useStore();
  const [openId, setOpenId] = useState<string | null>(null);

  const m = useMemo(() => {
    const queue = s.purchases.filter(waiting).sort((a, b) => lastEventAt(a).localeCompare(lastEventAt(b)));
    const others = s.purchases.filter(p => !waiting(p)).sort((a, b) => b.date.localeCompare(a.date));
    const of = (...st: Purchase['status'][]) => s.purchases.filter(p => st.includes(p.status));
    return { queue, others, withPrincipal: of('Need Approval', 'Award Approval'), orders: of('Ordered', 'Received'), back: of('Returned', 'Evaluation Returned', 'Rejected') };
  }, [s]);

  const open = s.purchases.find(p => p.id === openId);
  const openPending = !!open && waiting(open);

  const columns: Column<Purchase>[] = [
    { key: 'no', header: 'Requisition', render: p => <span className="num font-semibold">{p.reqNo}</span>, sort: p => p.reqNo },
    { key: 'title', header: 'Title', render: p => <span className="font-medium">{p.title}</span>, sort: p => p.title },
    { key: 'head', header: 'Budget head', render: p => <span className="text-body">{headLabel(s, p.headId)}</span>, sort: p => headLabel(s, p.headId) },
    { key: 'ref', header: 'Tender · order', render: p => <span className="num text-[13px] text-body">{p.award?.poNo ?? p.tender?.refNo ?? '—'}</span>, sort: p => p.award?.poNo ?? p.tender?.refNo ?? '' },
    { key: 'value', header: 'Value', align: 'right', render: p => <span className="font-semibold">{inr(purchaseValue(p))}</span>, sort: p => purchaseValue(p) },
    { key: 'status', header: 'Status', render: p => <StatusPill status={p.status} />, sort: p => p.status },
  ];

  return (
    <div>
      <PageHeader title="Purchase verification" subtitle="Each purchase comes to you twice: the need before the tender, and the award after the bids." />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="amber" solid={m.queue.length > 0} icon={<Hourglass />} label="Awaiting verification" value={m.queue.length} sub={m.queue.length ? [['need', 'needs'], ['award', 'awards']].map(([k, many]) => { const c = m.queue.filter(p => purchaseStage(p) === k).length; return `${c} ${c === 1 ? k : many}`; }).join(' · ') : 'Your queue is clear'} />
        <Stat tone="sky" icon={<Send />} label="With the Principal" value={m.withPrincipal.length} sub={m.withPrincipal.length ? inr(sum(m.withPrincipal.map(purchaseValue))) : 'Nothing forwarded and waiting'} />
        <Stat tone="leaf" icon={<BadgeCheck />} label="Purchase orders" value={m.orders.length} sub={m.orders.length ? `${inr(sum(m.orders.map(p => p.award?.amount ?? 0)))} awarded` : 'None awarded yet'} />
        <Stat tone="rose" icon={<CornerUpLeft />} label="Returned or rejected" value={m.back.length} sub={m.back.length ? inr(sum(m.back.map(purchaseValue))) : 'None sent back'} />
      </div>

      <SectionTitle title="Waiting for you" note={m.queue.length ? 'Oldest first' : undefined} />
      {m.queue.length === 0 ? (
        <Card>
          <Empty icon={<ShoppingCart />} title="Nothing to verify" body="A purchase arrives here when the Assistant submits its need, and again when the bids are evaluated." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {m.queue.map(p => {
            const row = headRow(s, p.headId);
            const award = purchaseStage(p) === 'award';
            const amount = award ? purchaseValue(p) : purchaseTotal(p);
            return (
              <div key={p.id} role="button" tabIndex={0} onClick={() => setOpenId(p.id)} onKeyDown={e => { if (e.key === 'Enter') setOpenId(p.id); }}
                className="flex cursor-pointer flex-col rounded-[26px] bg-white p-5 transition hover:bg-[#FAF9FD]">
                <div className="flex items-center gap-2">
                  <Pill tone={award ? 'leaf' : 'brand'}>{award ? 'Award' : 'Need'}</Pill>
                  <span className="num text-[12.5px] font-semibold text-body">{award ? p.tender?.refNo : p.reqNo}</span>
                  <span className="ml-auto"><Pill tone="amber">{waitingLabel(daysBetween(lastEventAt(p), s.today))}</Pill></span>
                </div>
                <div className="mt-2.5 truncate font-display text-[18px] font-semibold tracking-tight">{p.title}</div>
                <div className="mt-0.5 line-clamp-2 min-h-[40px] text-[13.5px] leading-5 text-body">{award ? p.tender?.scope : p.justification}</div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Pill tone="brand">{row.code} · {row.name}</Pill>
                  {award ? <Pill>{p.tender?.bids.length ?? 0} bids · {p.tender?.bids.filter(b => b.qualified).length ?? 0} qualified</Pill> : <Pill>{p.items.length} {p.items.length === 1 ? 'item' : 'items'}</Pill>}
                  <Pill tone={amount <= row.available ? 'leaf' : 'rose'}>{amount <= row.available ? 'Budget available' : 'Budget short'}</Pill>
                </div>
                <div className="mt-auto flex items-end gap-3 pt-4">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-mute">{award ? `Recommended · ${vendorName(s, p.tender?.recommendedVendorId)}` : 'Estimate'}</div>
                    <div className="num font-display text-[22px] font-semibold leading-tight tracking-tight">{inr(amount)}</div>
                  </div>
                  <Button size="sm" className="ml-auto" icon={award ? <Gavel /> : <ShoppingCart />} onClick={e => { e.stopPropagation(); setOpenId(p.id); }}>Verify</Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Card className="mt-4">
        <CardTitle title="All other purchases" note="Read-only. Select a row to see its need, bids, order and history." />
        <DataTable<Purchase>
          rows={m.others}
          columns={columns}
          rowKey={p => p.id}
          search={p => `${p.reqNo} ${p.title} ${headLabel(s, p.headId)} ${p.tender?.refNo ?? ''} ${p.award?.poNo ?? ''} ${p.status}`}
          placeholder="Search requisition, tender or order"
          onRowClick={p => setOpenId(p.id)}
          empty={<Empty title="No other purchases" body="Purchases you have already handled, and those further along, are listed here." />}
        />
      </Card>

      <Modal open={!!open} onClose={() => setOpenId(null)} wide
        title={open ? (openPending ? `Verify ${purchaseStage(open) === 'award' ? `award · ${open.tender?.refNo}` : `need · ${open.reqNo}`}` : open.reqNo) : ''}
        note={open ? open.title : undefined}
        footer={open && !openPending ? <Button variant="soft" onClick={() => setOpenId(null)}>Close</Button> : undefined}>
        {open && <PurchaseBody key={open.id} purchase={open} onDone={() => setOpenId(null)} />}
      </Modal>
    </div>
  );
}
