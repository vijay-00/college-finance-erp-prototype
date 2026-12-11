// Payment verification for the hostel: the Warden's check of every hostel payment the Hostel accountant enters,
// before it goes to the Principal, as the Superintendent does for college payments. Shown at /warden/payments.
import { useMemo, useState } from 'react';
import { Check, CornerUpLeft, FileCheck2, Hourglass, Paperclip, Send, TriangleAlert, X } from 'lucide-react';
import { useStore, type Decision } from '../../lib/store';
import { accountLabel, accountName, expenseDebit, fundSummary, heldLeft, isExpenseCommitted, lastEventAt, paymentUse } from '../../lib/selectors';
import { daysBetween, fmtDate, inr } from '../../lib/format';
import type { HistoryEvent, HostelExpense } from '../../lib/types';
import { Button, Card, CardTitle, DataTable, Empty, Field, KeyValue, Modal, Pill, SectionTitle, Stat, StatusPill, Textarea, Timeline, cx, report, toast, type Column } from '../../ui';
import { EntryView } from '../../components/DoubleEntry';
import { paymentSideNote, useTag } from '../../components/HeadUse';
import { PageHeader } from '../../layout/PageHeader';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const waitingLabel = (days: number) => (days <= 0 ? 'Came in today' : days === 1 ? 'Waiting 1 day' : `Waiting ${days} days`);
const actionTone = (action: string) => (/^Verified/.test(action) ? 'sky' : 'rose') as 'sky' | 'rose';
const DONE: Record<Decision, string> = {
  approve: 'Payment verified and sent to the Principal',
  return: 'Payment returned to the Hostel accountant for correction',
  reject: 'Payment rejected',
};

interface Handled { e: HostelExpense; last: HistoryEvent }

/** What is free in the account the payment is paid from, leaving this payment itself out while it is set aside. */
function position(s: ReturnType<typeof useStore.getState>, e: HostelExpense) {
  const f = fundSummary(s, e.fund);
  const others = f.pending - (isExpenseCommitted(e) ? e.amount : 0);
  return { f, others, free: f.balance - others };
}

function Line({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'rose' | 'leaf' }) {
  return (
    <div className="flex items-baseline gap-3 py-1.5">
      <span className={cx('text-[13.5px]', strong ? 'font-semibold text-ink' : 'text-body')}>{label}</span>
      <span className={cx('num ml-auto', strong ? 'font-display text-[16px] font-semibold' : 'text-[14px] font-medium', tone === 'rose' && 'text-rose-deep', tone === 'leaf' && 'text-leaf')}>{value}</span>
    </div>
  );
}

