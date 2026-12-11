// Pieces every desk uses to show one purchase: where it stands on the need → tender → award → order → payment path,
// the items needed, the comparative statement of bids, and the purchase order with what is paid against it.
import type { ReactNode } from 'react';
import { Check, CornerUpLeft, TriangleAlert, X } from 'lucide-react';
import type { Data, Purchase } from '../lib/types';
import { ROLE_LABEL } from '../lib/types';
import { isOnOrder, lowestBid, orderLeft, purchaseBills, purchasePaid, purchaseTotal, qualifiedBids, vendorName } from '../lib/selectors';
import { fmtDate, inr } from '../lib/format';
import { Pill, StatusPill, cx } from '../ui';

export const PURCHASE_STEPS = ['Requisition', 'Need approval', 'Tender and bids', 'Award approval', 'Order and goods', 'Payment'] as const;
const TH = 'whitespace-nowrap bg-ground px-3.5 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl';

export const lastSetback = (p: Purchase) => [...p.history].reverse().find(h => /Returned|returned|Rejected/.test(h.action));
/** Fully paid: an order whose payments, all paid, add up to the order. */
export const isPaidUp = (d: Data, p: Purchase) => !!p.award && purchasePaid(d, p) >= p.award.amount;

/** Where the purchase stands on the six steps, and whether it was sent back or turned down there. */
export function purchaseStep(d: Data, p: Purchase): { index: number; flag?: 'returned' | 'rejected' | 'done' } {
  switch (p.status) {
    case 'Draft': return { index: 0 };
    case 'Returned': return { index: 0, flag: 'returned' };
    case 'Need Verification': case 'Need Approval': return { index: 1 };
    case 'Ready to Tender': case 'Tender Open': return { index: 2 };
    case 'Evaluation Returned': return { index: 2, flag: 'returned' };
    case 'Award Verification': case 'Award Approval': return { index: 3 };
    case 'Ordered': return { index: 4 };
    case 'Received': return isPaidUp(d, p) ? { index: 5, flag: 'done' } : { index: 5 };
    case 'Rejected': return { index: p.tender ? 3 : 1, flag: 'rejected' };
  }
}

/** What happens next, in a sentence, for the desk looking at it. */
export function nextStep(d: Data, p: Purchase): string {
  switch (p.status) {
    case 'Draft': return 'List the items with estimated rates and send the need for verification.';
    case 'Returned': return 'Correct the requisition and send it again.';
    case 'Need Verification': return 'The Superintendent checks the need against the budget head.';
    case 'Need Approval': return 'Verified. Waiting for the Principal to approve the need.';
    case 'Ready to Tender': return 'Need approved. Publish the tender.';
    case 'Tender Open': return 'Tender open. Record the bids, then send the evaluation for review.';
    case 'Evaluation Returned': return 'Correct the bid evaluation and send it for review again.';
    case 'Award Verification': return 'The Superintendent checks the comparative statement.';
    case 'Award Approval': return 'Verified. Waiting for the Principal to award the tender.';
    case 'Ordered': return 'Order placed and its amount held on the head. Record the goods when they arrive.';
    case 'Received': return isPaidUp(d, p) ? 'Goods received and the order fully paid.' : `Goods received. ${inr(orderLeft(d, p))} of the order is still to be paid.`;
    case 'Rejected': return 'Closed. No further action.';
  }
}

