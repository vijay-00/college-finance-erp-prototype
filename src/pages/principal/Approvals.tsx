// The Principal's approval centre: the final decision on payments, budgets, purchases, tenders and hostel payments.
// The tab keys are internal ('bills' is the Payments tab, 'hostel' is Hostel payments) and are used in ?tab= links.
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Award, BedDouble, CheckCheck, ChevronRight, Clock, FileText, Gavel, Inbox, Paperclip, PieChart, ShoppingCart, Stamp, TriangleAlert, UserCheck } from 'lucide-react';
import { useStore, type Decision, type State } from '../../lib/store';
import {
  approvedBudgetTotal, budgetTotal, fundSummary, headName, headRow, lowestBid, principalCounts, principalQueue, purchaseQuote, purchaseTotal,
  sanctionTotal, vendorName, type ApprovalItem, type ApprovalKind,
} from '../../lib/selectors';
import { fmtDate, inr } from '../../lib/format';
import { ROLE_LABEL, ROLE_PERSON, type Bill, type Budget, type HistoryEvent, type HostelExpense, type Purchase, type Role, type Tender } from '../../lib/types';
import { Button, Card, CardTitle, DataTable, DecisionPanel, Empty, KeyValue, Modal, Pill, SectionTitle, Stat, StatusPill, Tabs, Timeline, cx, report, type Column } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

const KINDS: ApprovalKind[] = ['bills', 'budgets', 'purchases', 'tenders', 'hostel'];
const TAB_LABEL: Record<ApprovalKind, string> = { bills: 'Payments', budgets: 'Budgets', purchases: 'Purchases', tenders: 'Tenders', hostel: 'Hostel payments' };
const ONE: Record<ApprovalKind, string> = { bills: 'payment', budgets: 'budget', purchases: 'purchase request', tenders: 'tender', hostel: 'hostel payment' };
const MANY: Record<ApprovalKind, string> = { bills: 'payments', budgets: 'budgets', purchases: 'purchase requests', tenders: 'tenders', hostel: 'hostel payments' };
const PENDING_STATUS: Record<ApprovalKind, string> = { bills: 'Pending Principal Approval', budgets: 'Submitted', purchases: 'Pending Principal Approval', tenders: 'Pending Principal Approval', hostel: 'Pending Principal Approval' };
const KIND_ICON: Record<ApprovalKind, ReactNode> = { bills: <FileText />, budgets: <PieChart />, purchases: <ShoppingCart />, tenders: <Gavel />, hostel: <BedDouble /> };
const DONE: Record<ApprovalKind, Record<Decision, string>> = {
  bills: { approve: 'Payment approved. The Accountant can now pay it', return: 'Payment returned for correction', reject: 'Payment rejected' },
  budgets: { approve: 'Budget approved and open for payments', return: 'Budget returned to the Superintendent', reject: 'Budget rejected' },
  purchases: { approve: 'Purchase approved for ordering', return: 'Purchase request returned for correction', reject: 'Purchase request rejected' },
  tenders: { approve: 'Tender approved and awarded', return: 'Tender returned for correction', reject: 'Tender rejected' },
  hostel: { approve: 'Hostel payment approved and posted to the hostel ledger', return: 'Hostel payment returned to the Warden', reject: 'Hostel payment rejected' },
};
const TH = 'whitespace-nowrap bg-ground px-3.5 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl';
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const isKind = (x: string | null): x is ApprovalKind => !!x && (KINDS as string[]).includes(x);
const waitText = (d: number) => (d <= 0 ? 'Arrived today' : d === 1 ? 'Waiting 1 day' : `Waiting ${d} days`);
const person = (r: Role) => `${ROLE_PERSON[r]} · ${ROLE_LABEL[r]}`;

/** One row of work in a shape all five kinds share. */
interface Rec { kind: ApprovalKind; id: string; ref: string; title: string; sub: string; amount: number; status: string; history: HistoryEvent[] }
interface Sel { kind: ApprovalKind; id: string }
interface Decided { rec: Rec; last: HistoryEvent }