/** Everything the Warden needs to verify one hostel payment. Keyed by payment, so the checklist starts fresh. */
function ExpenseBody({ e, onDone }: { e: HostelExpense; onDone: () => void }) {
  const s = useStore();
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [remarks, setRemarks] = useState('');
  const pending = e.status === 'Pending Verification';
  const account = accountLabel(s, e.fund);
  const pos = position(s, e);
  const after = pos.free - e.amount;
  const use = paymentUse(s, 'HOSTEL', e.category);
  const held = use === 'release' ? heldLeft(s, e.fund, { expenseId: e.id }) : 0;
  const short = pending && (after < 0 || (use === 'release' && e.amount > held));

  const checklist: { id: string; title: string; detail: string }[] = [
    { id: 'head', title: 'Correct account and payment head', detail: `The payment is rightly made from ${account}, under ${e.category}${useTag(use) ? ` (${useTag(use)})` : ''}.` },
    { id: 'amount', title: 'Amount accuracy', detail: `${inr(e.amount)} agrees with the bill or receipt from ${e.vendor || 'the payee'}.` },
    { id: 'need', title: 'Genuine hostel need', detail: 'The goods or service were for the hostel and were received.' },
    { id: 'documents', title: 'Supporting document', detail: e.document ? `${e.document} is attached and agrees with the payment.` : 'No document is attached. Tick this only if none is needed for this payment.' },
    { id: 'money', title: 'Money in the account', detail: `${inr(pos.free)} is free in ${account}; this payment needs ${inr(e.amount)}.` },
  ];
  const ticked = checklist.filter(c => ticks[c.id]).length;
  const all = ticked === checklist.length;

  const decide = (decision: Decision) => {
    if (decision === 'approve' && !all) { toast('Tick all five checks before forwarding the payment.', 'error'); return; }
    if (report(s.verifyExpense(e.id, decision, remarks), DONE[decision])) onDone();
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-4 md:col-span-7">
          <div className="flex items-center gap-4 rounded-tile bg-brand-tint p-4">
            <div>
              <div className="text-[13px] font-semibold text-body">Payment amount</div>
              <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(e.amount)}</div>
            </div>
            <div className="ml-auto"><StatusPill status={e.status} /></div>
          </div>
          <KeyValue items={[
            ['Payment number', <span className="num">{e.expNo}</span>],
            ['Payment date', fmtDate(e.date)],
            ['Paid from', account],
            ['Payment head', e.category],
            ['Paid to', e.vendor || '—'],
          ]} />
          <div>
            <div className="text-xs font-semibold text-mute">Description</div>
            <div className="mt-1 rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-ink">{e.description}</div>
          </div>
          <div>
            <div className="text-xs font-semibold text-mute">Supporting document</div>
            <div className={cx('mt-1 flex items-center gap-3 rounded-2xl px-4 py-3 text-[14px]', e.document ? 'bg-ground' : 'bg-rose-tint text-rose-deep')}>
              <Paperclip className="h-4 w-4 flex-none" />
              <span className="truncate font-medium">{e.document ?? 'Nothing attached. Return the payment if a document is needed.'}</span>
            </div>
          </div>
          <div>
            <div className="text-xs font-semibold text-mute">Hostel accountant's remarks</div>
            <div className="mt-1 text-[14.5px] text-ink">{e.remarks || 'No remarks.'}</div>
          </div>
          <EntryView amount={e.amount} state={e.status === 'Paid' ? 'In the ledger' : 'Posted when the Hostel accountant pays it'}
            debit={{ account: `${e.category} · ${accountName(s, expenseDebit(s, e))}`, note: paymentSideNote(use) }}
            credit={{ account, note: 'Money goes out of this account' }} />
        </div>

        <div className="col-span-12 space-y-4 md:col-span-5">
          <div className={cx('rounded-tile p-4', short ? 'bg-rose-tint' : 'bg-sky-tint')}>
            <div className="mb-1 font-display text-[16px] font-semibold">{account}</div>
            <Line label="Balance" value={inr(pos.f.balance)} />
            <Line label="Other payments set aside" value={inr(pos.others)} />
            <Line label="Free to spend" value={inr(pos.free)} strong />
            {pending && <>
              <div className="my-1 h-0.5 rounded-full bg-white/70" />
              <Line label="This payment" value={inr(e.amount)} />
              <Line label="Free after this payment" value={inr(after)} strong tone={after < 0 ? 'rose' : 'leaf'} />
              {use === 'release' && <Line label="Held for others, to refund" value={inr(held)} />}
            </>}
          </div>
          {short && (
            <div className="flex items-start gap-3 rounded-2xl bg-rose-tint px-4 py-3 text-[13.5px] text-rose-deep">
              <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
              <span>{after < 0 ? `${account} is short by ${inr(-after)}.` : `${account} holds only ${inr(held)} for others.`} This payment cannot be forwarded. Return it to the Hostel accountant.</span>
            </div>
          )}
          <div className="rounded-tile bg-ground p-4">
            <div className="mb-3 font-display text-[16px] font-semibold">History</div>
            <Timeline events={e.history} />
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
              <Textarea className="!bg-white" value={remarks} onChange={ev => setRemarks(ev.target.value)} placeholder="What did you check, or what should the Hostel accountant correct?" />
            </Field>
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              {!all && <span className="mr-auto text-[13px] text-body">Tick all five checks to forward the payment.</span>}
              <Button variant="danger" icon={<X />} onClick={() => decide('reject')}>Reject</Button>
              <Button variant="warn" icon={<CornerUpLeft />} onClick={() => decide('return')}>Return for correction</Button>
              <Button variant="success" icon={<Check />} disabled={!all || short} onClick={() => decide('approve')}>Verify and forward to Principal</Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function PaymentVerification() {
  const s = useStore();
  const [openId, setOpenId] = useState<string | null>(null);

  const m = useMemo(() => {
    const queue = s.expenses.filter(e => e.status === 'Pending Verification').sort((a, b) => lastEventAt(a).localeCompare(lastEventAt(b)));
    const handled: Handled[] = [];
    s.expenses.forEach(e => {
      const mine = e.history.filter(h => h.by === 'WARDEN');
      if (mine.length) handled.push({ e, last: mine[mine.length - 1] });
    });
    handled.sort((a, b) => b.last.at.localeCompare(a.last.at) || b.e.expNo.localeCompare(a.e.expNo));
    const by = (re: RegExp) => handled.filter(h => re.test(h.last.action));
    return {
      queue, handled,
      queueAmount: sum(queue.map(e => e.amount)),
      forwarded: by(/^Verified/), returned: by(/^Returned/), rejected: by(/^Rejected/),
      withPrincipal: s.expenses.filter(e => e.status === 'Pending Principal Approval').length,
    };
  }, [s]);

  const open = s.expenses.find(e => e.id === openId);
  const openPending = open?.status === 'Pending Verification';

  const columns: Column<Handled>[] = [
    { key: 'no', header: 'Payment no.', render: h => <span className="num font-semibold">{h.e.expNo}</span>, sort: h => h.e.expNo },
    { key: 'vendor', header: 'Paid to', render: h => <div className="max-w-[230px]"><div className="truncate font-medium">{h.e.vendor || '—'}</div><div className="truncate text-[12.5px] text-body">{h.e.description}</div></div>, sort: h => h.e.vendor },
    { key: 'account', header: 'Account', render: h => <span className="block max-w-[160px] truncate text-body">{accountLabel(s, h.e.fund)}</span>, sort: h => accountLabel(s, h.e.fund) },
    { key: 'head', header: 'Head', render: h => <span className="block max-w-[190px] truncate text-body">{h.e.category}</span>, sort: h => h.e.category },
    { key: 'amount', header: 'Amount', align: 'right', render: h => <span className="font-semibold">{inr(h.e.amount)}</span>, sort: h => h.e.amount },
    { key: 'action', header: 'Your action', render: h => <Pill tone={actionTone(h.last.action)}>{/^Verified/.test(h.last.action) ? 'Verified and forwarded' : h.last.action}</Pill>, sort: h => h.last.action },
    { key: 'on', header: 'On', render: h => fmtDate(h.last.at), sort: h => h.last.at },
    { key: 'status', header: 'Status now', render: h => <StatusPill status={h.e.status} />, sort: h => h.e.status },
  ];

  return (
    <div>
      <PageHeader title="Payment verification" subtitle="Your check of every hostel payment the Hostel accountant enters, before it goes to the Principal." />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="amber" solid={m.queue.length > 0} icon={<Hourglass />} label="Awaiting verification" value={m.queue.length} sub={m.queue.length ? `${m.queue.length === 1 ? 'payment' : 'payments'} at your desk` : 'Your queue is clear'} />
        <Stat tone="brand" icon={<FileCheck2 />} label="Amount awaiting verification" value={inr(m.queueAmount)} sub={m.queue.length ? `Oldest came in on ${fmtDate(lastEventAt(m.queue[0]))}` : 'Nothing waiting'} />
        <Stat tone="sky" icon={<Send />} label="Forwarded to Principal" value={m.forwarded.length} sub={`${m.withPrincipal} with the Principal now`} />
        <Stat tone="rose" icon={<CornerUpLeft />} label="Returned or rejected" value={m.returned.length + m.rejected.length} sub={`${m.returned.length} returned · ${m.rejected.length} rejected`} />
      </div>

      <SectionTitle title="Waiting for you" note={m.queue.length ? 'Oldest first' : undefined} />
      {m.queue.length === 0 ? (
        <Card>
          <Empty icon={<FileCheck2 />} title="No payments to verify" body="When the Hostel accountant enters a hostel payment it appears here. You will also get a notification." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {m.queue.map(e => {
            const fits = e.amount <= position(s, e).free;
            return (
              <div key={e.id} role="button" tabIndex={0} onClick={() => setOpenId(e.id)} onKeyDown={ev => { if (ev.key === 'Enter') setOpenId(e.id); }}
                className="flex cursor-pointer flex-col rounded-[26px] bg-white p-5 transition hover:bg-[#FAF9FD]">
                <div className="flex items-center gap-2">
                  <span className="num text-[12.5px] font-semibold text-body">{e.expNo}</span>
                  <span className="ml-auto"><Pill tone="amber">{waitingLabel(daysBetween(lastEventAt(e), s.today))}</Pill></span>
                </div>
                <div className="mt-2.5 truncate font-display text-[18px] font-semibold tracking-tight">{e.vendor || e.category}</div>
                <div className="mt-0.5 line-clamp-2 min-h-[40px] text-[13.5px] leading-5 text-body">{e.description}</div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Pill tone="sky">{accountLabel(s, e.fund)}</Pill>
                  <Pill tone="brand">{e.category}</Pill>
                  <Pill tone={fits ? 'leaf' : 'rose'}>{fits ? 'Money available' : 'Account short'}</Pill>
                </div>
                <div className="mt-auto flex items-end gap-3 pt-4">
                  <div>
                    <div className="text-xs font-semibold text-mute">Amount</div>
                    <div className="num font-display text-[22px] font-semibold leading-tight tracking-tight">{inr(e.amount)}</div>
                  </div>
                  <Button size="sm" className="ml-auto" icon={<FileCheck2 />} onClick={ev => { ev.stopPropagation(); setOpenId(e.id); }}>Verify</Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Card className="mt-4">
        <CardTitle title="Recently handled" note="Hostel payments you verified, returned or rejected. Select a row for the full history." />
        <DataTable<Handled>
          rows={m.handled}
          columns={columns}
          rowKey={h => h.e.id}
          search={h => `${h.e.expNo} ${h.e.vendor} ${h.e.description} ${h.e.category} ${accountLabel(s, h.e.fund)} ${h.last.action} ${h.e.status}`}
          placeholder="Search payment, name, account or head"
          onRowClick={h => setOpenId(h.e.id)}
          empty={<Empty title="Nothing handled yet" body="Payments you verify, return or reject are listed here with their history." />}
        />
      </Card>

      <Modal open={!!open} onClose={() => setOpenId(null)} wide
        title={open ? (openPending ? `Verify payment ${open.expNo}` : `Payment ${open.expNo}`) : ''}
        note={open ? `${open.vendor || open.category} · ${open.category} · ${accountLabel(s, open.fund)}` : undefined}
        footer={open && !openPending ? <Button variant="soft" onClick={() => setOpenId(null)}>Close</Button> : undefined}>
        {open && <ExpenseBody key={open.id} e={open} onDone={() => setOpenId(null)} />}
      </Modal>
    </div>
  );
}
