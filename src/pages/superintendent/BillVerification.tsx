// Payment verification: the Superintendent's first-level check of every payment the Assistant submits,
// before it goes to the Principal. Shown at /superintendent/payments.
// A payment from the Block Grant account is checked against its budget head; a payment from any other
// college account has a payment head instead and is checked against what is free in that account.
import { useMemo, useState } from 'react';
import { Check, CornerUpLeft, FileCheck2, Hourglass, Paperclip, Send, TriangleAlert, X } from 'lucide-react';
import { useStore, type Decision, type State } from '../../lib/store';
import { accountLabel, fundSummary, headRow, isBudgeted, isCommitted, lastEventAt } from '../../lib/selectors';
import { daysBetween, fmtDate, inr } from '../../lib/format';
import type { Bill, HistoryEvent } from '../../lib/types';
import { Button, Card, CardTitle, DataTable, Empty, Field, KeyValue, Modal, Pill, SectionTitle, Stat, StatusPill, Textarea, Timeline, cx, report, toast, type Column } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const waitingLabel = (days: number) => (days <= 0 ? 'Came in today' : days === 1 ? 'Waiting 1 day' : `Waiting ${days} days`);
const actionTone = (action: string) => (/^Verified/.test(action) ? 'sky' : 'rose') as 'sky' | 'rose';
const DONE: Record<Decision, string> = {
  approve: 'Payment verified and sent to the Principal',
  return: 'Payment returned to the Assistant for correction',
  reject: 'Payment rejected',
};

interface Handled { bill: Bill; last: HistoryEvent }

/** The head a payment sits on: its budget head (Block Grant account) or its payment head (any other account). */
function headText(s: State, b: Bill): string {
  const h = s.heads.find(x => x.id === b.headId);
  return h ? `${h.code} · ${h.name}` : b.category || 'Not chosen';
}
/** The subhead worth showing: nothing for a payment head, and nothing when the budget head only has 'General'. */
function subheadText(s: State, b: Bill): string {
  const h = s.heads.find(x => x.id === b.headId);
  return h && b.subhead && !(h.subheads.length === 1 && h.subheads[0] === 'General') ? b.subhead : '';
}
/**
 * What a payment has to fit into: the budget of its head (Block Grant account), or the free balance of the
 * account it is paid from (any other account). While the payment is on its way to being paid it is itself
 * counted as committed, so `leaveOut` takes it out to show the position it lands on.
 */
function position(s: State, b: Bill, leaveOut: boolean) {
  const head = s.heads.find(h => h.id === b.headId);
  if (isBudgeted(b.fund) && head) {
    const row = headRow(s, head.id, leaveOut ? b.id : undefined);
    return { kind: 'budget' as const, row, available: row.available };
  }
  const f = fundSummary(s, b.fund);
  const waiting = f.pending - (leaveOut && isCommitted(b) ? b.amount : 0);
  return { kind: 'account' as const, f, waiting, available: f.balance - waiting };
}

function BudgetLine({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'rose' | 'leaf' }) {
  return (
    <div className="flex items-baseline gap-3 py-1.5">
      <span className={cx('text-[13.5px]', strong ? 'font-semibold text-ink' : 'text-body')}>{label}</span>
      <span className={cx('num ml-auto', strong ? 'font-display text-[16px] font-semibold' : 'text-[14px] font-medium', tone === 'rose' && 'text-rose-deep', tone === 'leaf' && 'text-leaf')}>{value}</span>
    </div>
  );
}