function records(s: State): Record<ApprovalKind, Rec[]> {
  return {
    bills: s.bills.map(b => ({ kind: 'bills', id: b.id, ref: b.billNo, title: b.description, sub: `${b.vendor} · ${headName(s, b.headId)}`, amount: b.amount, status: b.status, history: b.history })),
    budgets: s.budgets.map(b => ({ kind: 'budgets', id: b.id, ref: b.refNo, title: b.title, sub: `${b.kind} · Q${b.quarter} · ${b.lines.length} financial heads`, amount: budgetTotal(b), status: b.status, history: b.history })),
    purchases: s.purchases.map(p => ({ kind: 'purchases', id: p.id, ref: p.reqNo, title: p.title, sub: `${headName(s, p.headId)} · ${p.quotations.length} quotations`, amount: purchaseQuote(p), status: p.status, history: p.history })),
    tenders: s.tenders.map(t => ({ kind: 'tenders', id: t.id, ref: t.refNo, title: t.title, sub: `${headName(s, t.headId)} · ${t.bids.length} bids`, amount: lowestBid(t)?.amount ?? t.estimate, status: t.status, history: t.history })),
    hostel: s.expenses.map(e => ({ kind: 'hostel', id: e.id, ref: e.expNo, title: e.description, sub: `${e.category} · ${e.vendor}`, amount: e.amount, status: e.status, history: e.history })),
  };
}

// ───────── small display pieces shared by the five detail views ─────────
function Line({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'rose' | 'leaf' }) {
  return (
    <div className="flex items-baseline gap-3 py-1.5">
      <span className={cx('text-[13.5px]', strong ? 'font-semibold text-ink' : 'text-body')}>{label}</span>
      <span className={cx('num ml-auto', strong ? 'font-display text-[16px] font-semibold' : 'text-[14px] font-medium', tone === 'rose' && 'text-rose-deep', tone === 'leaf' && 'text-leaf')}>{value}</span>
    </div>
  );
}
const Rule = () => <div className="my-1 h-0.5 rounded-full bg-white/70" />;
function Hero({ label, amount, note, status, tone = 'brand' }: { label: string; amount: number; note?: string; status: string; tone?: 'brand' | 'leaf' }) {
  return (
    <div className={cx('flex items-center gap-4 rounded-tile p-4', tone === 'leaf' ? 'bg-leaf-tint' : 'bg-brand-tint')}>
      <div className="min-w-0">
        <div className="text-[13px] font-semibold text-body">{label}</div>
        <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(amount)}</div>
        {note && <div className="truncate text-xs text-body">{note}</div>}
      </div>
      <div className="ml-auto flex-none"><StatusPill status={status} /></div>
    </div>
  );
}
function TextBlock({ label, children, plain }: { label: string; children: ReactNode; plain?: boolean }) {
  return (
    <div>
      <div className="text-xs font-semibold text-mute">{label}</div>
      <div className={cx('mt-1 text-[14.5px] text-ink', !plain && 'rounded-2xl bg-ground px-4 py-3')}>{children}</div>
    </div>
  );
}
function Attachment({ label, name, missing }: { label: string; name?: string; missing: string }) {
  return (
    <div>
      <div className="text-xs font-semibold text-mute">{label}</div>
      <div className={cx('mt-1 flex items-center gap-3 rounded-2xl px-4 py-3 text-[14px]', name ? 'bg-ground' : 'bg-rose-tint text-rose-deep')}>
        <Paperclip className="h-4 w-4 flex-none" />
        <span className="truncate font-medium">{name ?? missing}</span>
      </div>
    </div>
  );
}
function Warn({ tone = 'rose', children }: { tone?: 'rose' | 'amber'; children: ReactNode }) {
  return (
    <div className={cx('flex items-start gap-3 rounded-2xl px-4 py-3 text-[13.5px]', tone === 'rose' ? 'bg-rose-tint text-rose-deep' : 'bg-amber-tint text-amber-deep')}>
      <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" /><span>{children}</span>
    </div>
  );
}
function HistoryBlock({ events }: { events: HistoryEvent[] }) {
  return (
    <div className="rounded-tile bg-ground p-4">
      <div className="mb-3 font-display text-[16px] font-semibold">History</div>
      <Timeline events={events} />
    </div>
  );
}
function HeadPosition({ s, headId, label, amount, excludeBillId, live }: { s: State; headId: string; label: string; amount: number; excludeBillId?: string; live: boolean }) {
  const row = headRow(s, headId, excludeBillId);
  const after = row.available - amount;
  return (
    <>
      <div className={cx('rounded-tile p-4', live && after < 0 ? 'bg-rose-tint' : 'bg-sky-tint')}>
        <div className="mb-1 font-display text-[16px] font-semibold">Budget for {row.name}</div>
        <Line label="Allocated" value={inr(row.allocated)} />
        <Line label="Paid" value={inr(row.paid)} />
        <Line label={excludeBillId ? 'Committed by other payments' : 'Committed by payments'} value={inr(row.committed)} />
        <Line label="Available" value={inr(row.available)} strong />
        {live && <>
          <Rule />
          <Line label={label} value={inr(amount)} />
          <Line label="Left after approval" value={inr(after)} strong tone={after < 0 ? 'rose' : 'leaf'} />
        </>}
      </div>
      {live && after < 0 && <Warn>The head would be short by {inr(-after)} if this is approved.</Warn>}
    </>
  );
}

