import { useMemo, useState, type ReactNode } from 'react';
import { BadgeCheck, CornerUpLeft, Hourglass, Send, ShoppingCart, TriangleAlert } from 'lucide-react';
import { useStore, type Decision } from '../../lib/store';
import { headRow, lastEventAt, purchaseQuote, purchaseTotal, vendorName } from '../../lib/selectors';
import { daysBetween, fmtDate, inr } from '../../lib/format';
import { ROLE_LABEL, ROLE_PERSON, type BudgetHead, type Purchase } from '../../lib/types';
import { Button, Card, CardTitle, DataTable, DecisionPanel, Empty, KeyValue, Modal, Pill, SectionTitle, Stat, StatusPill, Timeline, cx, report, type Column } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** A Block Grant budget head as the government prints it: code, then name. */
const headLabel = (d: { heads: BudgetHead[] }, id: string) => { const h = d.heads.find(x => x.id === id); return h ? `${h.code} · ${h.name}` : '—'; };
const waitingLabel = (days: number) => (days <= 0 ? 'Came in today' : days === 1 ? 'Waiting 1 day' : `Waiting ${days} days`);
const TH = 'whitespace-nowrap bg-ground px-3.5 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl';
const DONE: Record<Decision, string> = {
  approve: 'Purchase request verified and sent to the Principal',
  return: 'Purchase request returned to the Assistant',
  reject: 'Purchase request rejected',
};

function BudgetLine({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'rose' | 'leaf' }) {
  return (
    <div className="flex items-baseline gap-3 py-1.5">
      <span className={cx('text-[13.5px]', strong ? 'font-semibold text-ink' : 'text-body')}>{label}</span>
      <span className={cx('num ml-auto', strong ? 'font-display text-[16px] font-semibold' : 'text-[14px] font-medium', tone === 'rose' && 'text-rose-deep', tone === 'leaf' && 'text-leaf')}>{value}</span>
    </div>
  );
}