export function PurchaseTrack({ d, p }: { d: Data; p: Purchase }) {
  const { index, flag } = purchaseStep(d, p);
  const caption = flag === 'returned' ? 'Returned' : flag === 'rejected' ? 'Rejected here' : flag === 'done' ? 'Completed' : 'Now';
  return (
    <div className="scroll-thin overflow-x-auto rounded-tile bg-ground px-3 py-5">
      <ol className="grid min-w-[660px] grid-cols-6">
        {PURCHASE_STEPS.map((label, i) => {
          const done = i < index || (i === index && flag === 'done');
          const current = i === index && flag !== 'done';
          const bad = current && (flag === 'returned' || flag === 'rejected');
          return (
            <li key={label} className="relative flex flex-col items-center px-1 text-center" aria-current={current ? 'step' : undefined}>
              {i > 0 && <span className={cx('absolute right-1/2 top-[17px] h-1 w-full -translate-y-1/2 rounded-full', i <= index ? (bad ? 'bg-rose' : 'bg-leaf') : 'bg-white')} />}
              <span className={cx('relative z-[1] grid h-[34px] w-[34px] place-items-center rounded-full font-display text-[13.5px] font-semibold ring-4 ring-ground',
                done ? 'bg-leaf text-white' : bad ? 'bg-rose text-white' : current ? 'bg-brand text-white' : 'bg-white text-mute')}>
                {done ? <Check className="h-4 w-4" /> : bad ? (flag === 'rejected' ? <X className="h-4 w-4" /> : <CornerUpLeft className="h-4 w-4" />) : i + 1}
              </span>
              <span className={cx('mt-2 text-[13px] leading-tight', current || (done && i === index) ? 'font-semibold text-ink' : done ? 'font-medium text-ink' : 'text-mute')}>{label}</span>
              {i === index && <span className={cx('mt-1 rounded-full px-2 py-[2px] text-[11px] font-bold', bad ? 'bg-rose-tint text-rose-deep' : flag === 'done' ? 'bg-leaf-tint text-leaf' : 'bg-brand-tint text-brand')}>{caption}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The last return or rejection, shown while it still applies. */
export function SetbackNote({ p }: { p: Purchase }) {
  const e = lastSetback(p);
  if (!e || (p.status !== 'Returned' && p.status !== 'Evaluation Returned' && p.status !== 'Rejected')) return null;
  const what = p.status === 'Rejected' ? 'Rejected' : p.status === 'Evaluation Returned' ? 'Bid evaluation returned' : 'Returned for correction';
  return (
    <div className="flex items-start gap-3 rounded-tile bg-rose-tint p-4">
      <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-rose text-white">{p.status === 'Rejected' ? <X className="h-[17px] w-[17px]" /> : <CornerUpLeft className="h-[17px] w-[17px]" />}</span>
      <div className="min-w-0">
        <div className="text-[12.5px] font-bold uppercase tracking-wider text-rose-deep">{what} by the {ROLE_LABEL[e.by]} · {fmtDate(e.at)}</div>
        <div className="mt-1 text-[15px] font-medium leading-snug text-ink">{e.remarks ?? 'No remarks were given.'}</div>
      </div>
    </div>
  );
}

export function ItemsTable({ p }: { p: Purchase }) {
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full min-w-[480px] border-separate border-spacing-0 text-[14px]">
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
            <td className="num rounded-r-xl bg-ground px-3.5 py-3 text-right font-display text-[16px] font-semibold">{inr(purchaseTotal(p))}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

const variance = (amount: number, estimate: number) => {
  const diff = amount - estimate;
  if (diff === 0 || estimate <= 0) return 'At estimate';
  return `${diff > 0 ? '+ ' : '− '}${inr(Math.abs(diff))} (${(Math.abs(diff) / estimate * 100).toFixed(1)}%)`;
};

/** Bids ranked among the technically qualified ones, lowest first, against the requisition's estimate. */
export function ComparativeStatement({ d, p }: { d: Data; p: Purchase }) {
  const bids = p.tender?.bids ?? [];
  const qualified = qualifiedBids(p);
  const ordered = [...qualified, ...bids.filter(b => !b.qualified).sort((a, b) => a.amount - b.amount)];
  const estimate = purchaseTotal(p);
  const marked = p.award?.vendorId ?? p.tender?.recommendedVendorId;
  const l1 = lowestBid(p);
  const rec = bids.find(b => b.vendorId === marked);
  if (!bids.length) return <div className="rounded-tile bg-ground px-4 py-6 text-center text-[13.5px] text-body">No bids recorded yet.</div>;
  return (
    <div className="space-y-2">
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[680px] border-separate border-spacing-y-1 text-[14px]">
          <thead>
            <tr>
              <th className={cx(TH, 'text-left')}>Bidder</th>
              <th className={cx(TH, 'text-right')}>Technical score</th>
              <th className={cx(TH, 'text-left')}>Qualified</th>
              <th className={cx(TH, 'text-right')}>Bid amount</th>
              <th className={cx(TH, 'text-left')}>Rank</th>
              <th className={cx(TH, 'text-right')}>Against estimate</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map(b => {
              const rank = b.qualified ? qualified.findIndex(x => x.vendorId === b.vendorId) + 1 : 0;
              const cell = cx('px-3.5 py-2.5 first:rounded-l-xl last:rounded-r-xl', b.vendorId === marked ? 'bg-brand-tint' : rank === 1 && 'bg-leaf-tint', !b.qualified && 'text-mute');
              return (
                <tr key={b.vendorId}>
                  <td className={cell}>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{vendorName(d, b.vendorId)}</span>
                      {b.vendorId === marked && <span className="rounded-full bg-brand px-2.5 py-[3px] text-[11.5px] font-bold text-white">{p.award ? 'Awarded' : 'Recommended'}</span>}
                    </span>
                  </td>
                  <td className={cx(cell, 'num text-right')}>{b.technicalScore > 0 ? `${b.technicalScore} / 100` : 'Not scored'}</td>
                  <td className={cell}><Pill tone={b.qualified ? 'leaf' : 'rose'}>{b.qualified ? 'Yes' : 'No'}</Pill></td>
                  <td className={cx(cell, 'num text-right font-semibold')}>{inr(b.amount)}</td>
                  <td className={cell}>{rank > 0 ? <Pill tone={rank === 1 ? 'leaf' : 'neutral'}>L{rank}{rank === 1 ? ' · lowest' : ''}</Pill> : <span className="text-[12.5px]">Not ranked</span>}</td>
                  <td className={cx(cell, 'num text-right', b.qualified && (b.amount > estimate ? 'text-rose-deep' : 'text-leaf'))}>{variance(b.amount, estimate)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rec && l1 && rec.vendorId !== l1.vendorId && (
        <Warn tone="amber">The {p.award ? 'awarded' : 'recommended'} bidder is not L1. The bid is {inr(rec.amount - l1.amount)} above {vendorName(d, l1.vendorId)}.</Warn>
      )}
    </div>
  );
}

/** The purchase order: who it went to, what it holds on the head, and the payments raised against it. */
export function OrderPanel({ d, p, action }: { d: Data; p: Purchase; action?: ReactNode }) {
  if (!p.award) return null;
  const bills = purchaseBills(d, p);
  const paid = purchasePaid(d, p);
  const left = orderLeft(d, p);
  const inFlow = p.award.amount - paid - left;
  return (
    <div className="rounded-tile bg-leaf-tint p-5">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Fact label="Purchase order" value={p.award.poNo} sub={`Issued ${fmtDate(p.award.date)}`} />
        <Fact label="Awarded to" value={vendorName(d, p.award.vendorId)} sub={p.grnDate ? `Goods received ${fmtDate(p.grnDate)}` : 'Goods not yet received'} text />
        <Fact label="Order value" value={inr(p.award.amount)} sub={isOnOrder(p) ? 'Held on the budget head until paid' : undefined} />
        <Fact label="Paid" value={inr(paid)} sub={`${inFlow > 0 ? `${inr(inFlow)} in payments not yet paid · ` : ''}${inr(left)} left to raise`} />
      </div>
      {bills.length > 0 && (
        <div className="mt-4 space-y-1.5">
          {bills.map(b => (
            <div key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white/70 px-4 py-2.5 text-[13.5px]">
              <span className="num font-semibold">{b.billNo}</span>
              <span className="min-w-0 flex-1 truncate text-body">{b.description}</span>
              <StatusPill status={b.status} />
              <span className="num font-semibold">{inr(b.amount)}</span>
            </div>
          ))}
        </div>
      )}
      {action && <div className="mt-4 flex flex-wrap justify-end gap-2">{action}</div>}
    </div>
  );
}

function Fact({ label, value, sub, text }: { label: string; value: string; sub?: string; text?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] font-semibold text-body">{label}</div>
      <div className={cx('mt-0.5 truncate font-display font-semibold tracking-tight', text ? 'text-[16px]' : 'num text-[19px]')}>{value}</div>
      {sub && <div className="mt-0.5 text-[12px] text-body">{sub}</div>}
    </div>
  );
}

export function Warn({ tone = 'rose', children }: { tone?: 'rose' | 'amber'; children: ReactNode }) {
  return (
    <div className={cx('flex items-start gap-3 rounded-2xl px-4 py-3 text-[13.5px]', tone === 'rose' ? 'bg-rose-tint text-rose-deep' : 'bg-amber-tint text-amber-deep')}>
      <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" /><span>{children}</span>
    </div>
  );
}