// ───────── detail views ─────────
function BillView({ s, b, pending }: { s: State; b: Bill; pending: boolean }) {
  const verified = [...b.history].reverse().find(h => h.by === 'SUPERINTENDENT');
  const inPipeline = pending || b.status === 'Approved' || b.status === 'Pending Verification';
  const facts: [string, ReactNode][] = [
    ['Payment number', <span className="num">{b.billNo}</span>],
    ['Payment date', fmtDate(b.date)],
    ['Budget head', headName(s, b.headId)],
    ['Subhead', b.subhead || '—'],
    ['Vendor', b.vendor],
    ['Invoice number', b.invoiceNo || '—'],
    ['Entered by', person(b.history[0]?.by ?? 'ACCOUNTANT')],
    ['Financial year', b.fy],
  ];
  if (b.payment) facts.push(['Paid on', `${fmtDate(b.payment.date)} · ${b.payment.mode}`], ['Voucher', <span className="num">{b.payment.voucherNo}</span>]);
  return (
    <div className="grid grid-cols-12 gap-5">
      <div className="col-span-12 space-y-4 md:col-span-7">
        <Hero label="Payment amount" amount={b.amount} note={b.tax ? `Includes tax of ${inr(b.tax)}` : 'No tax recorded'} status={b.status} />
        <KeyValue items={facts} />
        <TextBlock label="Description">{b.description}</TextBlock>
        <Attachment label="Supporting document" name={b.document} missing="No document attached" />
        <TextBlock label="Accountant's remarks" plain>{b.remarks || 'No remarks.'}</TextBlock>
        {verified && (
          <div className="rounded-tile bg-sky-tint p-4">
            <div className="flex items-center gap-2 text-[13px] font-bold text-sky"><UserCheck className="h-4 w-4" />Superintendent · {verified.action} · {fmtDate(verified.at)}</div>
            <div className="mt-1.5 text-[14.5px] text-ink">{verified.remarks || 'No verification remarks were added.'}</div>
          </div>
        )}
      </div>
      <div className="col-span-12 space-y-3 md:col-span-5">
        <HeadPosition s={s} headId={b.headId} label="This payment" amount={b.amount} excludeBillId={inPipeline ? b.id : undefined} live={inPipeline} />
        <HistoryBlock events={b.history} />
      </div>
    </div>
  );
}

function BudgetView({ s, b }: { s: State; b: Budget }) {
  const total = budgetTotal(b);
  const counted = b.status === 'Approved';
  const opening = fundSummary(s, 'COLLEGE').opening;
  const sanctioned = sanctionTotal(s);
  const approvedOther = approvedBudgetTotal(s) - (counted ? total : 0);
  const remaining = opening + sanctioned - approvedOther - total;
  const lines = b.lines.map(l => { const already = headRow(s, l.headId).allocated - (counted ? l.amount : 0); return { ...l, name: headName(s, l.headId), already, result: already + l.amount }; });
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-4 md:col-span-7">
          <Hero label="Budget total" amount={total} note={`${b.lines.length} financial heads`} status={b.status} />
          <KeyValue items={[
            ['Reference', <span className="num">{b.refNo}</span>],
            ['Kind', b.kind],
            ['Quarter', `Q${b.quarter} · FY ${b.fy}`],
            ['Government sanction', b.sanctionRef || '—'],
            ['Prepared by', person(b.history[0]?.by ?? 'SUPERINTENDENT')],
            ['Submitted on', fmtDate(([...b.history].reverse().find(h => h.by === 'SUPERINTENDENT') ?? b.history[0])?.at ?? s.today)],
          ]} />
          <TextBlock label="Superintendent's remarks" plain>{b.remarks || 'No remarks.'}</TextBlock>
        </div>
        <div className="col-span-12 space-y-3 md:col-span-5">
          <div className={cx('rounded-tile p-4', remaining < 0 ? 'bg-amber-tint' : 'bg-sky-tint')}>
            <div className="mb-1 font-display text-[16px] font-semibold">College funds and budgets</div>
            <Line label="Opening balance" value={inr(opening)} />
            <Line label="Government sanctioned" value={inr(sanctioned)} />
            <Line label="Funds received" value={inr(opening + sanctioned)} strong />
            <Rule />
            <Line label={counted ? 'Other approved budgets' : 'Approved budgets so far'} value={inr(approvedOther)} />
            <Line label="This budget" value={inr(total)} />
            <Line label={counted ? 'Funds not budgeted' : 'Left after approval'} value={inr(remaining)} strong tone={remaining < 0 ? 'rose' : 'leaf'} />
          </div>
          {remaining < 0 && <Warn tone="amber">Approved budgets would be {inr(-remaining)} ahead of the funds received so far. Payments are still made only from the actual college balance.</Warn>}
        </div>
      </div>
      <div>
        <div className="mb-2 font-display text-[16px] font-semibold">Allocation by financial head</div>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-[14px]">
            <thead>
              <tr>
                <th className={cx(TH, 'text-left')}>Financial head</th>
                <th className={cx(TH, 'text-right')}>This budget</th>
                <th className={cx(TH, 'text-right')}>Already approved</th>
                <th className={cx(TH, 'text-right')}>Resulting allocation</th>
              </tr>
            </thead>
            <tbody>
              {lines.map(l => (
                <tr key={l.headId}>
                  <td className="px-3.5 py-2.5 font-medium">{l.name}</td>
                  <td className="num px-3.5 py-2.5 text-right font-semibold text-brand">{inr(l.amount)}</td>
                  <td className="num px-3.5 py-2.5 text-right text-body">{inr(l.already)}</td>
                  <td className="num px-3.5 py-2.5 text-right font-semibold">{inr(l.result)}</td>
                </tr>
              ))}
              <tr>
                <td className="rounded-l-xl bg-ground px-3.5 py-3 font-semibold">Total</td>
                <td className="num bg-ground px-3.5 py-3 text-right font-display text-[16px] font-semibold">{inr(total)}</td>
                <td className="num bg-ground px-3.5 py-3 text-right font-semibold">{inr(sum(lines.map(l => l.already)))}</td>
                <td className="num rounded-r-xl bg-ground px-3.5 py-3 text-right font-semibold">{inr(sum(lines.map(l => l.result)))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <HistoryBlock events={b.history} />
    </div>
  );
}