function PurchaseBody({ purchase: p, onDone }: { purchase: Purchase; onDone: () => void }) {
  const s = useStore();
  const pending = p.status === 'Pending Verification';
  const row = headRow(s, p.headId);
  const quote = purchaseQuote(p);
  const estimate = purchaseTotal(p);
  const after = row.available - quote;
  const quotes = [...p.quotations].sort((a, b) => a.amount - b.amount);
  const lowest = quotes[0];
  const recommended = p.quotations.find(q => q.vendorId === p.selectedVendorId);
  const notLowest = !!recommended && !!lowest && recommended.amount > lowest.amount;
  const raisedBy = p.history[0]?.by ?? 'ACCOUNTANT';
  const decide = (decision: Decision, remarks: string) => { if (report(s.verifyPurchase(p.id, decision, remarks), DONE[decision])) onDone(); };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-4 md:col-span-7">
          <div className="flex items-center gap-4 rounded-tile bg-brand-tint p-4">
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-body">{recommended ? 'Recommended quotation' : 'Estimated value'}</div>
              <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(quote)}</div>
              <div className="truncate text-xs text-body">{recommended ? vendorName(s, recommended.vendorId) : 'No vendor recommended yet'}</div>
            </div>
            <div className="ml-auto"><StatusPill status={p.status} /></div>
          </div>
          <KeyValue items={[
            ['Requisition number', <span className="num">{p.reqNo}</span>],
            ['Requisition date', fmtDate(p.date)],
            ['Block Grant budget head', `${row.code} · ${row.name}`],
            ['Raised by', `${ROLE_PERSON[raisedBy]} · ${ROLE_LABEL[raisedBy]}`],
            ...(p.poNo ? [['Purchase order', <span className="num">{p.poNo}</span>] as [string, ReactNode]] : []),
            ...(p.grnDate ? [['Goods received', fmtDate(p.grnDate)] as [string, ReactNode]] : []),
          ]} />
          <div>
            <div className="text-xs font-semibold text-mute">Justification</div>
            <div className="mt-1 rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-ink">{p.justification || 'No justification given.'}</div>
          </div>
        </div>
        <div className="col-span-12 space-y-3 md:col-span-5">
          <div className={cx('rounded-tile p-4', pending && after < 0 ? 'bg-rose-tint' : 'bg-sky-tint')}>
            <div className="mb-1 font-display text-[16px] font-semibold">Budget for {row.code} · {row.name}</div>
            <BudgetLine label="Allocated" value={inr(row.allocated)} />
            <BudgetLine label="Paid" value={inr(row.paid)} />
            <BudgetLine label="Committed to payments" value={inr(row.committed)} />
            <BudgetLine label="Available" value={inr(row.available)} strong />
            <div className="my-1 h-0.5 rounded-full bg-white/70" />
            <BudgetLine label={recommended ? 'Recommended quotation' : 'Estimated value'} value={inr(quote)} />
            <BudgetLine label="Left after this purchase" value={inr(after)} strong tone={after < 0 ? 'rose' : 'leaf'} />
          </div>
          {pending && after < 0 && (
            <div className="flex items-start gap-3 rounded-2xl bg-rose-tint px-4 py-3 text-[13.5px] text-rose-deep">
              <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
              <span>The head is short by {inr(-after)}. The request cannot be forwarded; return it to the Assistant.</span>
            </div>
          )}
        </div>
      </div>

      <div>
        <div className="mb-2 font-display text-[16px] font-semibold">Items requested</div>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-[14px]">
            <thead>
              <tr>
                <th className={cx(TH, 'text-left')}>Item</th>
                <th className={cx(TH, 'text-right')}>Quantity</th>
                <th className={cx(TH, 'text-right')}>Estimated rate</th>
                <th className={cx(TH, 'text-right')}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {p.items.map((it, i) => (
                <tr key={i}>
                  <td className="px-3.5 py-2.5 font-medium">{it.name}</td>
                  <td className="num px-3.5 py-2.5 text-right">{it.qty.toLocaleString('en-IN')}</td>
                  <td className="num px-3.5 py-2.5 text-right">{inr(it.rate)}</td>
                  <td className="num px-3.5 py-2.5 text-right">{inr(it.qty * it.rate)}</td>
                </tr>
              ))}
              <tr>
                <td className="rounded-l-xl bg-ground px-3.5 py-3 font-semibold" colSpan={3}>Estimated total</td>
                <td className="num rounded-r-xl bg-ground px-3.5 py-3 text-right font-display text-[16px] font-semibold">{inr(estimate)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-baseline gap-3">
          <div className="font-display text-[16px] font-semibold">Quotation comparison</div>
          <span className="text-[12.5px] text-body">{quotes.length ? `${quotes.length} quotations, lowest first` : ''}</span>
        </div>
        {quotes.length === 0 ? (
          <div className="rounded-2xl bg-ground px-4 py-4 text-[14px] text-body">No quotations are recorded on this requisition yet.</div>
        ) : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full border-separate border-spacing-y-1 text-[14px]">
              <thead>
                <tr>
                  <th className={cx(TH, 'text-left')}>Vendor</th>
                  <th className={cx(TH, 'text-right')}>Quoted amount</th>
                  <th className={cx(TH, 'text-right')}>Above lowest</th>
                  <th className={cx(TH, 'text-right')}>Against estimate</th>
                  <th className={cx(TH, 'text-right')}>Delivery</th>
                  <th className={cx(TH, 'text-left')}>Position</th>
                </tr>
              </thead>
              <tbody>
                {quotes.map((q, i) => {
                  const cell = cx('px-3.5 py-2.5 first:rounded-l-xl last:rounded-r-xl', i === 0 && 'bg-leaf-tint');
                  const v = s.vendors.find(x => x.id === q.vendorId);
                  return (
                    <tr key={q.vendorId}>
                      <td className={cell}><div className="font-medium">{v?.name ?? '—'}</div><div className="text-[12.5px] text-body">{v ? `${v.category} · ${v.city}` : ''}</div></td>
                      <td className={cx(cell, 'num text-right font-semibold')}>{inr(q.amount)}</td>
                      <td className={cx(cell, 'num text-right text-body')}>{i === 0 ? '—' : `+ ${inr(q.amount - lowest.amount)}`}</td>
                      <td className={cx(cell, 'num text-right', q.amount > estimate ? 'text-rose-deep' : 'text-leaf')}>{q.amount === estimate ? 'Same' : `${q.amount > estimate ? '+ ' : '− '}${inr(Math.abs(q.amount - estimate))}`}</td>
                      <td className={cx(cell, 'num text-right')}>{q.deliveryDays} days</td>
                      <td className={cell}>
                        <span className="flex flex-wrap gap-1.5">
                          {i === 0 && <Pill tone="leaf">Lowest</Pill>}
                          {q.vendorId === p.selectedVendorId && <Pill tone="brand">Recommended</Pill>}
                          {i !== 0 && q.vendorId !== p.selectedVendorId && <span className="text-[12.5px] text-mute">L{i + 1}</span>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {notLowest && recommended && lowest && (
          <div className="mt-2 flex items-start gap-3 rounded-2xl bg-amber-tint px-4 py-3 text-[13.5px] text-amber-deep">
            <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
            <span>The recommended vendor is {inr(recommended.amount - lowest.amount)} above the lowest quotation. Check the justification before you forward this.</span>
          </div>
        )}
      </div>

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
    const queue = s.purchases.filter(p => p.status === 'Pending Verification').sort((a, b) => lastEventAt(a).localeCompare(lastEventAt(b)));
    const others = s.purchases.filter(p => p.status !== 'Pending Verification').sort((a, b) => b.date.localeCompare(a.date));
    const of = (...st: Purchase['status'][]) => s.purchases.filter(p => st.includes(p.status));
    return { queue, others, withPrincipal: of('Pending Principal Approval'), cleared: of('Approved', 'Ordered', 'Received'), back: of('Returned', 'Rejected') };
  }, [s]);
  const value = (xs: Purchase[]) => inr(sum(xs.map(purchaseQuote)));

  const open = s.purchases.find(p => p.id === openId);
  const openPending = open?.status === 'Pending Verification';

  const columns: Column<Purchase>[] = [
    { key: 'no', header: 'Requisition', render: p => <span className="num font-semibold">{p.reqNo}</span>, sort: p => p.reqNo },
    { key: 'title', header: 'Title', render: p => <span className="font-medium">{p.title}</span>, sort: p => p.title },
    { key: 'head', header: 'Budget head', render: p => <span className="text-body">{headLabel(s, p.headId)}</span>, sort: p => headLabel(s, p.headId) },
    { key: 'vendor', header: 'Recommended vendor', render: p => <span className="text-body">{vendorName(s, p.selectedVendorId)}</span>, sort: p => vendorName(s, p.selectedVendorId) },
    { key: 'date', header: 'Date', render: p => fmtDate(p.date), sort: p => p.date },
    { key: 'value', header: 'Value', align: 'right', render: p => <span className="font-semibold">{inr(purchaseQuote(p))}</span>, sort: p => purchaseQuote(p) },
    { key: 'status', header: 'Status', render: p => <StatusPill status={p.status} />, sort: p => p.status },
  ];

  return (
    <div>
      <PageHeader title="Purchase verification" subtitle="Check each purchase request against its quotations and the budget before it goes to the Principal." />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="amber" solid={m.queue.length > 0} icon={<Hourglass />} label="Awaiting verification" value={m.queue.length} sub={m.queue.length ? value(m.queue) : 'Your queue is clear'} />
        <Stat tone="sky" icon={<Send />} label="With the Principal" value={m.withPrincipal.length} sub={m.withPrincipal.length ? value(m.withPrincipal) : 'Nothing forwarded and waiting'} />
        <Stat tone="leaf" icon={<BadgeCheck />} label="Approved, ordered or received" value={m.cleared.length} sub={m.cleared.length ? value(m.cleared) : 'None yet this year'} />
        <Stat tone="rose" icon={<CornerUpLeft />} label="Returned or rejected" value={m.back.length} sub={m.back.length ? value(m.back) : 'None sent back'} />
      </div>

      <SectionTitle title="Waiting for you" note={m.queue.length ? 'Oldest first' : undefined} />
      {m.queue.length === 0 ? (
        <Card>
          <Empty icon={<ShoppingCart />} title="No purchase requests to verify" body="When the Assistant submits a requisition with its quotations, it appears here." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {m.queue.map(p => {
            const row = headRow(s, p.headId);
            const quote = purchaseQuote(p);
            return (
              <div key={p.id} role="button" tabIndex={0} onClick={() => setOpenId(p.id)} onKeyDown={e => { if (e.key === 'Enter') setOpenId(p.id); }}
                className="flex cursor-pointer flex-col rounded-[26px] bg-white p-5 transition hover:bg-[#FAF9FD]">
                <div className="flex items-center gap-2">
                  <span className="num text-[12.5px] font-semibold text-body">{p.reqNo} · {fmtDate(p.date)}</span>
                  <span className="ml-auto"><Pill tone="amber">{waitingLabel(daysBetween(lastEventAt(p), s.today))}</Pill></span>
                </div>
                <div className="mt-2.5 truncate font-display text-[18px] font-semibold tracking-tight">{p.title}</div>
                <div className="mt-0.5 line-clamp-2 min-h-[40px] text-[13.5px] leading-5 text-body">{p.justification}</div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Pill tone="brand">{row.code} · {row.name}</Pill>
                  <Pill>{p.items.length} {p.items.length === 1 ? 'item' : 'items'}</Pill>
                  <Pill>{p.quotations.length} quotations</Pill>
                  <Pill tone={quote <= row.available ? 'leaf' : 'rose'}>{quote <= row.available ? 'Budget available' : 'Budget short'}</Pill>
                </div>
                <div className="mt-auto flex items-end gap-3 pt-4">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-mute">Recommended · {vendorName(s, p.selectedVendorId)}</div>
                    <div className="num font-display text-[22px] font-semibold leading-tight tracking-tight">{inr(quote)}</div>
                  </div>
                  <Button size="sm" className="ml-auto" icon={<ShoppingCart />} onClick={e => { e.stopPropagation(); setOpenId(p.id); }}>Verify</Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Card className="mt-4">
        <CardTitle title="All other purchases" note="Read-only. Select a row to see its quotations and history." />
        <DataTable<Purchase>
          rows={m.others}
          columns={columns}
          rowKey={p => p.id}
          search={p => `${p.reqNo} ${p.title} ${headLabel(s, p.headId)} ${vendorName(s, p.selectedVendorId)} ${p.status}`}
          placeholder="Search requisition, head or vendor"
          onRowClick={p => setOpenId(p.id)}
          empty={<Empty title="No other purchases" body="Requisitions you have already handled, and those further along, are listed here." />}
        />
      </Card>

      <Modal open={!!open} onClose={() => setOpenId(null)} wide
        title={open ? (openPending ? `Verify ${open.reqNo}` : open.reqNo) : ''}
        note={open ? open.title : undefined}
        footer={open && !openPending ? <Button variant="soft" onClick={() => setOpenId(null)}>Close</Button> : undefined}>
        {open && <PurchaseBody key={open.id} purchase={open} onDone={() => setOpenId(null)} />}
      </Modal>
    </div>
  );
}