/** Everything the desk needs to verify one payment. Holds the checklist and remarks, so it is keyed by payment. */
function BillBody({ bill, onDone }: { bill: Bill; onDone: () => void }) {
  const s = useStore();
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [remarks, setRemarks] = useState('');
  const pending = bill.status === 'Pending Verification';
  // While the payment is in the pipeline it is itself part of "committed", so leave it out to show the position it lands on.
  const committedNow = pending || bill.status === 'Pending Principal Approval' || bill.status === 'Approved';
  const pos = position(s, bill, committedNow);
  const budget = pos.kind === 'budget' ? pos.row : null;
  const after = pos.available - bill.amount;
  const short = committedNow && after < 0;
  const account = accountLabel(s, bill.fund);
  const head = headText(s, bill);
  const sub = subheadText(s, bill);

  const checklist: { id: string; title: string; detail: string }[] = [
    budget
      ? { id: 'head', title: 'Correct budget head', detail: `The payment belongs under ${head}${sub ? ` · ${sub}` : ''}.` }
      : { id: 'head', title: 'Correct account and payment head', detail: `The payment is rightly made from ${account}, under ${head}.` },
    { id: 'amount', title: 'Amount accuracy', detail: `${inr(bill.amount)} agrees with the ${budget ? 'vendor invoice' : 'supporting document'}${bill.tax ? `, tax of ${inr(bill.tax)} included` : ''}.` },
    { id: 'description', title: 'Description', detail: budget ? 'The description says clearly what was bought or what work was done.' : 'The description says clearly what the payment is for.' },
    { id: 'documents', title: 'Supporting document', detail: bill.document ? `${bill.document} is attached and agrees with the payment.` : 'No document is attached. Tick this only if none is needed for this payment.' },
    budget
      ? { id: 'budget', title: 'Budget availability', detail: `${inr(budget.available)} is available under ${budget.name}; this payment needs ${inr(bill.amount)}.` }
      : { id: 'budget', title: 'Money in the account', detail: `${inr(pos.available)} is free in ${account}; this payment needs ${inr(bill.amount)}.` },
  ];
  const ticked = checklist.filter(c => ticks[c.id]).length;
  const all = ticked === checklist.length;

  const decide = (decision: Decision) => {
    if (decision === 'approve' && !all) { toast('Tick all five checks before forwarding the payment.', 'error'); return; }
    if (report(s.verifyBill(bill.id, decision, remarks), DONE[decision])) onDone();
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-4 md:col-span-7">
          <div className="flex items-center gap-4 rounded-tile bg-brand-tint p-4">
            <div>
              <div className="text-[13px] font-semibold text-body">Payment amount</div>
              <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(bill.amount)}</div>
              <div className="num text-xs text-body">{bill.tax ? `Includes tax of ${inr(bill.tax)}` : 'No tax recorded'}</div>
            </div>
            <div className="ml-auto"><StatusPill status={bill.status} /></div>
          </div>
          <KeyValue items={[
            ['Payment number', <span className="num">{bill.billNo}</span>],
            ['Payment date', fmtDate(bill.date)],
            ['Paid from', account],
            [budget ? 'Budget head' : 'Payment head', head],
            ...(sub ? [['Subhead', sub] as [string, string]] : []),
            [budget ? 'Vendor' : 'Paid to', bill.vendor],
            ['Invoice number', bill.invoiceNo || '—'],
          ]} />
          <div>
            <div className="text-xs font-semibold text-mute">Description</div>
            <div className="mt-1 rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-ink">{bill.description}</div>
          </div>
          <div>
            <div className="text-xs font-semibold text-mute">Supporting document</div>
            <div className={cx('mt-1 flex items-center gap-3 rounded-2xl px-4 py-3 text-[14px]', bill.document ? 'bg-ground' : 'bg-rose-tint text-rose-deep')}>
              <Paperclip className="h-4 w-4 flex-none" />
              <span className="truncate font-medium">{bill.document ?? 'Nothing attached. Return the payment if a document is needed.'}</span>
            </div>
          </div>
          <div>
            <div className="text-xs font-semibold text-mute">Assistant's remarks</div>
            <div className="mt-1 text-[14.5px] text-ink">{bill.remarks || 'No remarks.'}</div>
          </div>
        </div>

        <div className="col-span-12 space-y-4 md:col-span-5">
          {/* Budget of the head for a Block Grant payment; balance and free amount of the account for any other. */}
          <div className={cx('rounded-tile p-4', short ? 'bg-rose-tint' : 'bg-sky-tint')}>
            {pos.kind === 'budget' ? (
              <>
                <div className="mb-1 font-display text-[16px] font-semibold">Budget for {head}</div>
                <BudgetLine label="Allocated" value={inr(pos.row.allocated)} />
                <BudgetLine label="Paid" value={inr(pos.row.paid)} />
                <BudgetLine label={committedNow ? 'Committed by other payments' : 'Committed'} value={inr(pos.row.committed)} />
                <BudgetLine label="Available" value={inr(pos.row.available)} strong />
              </>
            ) : (
              <>
                <div className="mb-1 font-display text-[16px] font-semibold">{account}</div>
                <BudgetLine label="Balance" value={inr(pos.f.balance)} />
                <BudgetLine label={committedNow ? 'Other payments waiting to be paid' : 'Payments waiting to be paid'} value={inr(pos.waiting)} />
                <BudgetLine label="Free to spend" value={inr(pos.available)} strong />
              </>
            )}
            {committedNow && <>
              <div className="my-1 h-0.5 rounded-full bg-white/70" />
              <BudgetLine label="This payment" value={inr(bill.amount)} />
              <BudgetLine label={budget ? 'Left after this payment' : 'Free after this payment'} value={inr(after)} strong tone={after < 0 ? 'rose' : 'leaf'} />
            </>}
          </div>
          {short && (
            <div className="flex items-start gap-3 rounded-2xl bg-rose-tint px-4 py-3 text-[13.5px] text-rose-deep">
              <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
              <span>{budget ? 'The head' : account} is short by {inr(-after)}. This payment cannot be forwarded. Return it to the Assistant.</span>
            </div>
          )}
          <div className="rounded-tile bg-ground p-4">
            <div className="mb-3 font-display text-[16px] font-semibold">History</div>
            <Timeline events={bill.history} />
          </div>
        </div>
      </div>

      {pending && (
        <>
          <div>
            <div className="mb-2 flex items-baseline gap-3">
              <div className="font-display text-[16px] font-semibold">Verification checklist</div>
              <span className={cx('text-[12.5px] font-semibold', all ? 'text-leaf' : 'text-body')}>{ticked} of {checklist.length} ticked</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {checklist.map(c => {
                const on = !!ticks[c.id];
                return (
                  <button key={c.id} type="button" role="checkbox" aria-checked={on} onClick={() => setTicks(t => ({ ...t, [c.id]: !on }))}
                    className={cx('flex items-start gap-3 rounded-2xl px-4 py-3 text-left transition', on ? 'bg-leaf-tint' : 'bg-ground hover:bg-[#ECEAF5]')}>
                    <span className={cx('mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-md transition', on ? 'bg-leaf text-white' : 'bg-white')}>{on && <Check className="h-3.5 w-3.5" />}</span>
                    <span>
                      <span className="block text-[14px] font-semibold">{c.title}</span>
                      <span className="block text-[13px] text-body">{c.detail}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-tile bg-ground p-4">
            <Field label="Verification remarks" hint="Required when you return or reject. The Principal sees them when you forward.">
              <Textarea className="!bg-white" value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="What did you check, or what should the Assistant correct?" />
            </Field>
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              {!all && <span className="mr-auto text-[13px] text-body">Tick all five checks to forward the payment.</span>}
              <Button variant="danger" icon={<X />} onClick={() => decide('reject')}>Reject</Button>
              <Button variant="warn" icon={<CornerUpLeft />} onClick={() => decide('return')}>Return for correction</Button>
              <Button variant="success" icon={<Check />} disabled={!all} onClick={() => decide('approve')}>Verify and forward to Principal</Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function BillVerification() {
  const s = useStore();
  const [openId, setOpenId] = useState<string | null>(null);

  const m = useMemo(() => {
    const queue = s.bills.filter(b => b.status === 'Pending Verification').sort((a, b) => lastEventAt(a).localeCompare(lastEventAt(b)));
    const handled: Handled[] = [];
    s.bills.forEach(bill => {
      const mine = bill.history.filter(h => h.by === 'SUPERINTENDENT');
      if (mine.length) handled.push({ bill, last: mine[mine.length - 1] });
    });
    handled.sort((a, b) => b.last.at.localeCompare(a.last.at) || b.bill.billNo.localeCompare(a.bill.billNo));
    const by = (re: RegExp) => handled.filter(h => re.test(h.last.action));
    return {
      queue, handled,
      queueAmount: sum(queue.map(b => b.amount)),
      forwarded: by(/^Verified/), returned: by(/^Returned/), rejected: by(/^Rejected/),
      withPrincipal: s.bills.filter(b => b.status === 'Pending Principal Approval').length,
    };
  }, [s]);

  const open = s.bills.find(b => b.id === openId);
  const openPending = open?.status === 'Pending Verification';

  const columns: Column<Handled>[] = [
    { key: 'no', header: 'Payment no.', render: h => <span className="num font-semibold">{h.bill.billNo}</span>, sort: h => h.bill.billNo },
    { key: 'vendor', header: 'Paid to', render: h => <div className="max-w-[230px]"><div className="truncate font-medium">{h.bill.vendor}</div><div className="truncate text-[12.5px] text-body">{h.bill.description}</div></div>, sort: h => h.bill.vendor },
    { key: 'account', header: 'Account', render: h => <span title={accountLabel(s, h.bill.fund)} className="block max-w-[160px] truncate text-body">{accountLabel(s, h.bill.fund)}</span>, sort: h => accountLabel(s, h.bill.fund) },
    { key: 'head', header: 'Head', render: h => <span title={headText(s, h.bill)} className="block max-w-[190px] truncate text-body">{headText(s, h.bill)}</span>, sort: h => headText(s, h.bill) },
    { key: 'amount', header: 'Amount', align: 'right', render: h => <span className="font-semibold">{inr(h.bill.amount)}</span>, sort: h => h.bill.amount },
    { key: 'action', header: 'Your action', render: h => <Pill tone={actionTone(h.last.action)}>{/^Verified/.test(h.last.action) ? 'Verified and forwarded' : h.last.action}</Pill>, sort: h => h.last.action },
    { key: 'on', header: 'On', render: h => fmtDate(h.last.at), sort: h => h.last.at },
    { key: 'status', header: 'Status now', render: h => <StatusPill status={h.bill.status} />, sort: h => h.bill.status },
  ];

  return (
    <div>
      <PageHeader title="Payment verification" subtitle="Your first-level check of every payment the Assistant submits, before it goes to the Principal." />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="amber" solid={m.queue.length > 0} icon={<Hourglass />} label="Awaiting verification" value={m.queue.length} sub={m.queue.length ? `${m.queue.length === 1 ? 'payment' : 'payments'} at your desk` : 'Your queue is clear'} />
        <Stat tone="brand" icon={<FileCheck2 />} label="Amount awaiting verification" value={inr(m.queueAmount)} sub={m.queue.length ? `Oldest came in on ${fmtDate(lastEventAt(m.queue[0]))}` : 'Nothing waiting'} />
        <Stat tone="sky" icon={<Send />} label="Forwarded to Principal" value={m.forwarded.length} sub={`${m.withPrincipal} with the Principal now`} />
        <Stat tone="rose" icon={<CornerUpLeft />} label="Returned or rejected" value={m.returned.length + m.rejected.length} sub={`${m.returned.length} returned · ${m.rejected.length} rejected`} />
      </div>

      <SectionTitle title="Waiting for you" note={m.queue.length ? 'Oldest first' : undefined} />
      {m.queue.length === 0 ? (
        <Card>
          <Empty icon={<FileCheck2 />} title="No payments to verify" body="When the Assistant submits a payment it appears here. You will also get a notification." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {m.queue.map(b => {
            const pos = position(s, b, true);
            const fits = b.amount <= pos.available;
            const sub = subheadText(s, b);
            return (
              <div key={b.id} role="button" tabIndex={0} onClick={() => setOpenId(b.id)} onKeyDown={e => { if (e.key === 'Enter') setOpenId(b.id); }}
                className="flex cursor-pointer flex-col rounded-[26px] bg-white p-5 transition hover:bg-[#FAF9FD]">
                <div className="flex items-center gap-2">
                  <span className="num text-[12.5px] font-semibold text-body">{b.billNo}</span>
                  <span className="ml-auto"><Pill tone="amber">{waitingLabel(daysBetween(lastEventAt(b), s.today))}</Pill></span>
                </div>
                <div className="mt-2.5 truncate font-display text-[18px] font-semibold tracking-tight">{b.vendor}</div>
                <div className="mt-0.5 line-clamp-2 min-h-[40px] text-[13.5px] leading-5 text-body">{b.description}</div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Pill tone="sky">{accountLabel(s, b.fund)}</Pill>
                  <Pill tone="brand">{headText(s, b)}</Pill>
                  {sub && <Pill>{sub}</Pill>}
                  {pos.kind === 'budget'
                    ? <Pill tone={fits ? 'leaf' : 'rose'}>{fits ? 'Budget available' : 'Budget short'}</Pill>
                    : <Pill tone={fits ? 'leaf' : 'rose'}>{fits ? 'Money available' : 'Account short'}</Pill>}
                </div>
                <div className="mt-auto flex items-end gap-3 pt-4">
                  <div>
                    <div className="text-xs font-semibold text-mute">Amount</div>
                    <div className="num font-display text-[22px] font-semibold leading-tight tracking-tight">{inr(b.amount)}</div>
                  </div>
                  <Button size="sm" className="ml-auto" icon={<FileCheck2 />} onClick={e => { e.stopPropagation(); setOpenId(b.id); }}>Verify</Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Card className="mt-4">
        <CardTitle title="Recently handled" note="Payments this desk verified, returned or rejected. Select a row for the full verification history." />
        <DataTable<Handled>
          rows={m.handled}
          columns={columns}
          rowKey={h => h.bill.id}
          search={h => `${h.bill.billNo} ${h.bill.vendor} ${h.bill.description} ${headText(s, h.bill)} ${accountLabel(s, h.bill.fund)} ${h.last.action} ${h.bill.status}`}
          placeholder="Search payment, name, account or head"
          onRowClick={h => setOpenId(h.bill.id)}
          empty={<Empty title="Nothing handled yet" body="Payments you verify, return or reject are listed here with their history." />}
        />
      </Card>

      <Modal open={!!open} onClose={() => setOpenId(null)} wide
        title={open ? (openPending ? `Verify payment ${open.billNo}` : `Payment ${open.billNo}`) : ''}
        note={open ? `${open.vendor} · ${headText(s, open)} · ${accountLabel(s, open.fund)}` : undefined}
        footer={open && !openPending ? <Button variant="soft" onClick={() => setOpenId(null)}>Close</Button> : undefined}>
        {open && <BillBody key={open.id} bill={open} onDone={() => setOpenId(null)} />}
      </Modal>
    </div>
  );
}