function PurchaseView({ s, p, pending }: { s: State; p: Purchase; pending: boolean }) {
  const quote = purchaseQuote(p);
  const estimate = purchaseTotal(p);
  const quotes = [...p.quotations].sort((a, b) => a.amount - b.amount);
  const lowest = quotes[0];
  const recommended = p.quotations.find(q => q.vendorId === p.selectedVendorId);
  const facts: [string, ReactNode][] = [
    ['Requisition number', <span className="num">{p.reqNo}</span>],
    ['Requisition date', fmtDate(p.date)],
    ['Budget head', headName(s, p.headId)],
    ['Raised by', person(p.history[0]?.by ?? 'ACCOUNTANT')],
  ];
  if (p.poNo) facts.push(['Purchase order', <span className="num">{p.poNo}</span>]);
  if (p.grnDate) facts.push(['Goods received', fmtDate(p.grnDate)]);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-4 md:col-span-7">
          <Hero label={recommended ? 'Recommended quotation' : 'Estimated value'} amount={quote} note={recommended ? vendorName(s, recommended.vendorId) : undefined} status={p.status} />
          <KeyValue items={facts} />
          <TextBlock label="Justification">{p.justification || 'No justification given.'}</TextBlock>
        </div>
        <div className="col-span-12 space-y-3 md:col-span-5">
          <HeadPosition s={s} headId={p.headId} label={recommended ? 'Recommended quotation' : 'Estimated value'} amount={quote} live={pending} />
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
        {quotes.length === 0 ? <div className="rounded-2xl bg-ground px-4 py-4 text-[14px] text-body">No quotations are recorded on this requisition.</div> : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full border-separate border-spacing-y-1 text-[14px]">
              <thead>
                <tr>
                  <th className={cx(TH, 'text-left')}>Vendor</th>
                  <th className={cx(TH, 'text-right')}>Quoted amount</th>
                  <th className={cx(TH, 'text-right')}>Above lowest</th>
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
        {recommended && lowest && recommended.amount > lowest.amount && (
          <div className="mt-2"><Warn tone="amber">The recommended vendor is {inr(recommended.amount - lowest.amount)} above the lowest quotation.</Warn></div>
        )}
      </div>
      <HistoryBlock events={p.history} />
    </div>
  );
}

function TenderView({ s, t }: { s: State; t: Tender }) {
  const qualified = t.bids.filter(b => b.qualified).sort((a, b) => a.amount - b.amount);
  const ordered = [...qualified, ...t.bids.filter(b => !b.qualified).sort((a, b) => a.amount - b.amount)];
  const l1 = lowestBid(t);
  const recommended = t.bids.find(b => b.vendorId === (t.awardedVendorId ?? t.recommendedVendorId));
  const recRank = recommended ? qualified.findIndex(b => b.vendorId === recommended.vendorId) + 1 : 0;
  const row = headRow(s, t.headId);
  const vary = (amount: number) => {
    const d = amount - t.estimate;
    if (d === 0 || t.estimate <= 0) return 'At estimate';
    return `${d > 0 ? '+ ' : '− '}${inr(Math.abs(d))} (${(Math.abs(d) / t.estimate * 100).toFixed(1)}% ${d > 0 ? 'above' : 'below'})`;
  };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-4 md:col-span-7">
          <Hero label="Estimated amount" amount={t.estimate} note={row.name} status={t.status} />
          <KeyValue items={[
            ['Tender reference', <span className="num">{t.refNo}</span>],
            ['Budget head', row.name],
            ['Published', t.published ? fmtDate(t.published) : 'Not published'],
            ['Bid deadline', fmtDate(t.deadline)],
            ['Bids received', `${t.bids.length} · ${qualified.length} technically qualified`],
            ['Work order', t.poNo ? <span className="num">{t.poNo}</span> : 'Issued on approval'],
          ]} />
          <TextBlock label="Scope of work">{t.description || 'No description given.'}</TextBlock>
          <TextBlock label="Eligibility" plain><span className="text-[14px] text-body">{t.eligibility || 'No eligibility conditions recorded.'}</span></TextBlock>
        </div>
        <div className="col-span-12 space-y-3 md:col-span-5">
          <div className="rounded-tile bg-sky-tint p-4">
            <div className="mb-1 font-display text-[16px] font-semibold">Estimate and lowest bid</div>
            <Line label="Estimate" value={inr(t.estimate)} />
            <Line label="Lowest qualified bid (L1)" value={l1 ? inr(l1.amount) : 'No qualified bid'} />
            {l1 && <Line label={l1.amount <= t.estimate ? 'Saving against estimate' : 'Excess over estimate'} value={inr(Math.abs(t.estimate - l1.amount))} strong tone={l1.amount <= t.estimate ? 'leaf' : 'rose'} />}
            <Rule />
            <Line label={`Available under ${row.name}`} value={inr(row.available)} />
          </div>
          <div className="rounded-tile bg-brand-tint p-4">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-body"><Award className="h-4 w-4 text-brand" />{t.awardedVendorId ? 'Awarded to' : 'Recommended bidder'}</div>
            {recommended ? (
              <>
                <div className="mt-1.5 font-display text-[18px] font-semibold leading-tight">{vendorName(s, recommended.vendorId)}</div>
                <div className="num mt-0.5 text-[14px] font-semibold">{inr(recommended.amount)}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {recRank > 0 && <Pill tone={recRank === 1 ? 'leaf' : 'amber'}>L{recRank}{recRank === 1 ? ' · lowest qualified' : ''}</Pill>}
                  {recommended.technicalScore > 0 && <Pill tone="sky">Technical score {recommended.technicalScore}</Pill>}
                </div>
              </>
            ) : <div className="mt-1.5 text-[14px] text-body">No bidder has been recommended. On approval the lowest qualified bidder is awarded.</div>}
          </div>
          {recommended && recRank > 1 && l1 && <Warn tone="amber">The recommended bidder is not L1. The bid is {inr(recommended.amount - l1.amount)} above {vendorName(s, l1.vendorId)}.</Warn>}
        </div>
      </div>
      <div>
        <div className="mb-2 flex items-baseline gap-3">
          <div className="font-display text-[16px] font-semibold">Comparative statement</div>
          <span className="text-[12.5px] text-body">Qualified bids ranked by amount</span>
        </div>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full border-separate border-spacing-y-1 text-[14px]">
            <thead>
              <tr>
                <th className={cx(TH, 'text-left')}>Bidder</th>
                <th className={cx(TH, 'text-right')}>Technical score</th>
                <th className={cx(TH, 'text-left')}>Qualified</th>
                <th className={cx(TH, 'text-right')}>Bid amount</th>
                <th className={cx(TH, 'text-left')}>Rank</th>
                <th className={cx(TH, 'text-right')}>Variance from estimate</th>
              </tr>
            </thead>
            <tbody>
              {ordered.map(b => {
                const rank = b.qualified ? qualified.findIndex(x => x.vendorId === b.vendorId) + 1 : 0;
                const cell = cx('px-3.5 py-2.5 first:rounded-l-xl last:rounded-r-xl', rank === 1 && 'bg-leaf-tint', !b.qualified && 'text-mute');
                return (
                  <tr key={b.vendorId}>
                    <td className={cell}>
                      <span className="font-medium">{vendorName(s, b.vendorId)}</span>
                      {recommended?.vendorId === b.vendorId && <span className="ml-2"><Pill tone="brand">{t.awardedVendorId ? 'Awarded' : 'Recommended'}</Pill></span>}
                    </td>
                    <td className={cx(cell, 'num text-right')}>{b.technicalScore > 0 ? `${b.technicalScore} / 100` : 'Not scored'}</td>
                    <td className={cell}><Pill tone={b.qualified ? 'leaf' : 'rose'}>{b.qualified ? 'Qualified' : 'Not qualified'}</Pill></td>
                    <td className={cx(cell, 'num text-right font-semibold')}>{inr(b.amount)}</td>
                    <td className={cell}>{rank > 0 ? <span className={cx('num font-display font-semibold', rank === 1 ? 'text-leaf' : 'text-ink')}>L{rank}</span> : '—'}</td>
                    <td className={cx(cell, 'num text-right', b.qualified && (b.amount > t.estimate ? 'text-rose-deep' : 'text-leaf'))}>{vary(b.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <HistoryBlock events={t.history} />
    </div>
  );
}

function ExpenseView({ s, e, pending }: { s: State; e: HostelExpense; pending: boolean }) {
  const f = fundSummary(s, 'HOSTEL');
  const after = f.balance - e.amount;
  return (
    <div className="grid grid-cols-12 gap-5">
      <div className="col-span-12 space-y-4 md:col-span-7">
        <Hero tone="leaf" label="Payment amount" amount={e.amount} note="Paid from the hostel account" status={e.status} />
        <KeyValue items={[
          ['Payment number', <span className="num">{e.expNo}</span>],
          ['Date', fmtDate(e.date)],
          ['Category', e.category],
          ['Paid to', e.vendor || '—'],
          ['Submitted by', person(e.history[0]?.by ?? 'WARDEN')],
          ['Account', 'Hostel account'],
        ]} />
        <TextBlock label="Description">{e.description}</TextBlock>
        <Attachment label="Supporting document" name={e.document} missing="No document attached" />
        <TextBlock label="Warden's remarks" plain>{e.remarks || 'No remarks.'}</TextBlock>
      </div>
      <div className="col-span-12 space-y-3 md:col-span-5">
        <div className={cx('rounded-tile p-4', pending && after < 0 ? 'bg-rose-tint' : 'bg-leaf-tint')}>
          <div className="mb-1 font-display text-[16px] font-semibold">Hostel account</div>
          <Line label="Opening balance" value={inr(f.opening)} />
          <Line label="Receipts" value={inr(f.moneyIn)} />
          <Line label="Payments" value={inr(f.spent)} />
          <Line label="Balance" value={inr(f.balance)} strong />
          <Rule />
          <Line label="Waiting for your approval" value={inr(f.pending)} />
          {pending && <>
            <Line label="This payment" value={inr(e.amount)} />
            <Line label="Balance after approval" value={inr(after)} strong tone={after < 0 ? 'rose' : 'leaf'} />
          </>}
        </div>
        {pending && after < 0 && <Warn>The hostel balance is short by {inr(-after)}. This payment cannot be approved until more is received.</Warn>}
        {pending && after >= 0 && <div className="rounded-2xl bg-ground px-4 py-3 text-[13px] text-body">On approval the amount is paid and posted to the hostel ledger at once. There is no separate paying step.</div>}
        <HistoryBlock events={e.history} />
      </div>
    </div>
  );
}

/** Finds the item, shows the right view and, while it waits for the Principal, the three choices. */
function Detail({ sel, onDone }: { sel: Sel; onDone: () => void }) {
  const s = useStore();
  const act = { bills: s.decideBill, budgets: s.decideBudget, purchases: s.decidePurchase, tenders: s.decideTender, hostel: s.decideExpense }[sel.kind];
  const decide = (decision: Decision, remarks: string) => { if (report(act(sel.id, decision, remarks), DONE[sel.kind][decision])) onDone(); };
  let view: ReactNode = null;
  let pending = false;
  if (sel.kind === 'bills') { const b = s.bills.find(x => x.id === sel.id); if (b) { pending = b.status === PENDING_STATUS.bills; view = <BillView s={s} b={b} pending={pending} />; } }
  else if (sel.kind === 'budgets') { const b = s.budgets.find(x => x.id === sel.id); if (b) { pending = b.status === PENDING_STATUS.budgets; view = <BudgetView s={s} b={b} />; } }
  else if (sel.kind === 'purchases') { const p = s.purchases.find(x => x.id === sel.id); if (p) { pending = p.status === PENDING_STATUS.purchases; view = <PurchaseView s={s} p={p} pending={pending} />; } }
  else if (sel.kind === 'tenders') { const t = s.tenders.find(x => x.id === sel.id); if (t) { pending = t.status === PENDING_STATUS.tenders; view = <TenderView s={s} t={t} />; } }
  else { const e = s.expenses.find(x => x.id === sel.id); if (e) { pending = e.status === PENDING_STATUS.hostel; view = <ExpenseView s={s} e={e} pending={pending} />; } }
  if (!view) return <Empty title="This item is no longer available" body="It may have been removed when the demo data was reset." />;
  return (
    <div className="space-y-5">
      {view}
      {pending && (
        <div>
          <div className="mb-2 font-display text-[16px] font-semibold">Your decision</div>
          <DecisionPanel approveLabel={sel.kind === 'tenders' ? 'Approve and award' : 'Approve'} onDecide={decide} />
        </div>
      )}
    </div>
  );
}

export default function Approvals() {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const [sel, setSel] = useState<Sel | null>(null);

  const m = useMemo(() => {
    const queue = principalQueue(s, s.today);
    const recs = records(s);
    const decisions = s.audit.filter(a => a.by === 'PRINCIPAL' && /Approved|approved|Returned|Rejected/.test(a.action));
    return {
      queue, recs, counts: principalCounts(s, s.today),
      approved: decisions.filter(a => /approved/i.test(a.action)).length,
      sentBack: decisions.filter(a => /Returned|Rejected/.test(a.action)).length,
    };
  }, [s]);

  const raw = params.get('tab');
  const tab: ApprovalKind = isKind(raw) ? raw : KINDS.find(k => m.counts[k] > 0) ?? 'bills';
  const setTab = (t: ApprovalKind) => setParams({ tab: t }, { replace: true });

  const pending = useMemo(() => m.queue.filter(q => q.kind === tab), [m.queue, tab]);
  const decided = useMemo<Decided[]>(() => {
    const out: Decided[] = [];
    m.recs[tab].forEach(rec => { const last = [...rec.history].reverse().find(h => h.by === 'PRINCIPAL'); if (last) out.push({ rec, last }); });
    return out.sort((a, b) => b.last.at.localeCompare(a.last.at) || b.rec.ref.localeCompare(a.rec.ref));
  }, [m.recs, tab]);
  const recOf = (q: ApprovalItem) => m.recs[q.kind].find(r => r.id === q.id);
  const oldest = m.queue[0];
  const pendingAmount = sum(pending.map(p => p.amount));
  const selRec = sel ? m.recs[sel.kind].find(r => r.id === sel.id) : undefined;
  const selPending = !!selRec && selRec.status === PENDING_STATUS[selRec.kind];

  const columns: Column<Decided>[] = [
    { key: 'ref', header: 'Reference', render: d => <span className="num whitespace-nowrap font-semibold">{d.rec.ref}</span>, sort: d => d.rec.ref },
    { key: 'item', header: 'Item', render: d => <div className="max-w-[320px]"><div className="truncate font-medium">{d.rec.title}</div><div className="truncate text-[12.5px] text-body">{d.rec.sub}</div></div>, sort: d => d.rec.title },
    { key: 'amount', header: 'Amount', align: 'right', render: d => <span className="font-semibold">{inr(d.rec.amount)}</span>, sort: d => d.rec.amount },
    { key: 'decision', header: 'Your decision', render: d => <Pill tone={/Returned|Rejected/.test(d.last.action) ? 'rose' : 'sky'}>{d.last.action}</Pill>, sort: d => d.last.action },
    { key: 'on', header: 'Decided on', render: d => <span className="whitespace-nowrap">{fmtDate(d.last.at)}</span>, sort: d => d.last.at },
    { key: 'status', header: 'Status now', render: d => <StatusPill status={d.rec.status} />, sort: d => d.rec.status },
  ];

  return (
    <div>
      <PageHeader title="Approval centre" subtitle="Your final decision on payments, budgets, purchases, tenders and hostel payments." />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="brand" solid icon={<Inbox />} label="Waiting for your decision" value={m.counts.total} sub={m.counts.total ? `${KINDS.filter(k => m.counts[k] > 0).length} of 5 queues have work` : 'Your desk is clear'} />
        <Stat tone="amber" icon={KIND_ICON[tab]} label={`${TAB_LABEL[tab]} waiting`} value={inr(pendingAmount)} sub={pending.length ? `${pending.length} ${pending.length === 1 ? ONE[tab] : MANY[tab]}` : 'Nothing waiting in this tab'} />
        <Stat tone={oldest && oldest.daysWaiting >= 3 ? 'rose' : 'sky'} icon={<Clock />} label="Longest wait" value={oldest ? (oldest.daysWaiting === 1 ? '1 day' : `${oldest.daysWaiting} days`) : '—'} sub={oldest ? `${oldest.kindLabel} · since ${fmtDate(oldest.since)}` : 'Nothing is waiting'} />
        <Stat tone="leaf" icon={<Stamp />} label="Decided by you this year" value={m.approved + m.sentBack} sub={`${m.approved} approved · ${m.sentBack} sent back`} />
      </div>

      <div className="mb-1 mt-5">
        <Tabs<ApprovalKind> value={tab} onChange={setTab} tabs={KINDS.map(k => ({ id: k, label: TAB_LABEL[k], count: m.counts[k] }))} />
      </div>

      <SectionTitle title="Waiting for your decision" note={pending.length ? `${pending.length} ${pending.length === 1 ? ONE[tab] : MANY[tab]} · ${inr(pendingAmount)} · oldest first` : undefined} />
      {pending.length === 0 ? (
        <Card>
          <Empty icon={<CheckCheck />} title={`No ${MANY[tab]} waiting`} body={m.counts.total ? 'You are up to date here. Other tabs still have items for you.' : 'You are up to date. New items appear here as soon as they reach your desk.'}>
            {KINDS.filter(k => k !== tab && m.counts[k] > 0).slice(0, 1).map(k => <Button key={k} size="sm" variant="soft" onClick={() => setTab(k)}>Go to {TAB_LABEL[k].toLowerCase()} ({m.counts[k]})</Button>)}
          </Empty>
        </Card>
      ) : (
        <div className="space-y-2.5">
          <AnimatePresence initial={false}>
            {pending.map(q => {
              const rec = recOf(q);
              const by = rec?.history[0]?.by;
              return (
                <motion.div key={q.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                  <div role="button" tabIndex={0} onClick={() => setSel({ kind: q.kind, id: q.id })} onKeyDown={e => { if (e.key === 'Enter') setSel({ kind: q.kind, id: q.id }); }}
                    className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-3 rounded-[26px] bg-white p-4 pr-5 transition hover:bg-[#FAF9FD]">
                    <span className={cx('grid h-12 w-12 flex-none place-items-center rounded-2xl [&>svg]:h-5 [&>svg]:w-5', q.kind === 'hostel' ? 'bg-leaf-tint text-leaf' : 'bg-brand-tint text-brand')}>{KIND_ICON[q.kind]}</span>
                    <div className="min-w-0 flex-1 basis-64">
                      <div className="truncate font-display text-[17px] font-semibold tracking-tight">{rec?.title ?? q.title}</div>
                      <div className="mt-0.5 truncate text-[13px] text-body">
                        <span className="num font-semibold text-ink">{rec?.ref}</span>{rec ? ' · ' : ''}{rec?.sub ?? q.sub}{by ? ` · from the ${ROLE_LABEL[by]}` : ''}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Pill tone={q.stage === 'Verified' ? 'sky' : 'brand'}>{q.stage === 'Verified' ? 'Verified by Superintendent' : q.kind === 'hostel' ? 'Submitted by Warden' : 'Submitted by Superintendent'}</Pill>
                        <Pill tone={q.daysWaiting >= 3 ? 'rose' : 'amber'}>{waitText(q.daysWaiting)}</Pill>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-semibold text-mute">{q.kind === 'tenders' ? 'Lowest qualified bid' : q.kind === 'budgets' ? 'Budget total' : 'Amount'}</div>
                      <div className="num font-display text-[21px] font-semibold leading-tight tracking-tight">{inr(q.amount)}</div>
                    </div>
                    <Button size="sm" onClick={e => { e.stopPropagation(); setSel({ kind: q.kind, id: q.id }); }}>Review<ChevronRight /></Button>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <Card className="mt-4">
        <CardTitle title="Recently decided" note={`${TAB_LABEL[tab]} you have approved, returned or rejected. Select a row for the full history.`} />
        <DataTable<Decided>
          rows={decided}
          columns={columns}
          rowKey={d => d.rec.id}
          pageSize={6}
          search={d => `${d.rec.ref} ${d.rec.title} ${d.rec.sub} ${d.last.action} ${d.rec.status}`}
          placeholder={`Search decided ${MANY[tab]}`}
          onRowClick={d => setSel({ kind: d.rec.kind, id: d.rec.id })}
          empty={<Empty title={`No ${MANY[tab]} decided yet`} body="Items you approve, return or reject are kept here with their history." />}
        />
      </Card>

      <Modal open={!!sel} onClose={() => setSel(null)} wide
        title={selRec ? selRec.title : ''}
        note={selRec ? `${selRec.ref} · ${selPending ? 'waiting for your decision' : selRec.status}` : undefined}
        footer={sel && !selPending ? <Button variant="soft" onClick={() => setSel(null)}>Close</Button> : undefined}>
        {sel && <Detail key={`${sel.kind}:${sel.id}`} sel={sel} onDone={() => setSel(null)} />}
      </Modal>
    </div>
  );
}
