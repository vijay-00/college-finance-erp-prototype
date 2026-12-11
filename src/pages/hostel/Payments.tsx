import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BadgeIndianRupee, CircleCheck, CornerUpLeft, Hourglass, Paperclip, PiggyBank, Plus, ReceiptIndianRupee, Send, ShieldCheck, Wallet, X } from 'lucide-react';
import { useStore, type ExpenseInput } from '../../lib/store';
import { accountLabel, accountName, accountNote, accountRows, expenseDebit, fundSummary, heldLeft, paymentUse } from '../../lib/selectors';
import { accountsTotal } from '../../lib/details';
import { fmtDate, fyOf, inr } from '../../lib/format';
import { EXPENSE_CATEGORIES, ROLE_LABEL, type ExpenseStatus, type HostelExpense, type PaymentUse } from '../../lib/types';
import { MAIN_HOSTEL, PAYMENT_HEAD_SUGGESTIONS, SUGGESTED_PAYMENT_USE } from '../../lib/seed';
import { PAYMENT_USES, UsePicker, paymentSideNote, useTag } from '../../components/HeadUse';
import { PageHeader } from '../../layout/PageHeader';
import { DoubleEntry, EntryView } from '../../components/DoubleEntry';
import { AccountPicker } from '../../components/AccountPicker';
import { Button, Card, CardTitle, DataTable, Empty, Field, FilePick, Input, KeyValue, Modal, MoneyInput, Pill, Select, Stat, StatusPill, Tabs, Textarea, Timeline, cx, report, toast, type Column } from '../../ui';

// The Hostel accountant's Payments page (/hostel-accountant/payments). A hostel payment is kept as a HostelExpense
// underneath (s.expenses), its payment head is the `category` field and the hostel account it is paid from is `fund`.
// It goes like a college payment: entered here → verified by the Warden → approved by the Principal → paid here.
type Tab = 'all' | 'warden' | 'principal' | 'topay' | 'paid' | 'returned' | 'rejected';
const TAB_STATUS: Record<Exclude<Tab, 'all'>, ExpenseStatus> = { warden: 'Pending Verification', principal: 'Pending Principal Approval', topay: 'Approved', paid: 'Paid', returned: 'Returned', rejected: 'Rejected' };
const isTab = (x: string | null): x is Tab => x === 'all' || (!!x && x in TAB_STATUS);
const MODES = ['Cheque', 'NEFT', 'RTGS', 'UPI'] as const;

const blank = (fund: string): ExpenseInput => ({ fund, category: EXPENSE_CATEGORIES[0], description: '', amount: 0, contra: 0, vendor: '', document: undefined, remarks: '' });
/** Who sent the payment back (the Warden or the Principal) and what they wrote. */
function setback(e: HostelExpense): { by: string; remarks: string } | null {
  const h = [...e.history].reverse().find(x => (x.by === 'WARDEN' || x.by === 'PRINCIPAL') && /^(Returned|Rejected)/.test(x.action));
  return h ? { by: ROLE_LABEL[h.by], remarks: h.remarks ?? '' } : null;
}
const setbackLine = (e: HostelExpense) => { const x = setback(e); return x ? `${x.by}: ${x.remarks || 'no remarks were recorded'}` : ''; };

function PanelRow({ label, value, tone, big }: { label: string; value: string; tone?: 'amber' | 'rose'; big?: boolean }) {
  return (
    <div className="flex items-baseline gap-3 py-2">
      <span className={cx('text-[13.5px]', big ? 'font-semibold text-ink' : 'text-body')}>{label}</span>
      <span className={cx('num ml-auto whitespace-nowrap font-semibold', tone === 'amber' && 'text-amber-deep', tone === 'rose' && 'text-rose-deep', big ? 'font-display text-xl tracking-tight' : 'text-[15px]')}>{value}</span>
    </div>
  );
}

export default function Payments() {
  const s = useStore();
  const [params, setParams] = useSearchParams();

  const [tab, setTab] = useState<Tab>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>();
  // every hostel account with its balance; a payment is paid from one of them
  const accounts = useMemo(() => accountRows(s, 'HOSTEL'), [s]);
  const firstAccount = accounts[0]?.account.id ?? MAIN_HOSTEL;
  const [form, setForm] = useState<ExpenseInput>(() => blank(firstAccount));
  const [detailId, setDetailId] = useState<string | null>(null);
  // Payment heads: the Hostel accountant can add as many as the hostel needs.
  const [headOpen, setHeadOpen] = useState(false);
  const [headName, setHeadName] = useState('');
  const [headUse, setHeadUse] = useState<PaymentUse | ''>('');
  const addHead = () => {
    const name = headName.trim();
    if (!report(s.addPaymentHead(name, 'HOSTEL', headUse || undefined), `${name} added. You can add as many payment heads as you need.`)) return;
    setHeadName('');
    setHeadUse('');
    if (formOpen) { setForm(f => ({ ...f, category: name })); setHeadOpen(false); }
  };

  // the figures at the top are all hostel accounts together; the form works on the account chosen in it
  const f = useMemo(() => accountsTotal(accounts), [accounts]);
  const paidFrom = form.fund ?? firstAccount;
  // a refund of money held for others, or an advance to staff, is not a hostel expense
  const formUse = paymentUse(s, 'HOSTEL', form.category);
  const formHeld = formUse === 'release' ? heldLeft(s, paidFrom, { expenseId: editId }) : 0;
  const from = useMemo(() => fundSummary(s, paidFrom), [s, paidFrom]);
  const fromName = accountLabel(s, paidFrom);
  const all = useMemo(() => s.expenses.slice().reverse(), [s.expenses]);
  const count = (st: ExpenseStatus) => all.filter(e => e.status === st).length;
  const shown = useMemo(() => (tab === 'all' ? all : all.filter(e => e.status === TAB_STATUS[tab])), [all, tab]);
  const returned = all.filter(e => e.status === 'Returned');
  const toPay = all.filter(e => e.status === 'Approved');
  const paidThisFy = all.filter(e => e.status === 'Paid' && fyOf(e.payment?.date ?? e.date) === s.fy);
  const paidTotal = paidThisFy.reduce((a, e) => a + e.amount, 0);
  // paying an approved payment: how it was paid and the bank reference
  const [payId, setPayId] = useState<string | null>(null);
  const [pay, setPay] = useState<{ mode: string; ref: string }>({ mode: 'NEFT', ref: '' });
  const paying = payId ? s.expenses.find(e => e.id === payId) : undefined;
  const payingFrom = paying ? fundSummary(s, paying.fund) : null;
  const openPay = (e: HostelExpense) => { setDetailId(null); setPay({ mode: 'NEFT', ref: '' }); setPayId(e.id); };
  const doPay = () => {
    if (!paying) return;
    if (report(useStore.getState().payExpense(paying.id, pay), `${paying.expNo} paid and posted to ${accountLabel(s, paying.fund)}`)) setPayId(null);
  };

  const detail = detailId ? s.expenses.find(e => e.id === detailId) : undefined;
  const detailVoucher = detail ? s.journals.find(j => j.refType === 'Expense' && j.refId === detail.id) : undefined;
  const editing = editId ? s.expenses.find(e => e.id === editId) : undefined;

  const set = <K extends keyof ExpenseInput>(k: K, v: ExpenseInput[K]) => setForm(x => ({ ...x, [k]: v }));
  const openNew = (account?: string | null) => { setEditId(undefined); setForm(blank(accounts.find(a => a.account.id === account)?.account.id ?? firstAccount)); setFormOpen(true); };
  const openCorrect = (e: HostelExpense) => {
    setDetailId(null);
    setEditId(e.id);
    setForm({ fund: e.fund, category: e.category, description: e.description, amount: e.amount, contra: e.amount, vendor: e.vendor, document: e.document, remarks: e.remarks });
    setFormOpen(true);
  };

  // deep links: ?new=1 opens the form (with ?account=<id> it starts on that hostel account), ?tab=returned opens that tab
  useEffect(() => {
    const t = params.get('tab');
    const wantsNew = params.get('new') === '1';
    if (!wantsNew && !t) return;
    if (isTab(t)) setTab(t);
    if (wantsNew) openNew(params.get('account'));
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const free = from.available;
  const after = free - form.amount;
  const over = form.amount > 0 && after < 0;

  const save = () => {
    if (!Number.isInteger(form.amount)) { toast('Enter the amount in whole rupees.', 'error'); return; }
    if (!form.vendor.trim()) { toast('Enter the vendor or shop being paid.', 'error'); return; }
    const input: ExpenseInput = { ...form, fund: paidFrom, contra: form.amount, description: form.description.trim(), vendor: form.vendor.trim(), remarks: form.remarks.trim() };
    const res = useStore.getState().submitExpense(input, editId);
    if (report(res, editId ? 'Payment corrected and sent to the Warden again' : 'Payment sent to the Warden for verification')) { setFormOpen(false); setTab(t => (t === 'all' ? t : 'warden')); }
  };

  const columns: Column<HostelExpense>[] = [
    { key: 'expNo', header: 'Payment no', sort: e => e.expNo, render: e => <span className="num whitespace-nowrap font-semibold">{e.expNo}</span> },
    { key: 'date', header: 'Date', sort: e => e.date, render: e => <span className="whitespace-nowrap text-body">{fmtDate(e.date)}</span> },
    { key: 'account', header: 'Account', sort: e => accountLabel(s, e.fund), render: e => <span className="whitespace-nowrap text-body">{accountLabel(s, e.fund)}</span> },
    { key: 'category', header: 'Payment head', sort: e => e.category, render: e => e.category },
    { key: 'description', header: 'Description', render: e => (
      <span className="block min-w-[150px]">
        <span className="block font-medium">{e.description}</span>
        {(e.status === 'Returned' || e.status === 'Rejected') && setback(e) && <span className="block text-[12.5px] text-rose-deep">{setbackLine(e)}</span>}
      </span>
    ) },
    { key: 'vendor', header: 'Vendor', sort: e => e.vendor, render: e => <span className="whitespace-nowrap text-body">{e.vendor || '—'}</span> },
    { key: 'document', header: 'Document', sort: e => (e.document ? 0 : 1), render: e => e.document
      ? <span title={e.document} aria-label={`Attached: ${e.document}`} className="inline-grid h-7 w-7 place-items-center rounded-full bg-leaf-tint text-leaf"><Paperclip className="h-3.5 w-3.5" /></span>
      : <span className="text-[12.5px] text-mute">None</span> },
    { key: 'amount', header: 'Amount', align: 'right', sort: e => e.amount, render: e => <span className="font-semibold">{inr(e.amount)}</span> },
    { key: 'status', header: 'Status', sort: e => e.status, render: e => e.status === 'Approved'
      ? <Button size="sm" icon={<BadgeIndianRupee />} onClick={ev => { ev.stopPropagation(); openPay(e); }}>Pay</Button>
      : <StatusPill status={e.status} /> },
  ];

  return (
    <div>
      <PageHeader title="Payments" subtitle="Enter each hostel payment with its supporting document. The Warden verifies it, the Principal approves it, and you pay it. Only then is it posted to the hostel account it is paid from.">
        <Button variant="soft" className="!bg-white hover:!bg-brand-tint" icon={<Plus />} onClick={() => setHeadOpen(true)}>Add payment head</Button>
        <Button icon={<Plus />} onClick={() => openNew()}>New payment</Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="leaf" solid label="Balance" value={inr(f.balance)} sub={accounts.length === 1 ? `In ${accountLabel(s, firstAccount)} today` : `In ${accounts.length} hostel accounts today`} icon={<Wallet />} />
        <Stat tone="amber" label="Set aside" value={inr(f.pending)} sub={`${count('Pending Verification')} with the Warden · ${count('Pending Principal Approval')} with the Principal · ${toPay.length} to pay`} icon={<Hourglass />} />
        <Stat tone="leaf" label="Free to spend" value={inr(f.available)} sub="Balance − set aside" icon={<PiggyBank />} />
        <Stat tone="sky" label="Paid this year" value={inr(paidTotal)} sub={`${paidThisFy.length} ${paidThisFy.length === 1 ? 'payment' : 'payments'} posted · FY ${s.fy}`} icon={<CircleCheck />} />
      </div>

      {/* the rule, always in view */}
      <div className="mt-3 flex items-start gap-3 rounded-[26px] bg-sky-tint px-5 py-4">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-sky text-white"><ShieldCheck className="h-[17px] w-[17px]" /></span>
        <p className="min-w-0 self-center text-[14px] leading-snug text-ink">
          <span className="font-semibold">A payment is posted to the hostel account it is paid from only when you pay it, after the Warden has verified it and the Principal has approved it.</span>{' '}
          Until then the amount is set aside from the free balance of that account. Returned and rejected payments free the amount again, and rejected payments are never posted.
        </p>
      </div>

      {toPay.length > 0 && (
        <div className="mt-3 rounded-panel bg-leaf-tint p-6">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-leaf text-white"><BadgeIndianRupee className="h-[17px] w-[17px]" /></span>
            <div>
              <h3 className="text-[19px] font-semibold tracking-tight">Ready to pay</h3>
              <div className="text-[13.5px] text-body">Approved by the Principal. Pay each one and enter the bank reference</div>
            </div>
            <span className="ml-auto"><Pill tone="leaf">{toPay.length}</Pill></span>
          </div>
          <ul className={cx('grid grid-cols-1 gap-3', toPay.length > 1 && 'lg:grid-cols-2', toPay.length > 2 && '2xl:grid-cols-3')}>
            {toPay.map(e => (
              <li key={e.id} className="flex flex-col rounded-tile bg-white p-4">
                <div className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 text-[14.5px] font-semibold">{e.description}</span>
                  <span className="num text-[14.5px] font-semibold">{inr(e.amount)}</span>
                </div>
                <div className="mt-0.5 text-[12.5px] text-body">{e.expNo} · {accountLabel(s, e.fund)} · {e.category} · {e.vendor || 'no vendor'}</div>
                <div className="mt-auto flex flex-wrap gap-2 pt-3">
                  <Button size="sm" icon={<BadgeIndianRupee />} onClick={() => openPay(e)}>Pay</Button>
                  <Button size="sm" variant="soft" onClick={() => setDetailId(e.id)}>See history</Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {returned.length > 0 && (
        <div className="mt-3 rounded-panel bg-rose-tint p-6">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-rose text-white"><CornerUpLeft className="h-[17px] w-[17px]" /></span>
            <div>
              <h3 className="text-[19px] font-semibold tracking-tight">Returned to you</h3>
              <div className="text-[13.5px] text-body">Correct what the Warden or the Principal asked for and send it again</div>
            </div>
            <span className="ml-auto"><Pill tone="rose">{returned.length}</Pill></span>
          </div>
          <ul className={cx('grid grid-cols-1 gap-3', returned.length > 1 && 'lg:grid-cols-2', returned.length > 2 && '2xl:grid-cols-3')}>
            {returned.map(e => (
              <li key={e.id} className="flex flex-col rounded-tile bg-white p-4">
                <div className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 text-[14.5px] font-semibold">{e.description}</span>
                  <span className="num text-[14.5px] font-semibold">{inr(e.amount)}</span>
                </div>
                <div className="mt-0.5 text-[12.5px] text-body">{e.expNo} · {accountLabel(s, e.fund)} · {e.category} · {e.vendor || 'no vendor'} · {e.document ? 'document attached' : 'no document attached'}</div>
                <div className="mt-2.5 rounded-xl bg-rose-tint px-3 py-2 text-[13px]">
                  <span className="block text-[11.5px] font-bold uppercase tracking-wider text-rose-deep">{setback(e)?.by ?? 'Their'}'s remarks</span>
                  {setback(e)?.remarks || 'No remarks were recorded.'}
                </div>
                <div className="mt-auto flex flex-wrap gap-2 pt-3">
                  <Button size="sm" icon={<Send />} onClick={() => openCorrect(e)}>Correct and resubmit</Button>
                  <Button size="sm" variant="soft" onClick={() => setDetailId(e.id)}>See history</Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5">
        <Tabs<Tab> value={tab} onChange={setTab} tabs={[
          { id: 'all', label: 'All', count: all.length },
          { id: 'warden', label: 'With Warden', count: count('Pending Verification') },
          { id: 'principal', label: 'With Principal', count: count('Pending Principal Approval') },
          { id: 'topay', label: 'Ready to pay', count: count('Approved') },
          { id: 'paid', label: 'Paid', count: count('Paid') },
          { id: 'returned', label: 'Returned', count: count('Returned') },
          { id: 'rejected', label: 'Rejected', count: count('Rejected') },
        ]} />
      </div>
      <Card className="mt-3">
        <DataTable
          key={tab}
          rows={shown}
          columns={columns}
          rowKey={e => e.id}
          pageSize={8}
          placeholder="Search payment, account, head or vendor"
          search={e => `${e.expNo} ${accountLabel(s, e.fund)} ${e.category} ${e.description} ${e.vendor} ${e.status} ${e.document ?? ''}`}
          onRowClick={e => setDetailId(e.id)}
          empty={all.length === 0
            ? <Empty icon={<ReceiptIndianRupee />} title="No payments entered yet" body="Enter the first hostel payment with its supporting document. The Warden verifies it and the Principal approves it before you pay it."><Button icon={<Plus />} onClick={() => openNew()}>New payment</Button></Empty>
            : shown.length > 0
              ? <Empty icon={<ReceiptIndianRupee />} title="No payment matches" body="Try a different payment number, account, payment head or vendor." />
              : <Empty icon={<ReceiptIndianRupee />} title="No payments here" body={tab === 'returned' ? 'Nothing has been sent back for correction.' : tab === 'warden' ? 'Nothing is waiting for the Warden.' : tab === 'principal' ? 'Nothing is waiting for the Principal.' : tab === 'topay' ? 'Payments appear here once the Principal approves them.' : tab === 'rejected' ? 'No payment has been rejected.' : 'Payments appear here once you pay them.'} />}
        />
      </Card>

      {/* how it works */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {([
          ['You enter it', 'The amount is set aside from the free balance. Nothing is posted yet.', 'bg-white'],
          ['The Warden verifies', 'Checks the head, amount and document; returns it to you if something is wrong.', 'bg-sky-tint'],
          ['The Principal approves', 'Approve, return for correction, or reject, with remarks.', 'bg-amber-tint'],
          ['You pay it', 'Only now is it posted to its hostel account and the balance reduced.', 'bg-leaf-tint'],
        ] as const).map(([head, body, tint], i) => (
          <div key={head} className={cx('flex gap-3 rounded-[26px] p-[18px]', tint)}>
            <span className="num grid h-7 w-7 flex-none place-items-center rounded-full bg-ink text-[12.5px] font-bold text-white">{i + 1}</span>
            <span className="text-[13.5px] leading-snug text-body"><span className="block font-display text-[15px] font-semibold text-ink">{head}</span>{body}</span>
          </div>
        ))}
      </div>

      {/* submit or correct */}
      <Modal wide open={formOpen} onClose={() => setFormOpen(false)}
        title={editId ? 'Correct and resubmit payment' : 'New payment'}
        note={editId ? `${editing?.expNo ?? ''} · goes back to the Warden for verification` : 'Goes to the Warden for verification, then to the Principal. You pay it once approved.'}
        footer={<>
          <Button variant="soft" onClick={() => setFormOpen(false)}>Cancel</Button>
          <Button icon={<Send />} disabled={over || !(form.amount > 0) || !form.description.trim()} onClick={save}>{editId ? 'Resubmit to the Warden' : 'Send to the Warden'}</Button>
        </>}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            {editing && setback(editing) && (
              <div className="rounded-2xl bg-rose-tint px-4 py-3 text-[13.5px]">
                <span className="block text-[11.5px] font-bold uppercase tracking-wider text-rose-deep">{setback(editing)!.by}'s remarks</span>
                {setback(editing)!.remarks || 'No remarks were recorded.'}
              </div>
            )}
            <Field label="Paid from" hint={accountNote(s, paidFrom) || 'The hostel account this payment is made from.'}>
              <AccountPicker label="Paid from" desks={['HOSTEL']} value={paidFrom} onChange={id => set('fund', id)} />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Payment date" hint={editing ? 'The original date is kept.' : 'Payments are always dated today.'}>
                <Input readOnly tabIndex={-1} value={fmtDate(editing?.date ?? s.today)} className="cursor-default !text-body focus:!bg-ground focus:!ring-0" />
              </Field>
              <Field label="Payment head">
                <Select value={form.category} onChange={e => set('category', e.target.value)}>
                  {(s.expenseHeads.includes(form.category) ? s.expenseHeads : [form.category, ...s.expenseHeads]).map(c => { const tag = useTag(paymentUse(s, 'HOSTEL', c)); return <option key={c} value={c}>{tag ? `${c} (${tag})` : c}</option>; })}
                </Select>
                <button type="button" onClick={() => setHeadOpen(true)} className="mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand hover:underline"><Plus className="h-3.5 w-3.5" />Add a payment head</button>
              </Field>
            </div>
            <Field label="Description"><Input value={form.description} onChange={e => set('description', e.target.value)} placeholder="What was bought or paid for" /></Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Amount"><MoneyInput value={form.amount} onChange={n => set('amount', n)} /></Field>
              <Field label="Vendor"><Input value={form.vendor} onChange={e => set('vendor', e.target.value)} placeholder="Shop or supplier name" /></Field>
            </div>
            {formUse === 'release' && <div className="rounded-2xl bg-brand-tint px-3.5 py-2.5 text-[13px] font-semibold text-brand">{formHeld > 0 ? `${inr(formHeld)} is held for others in ${fromName} and can be refunded.` : `${fromName} holds no money for others, so nothing can be refunded from it under this head.`}</div>}
            <DoubleEntry what="payment" amount={form.amount}
              debit={{ account: `${form.category} · ${accountName(s, expenseDebit(s, { fund: paidFrom, category: form.category }))}`, note: paymentSideNote(formUse) }}
              credit={{ account: fromName, note: 'Money goes out of this account' }} />
            <div>
              <span className="mb-1.5 block text-[13px] font-semibold text-body">Supporting document</span>
              <FilePick value={form.document} onChange={name => set('document', name)} label="Attach the invoice or receipt for this payment" />
              {!form.document && <span className="mt-1 block text-xs text-mute">Nothing is attached yet. You can still send it, but the Warden and the Principal expect a document with every payment.</span>}
            </div>
            <Field label="Remarks" hint="Anything the Warden and the Principal should know.">
              <Textarea value={form.remarks} onChange={e => set('remarks', e.target.value)} placeholder="Optional" />
            </Field>
          </div>

          <div className="lg:col-span-5">
            <div className={cx('rounded-tile p-5 transition-colors', over ? 'bg-rose-tint' : 'bg-leaf-tint')}>
              <div className="font-display text-[15.5px] font-semibold">{fromName} right now</div>
              <div className="mt-2">
                <PanelRow label="Balance" value={inr(from.balance)} />
                <PanelRow label="Already set aside" value={`− ${inr(from.pending)}`} tone="amber" />
                <div className="my-1 h-0.5 rounded-full bg-white" />
                <PanelRow label="Free to spend" value={inr(free)} />
                <PanelRow label="This payment" value={`− ${inr(form.amount)}`} />
              </div>
              <div className="mt-2 rounded-2xl bg-white px-4 py-3">
                <PanelRow big label="Free after this payment" value={inr(after)} tone={over ? 'rose' : undefined} />
              </div>
              <p className={cx('mt-3 text-[13px] leading-snug', over ? 'font-medium text-rose-deep' : 'text-body')}>
                {over
                  ? `This is ${inr(-after)} more than what is free in ${fromName}. Reduce the amount, pay from another hostel account, or wait for the payments already on their way to be decided.`
                  : 'Money already set aside cannot be spent again. This amount is set aside as soon as you send it and leaves the account only when you pay it.'}
              </p>
            </div>
          </div>
        </div>
      </Modal>

      {/* add a payment head: suggested names, or their own */}
      <Modal open={headOpen} onClose={() => setHeadOpen(false)} title="Add payment head" note="For the hostel accounts. Add as many heads as you need: each one gets its own line in the receipts and payments account."
        footer={<><Button variant="soft" onClick={() => setHeadOpen(false)}>Done</Button><Button icon={<Plus />} disabled={!headName.trim()} onClick={addHead}>Add head</Button></>}>
        <div className="text-[13px] font-semibold">Pick a common head, or type your own below</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {PAYMENT_HEAD_SUGGESTIONS.filter(x => !s.expenseHeads.some(h => h.toLowerCase() === x.toLowerCase())).map(x => (
            <button key={x} type="button" onClick={() => { setHeadName(x); setHeadUse(SUGGESTED_PAYMENT_USE[x] ?? ''); }} className={cx('rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition', headName === x ? 'bg-brand text-white' : 'bg-brand-tint text-brand hover:bg-[#DCD7FA]')}>{x}</button>
          ))}
        </div>
        <Field label="Name of the payment head" className="mt-4">
          <Input autoFocus value={headName} onChange={e => setHeadName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && headName.trim()) addHead(); }} placeholder="For example, Staff wages" />
        </Field>
        <UsePicker label="What is paid under it" options={PAYMENT_USES} value={headUse} onChange={setHeadUse} />
        <div className="mt-4 text-[12.5px] font-semibold text-body">{s.expenseHeads.length} heads so far</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">{s.expenseHeads.map(h => { const tag = useTag(paymentUse(s, 'HOSTEL', h)); return <Pill key={h} tone={tag ? 'brand' : 'neutral'}>{tag ? `${h} · ${tag}` : h}</Pill>; })}</div>
      </Modal>

      {/* pay an approved payment */}
      <Modal open={!!paying} onClose={() => setPayId(null)} title="Pay hostel payment" note={paying ? `${paying.expNo} · ${paying.description} · approved by the Principal` : undefined}
        footer={paying && <>
          <Button variant="soft" onClick={() => setPayId(null)}>Cancel</Button>
          <Button icon={<BadgeIndianRupee />} disabled={!pay.ref.trim() || (payingFrom?.balance ?? 0) < paying.amount} onClick={doPay}>Pay {inr(paying.amount)}</Button>
        </>}>
        {paying && payingFrom && (
          <div className="space-y-4">
            <KeyValue items={[
              ['Paid from', accountLabel(s, paying.fund)],
              ['Paid to', paying.vendor || '—'],
              ['Payment head', paying.category],
              ['Amount', <span className="num font-semibold">{inr(paying.amount)}</span>],
              ['Balance in the account', <span className={cx('num', payingFrom.balance < paying.amount && 'font-semibold text-rose-deep')}>{inr(payingFrom.balance)}</span>],
            ]} />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Paid by">
                <Select value={pay.mode} onChange={e => setPay(p => ({ ...p, mode: e.target.value }))}>{MODES.map(m => <option key={m} value={m}>{m}</option>)}</Select>
              </Field>
              <Field label={pay.mode === 'Cheque' ? 'Cheque number' : 'Bank transaction reference'}>
                <Input autoFocus value={pay.ref} onChange={e => setPay(p => ({ ...p, ref: e.target.value }))} placeholder={pay.mode === 'Cheque' ? 'For example 281044' : 'For example UTR or transaction number'} />
              </Field>
            </div>
            <EntryView amount={paying.amount} state="Posted when you pay"
              debit={{ account: `${paying.category} · ${accountName(s, expenseDebit(s, paying))}`, note: paymentSideNote(paymentUse(s, 'HOSTEL', paying.category)) }}
              credit={{ account: accountLabel(s, paying.fund), note: 'Money goes out of this account' }} />
          </div>
        )}
      </Modal>

      {/* detail */}
      <Modal wide open={!!detail} onClose={() => setDetailId(null)} title={detail?.description ?? ''} note={detail ? `${detail.expNo} · ${detail.category} · paid from ${accountLabel(s, detail.fund)}` : undefined}
        footer={detail && <>
          <Button variant="soft" onClick={() => setDetailId(null)}>Close</Button>
          {detail.status === 'Returned' && <Button icon={<Send />} onClick={() => openCorrect(detail)}>Correct and resubmit</Button>}
          {detail.status === 'Approved' && <Button icon={<BadgeIndianRupee />} onClick={() => openPay(detail)}>Pay</Button>}
        </>}>
        {detail && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              {(detail.status === 'Pending Verification' || detail.status === 'Pending Principal Approval') && (
                <div className="flex gap-3 rounded-2xl bg-amber-tint px-4 py-3.5 text-[13.5px]">
                  <Hourglass className="mt-0.5 h-4 w-4 flex-none text-amber-deep" />
                  <span><span className="block font-semibold text-amber-deep">{detail.status === 'Pending Verification' ? 'With the Warden for verification' : 'Verified · with the Principal for approval'}</span>Not posted yet. {inr(detail.amount)} is set aside from the free balance of {accountLabel(s, detail.fund)} until it is paid or sent back.</span>
                </div>
              )}
              {detail.status === 'Approved' && (
                <div className="flex gap-3 rounded-2xl bg-leaf-tint px-4 py-3.5 text-[13.5px]">
                  <BadgeIndianRupee className="mt-0.5 h-4 w-4 flex-none text-leaf" />
                  <span><span className="block font-semibold text-leaf">Approved · ready to pay</span>Pay it and enter the bank reference. It is posted to {accountLabel(s, detail.fund)} when you pay it.</span>
                </div>
              )}
              {detail.status === 'Paid' && (
                <div className="flex gap-3 rounded-2xl bg-leaf-tint px-4 py-3.5 text-[13.5px]">
                  <CircleCheck className="mt-0.5 h-4 w-4 flex-none text-leaf" />
                  <span><span className="block font-semibold text-leaf">Paid and posted to {accountLabel(s, detail.fund)}</span>{detail.payment ? <>Voucher <span className="num font-semibold">{detail.payment.voucherNo}</span> on {fmtDate(detail.payment.date)} · {detail.payment.mode} · {detail.payment.ref}.</> : detailVoucher ? <>Voucher <span className="num font-semibold">{detailVoucher.voucherNo}</span> on {fmtDate(detailVoucher.date)}.</> : null}</span>
                </div>
              )}
              {detail.status === 'Returned' && (
                <div className="flex gap-3 rounded-2xl bg-rose-tint px-4 py-3.5 text-[13.5px]">
                  <CornerUpLeft className="mt-0.5 h-4 w-4 flex-none text-rose-deep" />
                  <span><span className="block font-semibold text-rose-deep">Returned for correction{setback(detail) ? ` by the ${setback(detail)!.by}` : ''} · not posted</span>{setback(detail)?.remarks || 'No remarks were recorded.'}</span>
                </div>
              )}
              {detail.status === 'Rejected' && (
                <div className="flex gap-3 rounded-2xl bg-rose-tint px-4 py-3.5 text-[13.5px]">
                  <X className="mt-0.5 h-4 w-4 flex-none text-rose-deep" />
                  <span><span className="block font-semibold text-rose-deep">Rejected{setback(detail) ? ` by the ${setback(detail)!.by}` : ''} · never posted</span>{setback(detail)?.remarks || 'No remarks were recorded.'}</span>
                </div>
              )}
              <div className="rounded-tile bg-ground p-5">
                <div className="mb-4 flex items-center gap-3">
                  <div>
                    <div className="text-xs font-semibold text-mute">Amount</div>
                    <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(detail.amount)}</div>
                  </div>
                  <span className="ml-auto"><StatusPill status={detail.status} /></span>
                </div>
                <KeyValue items={[
                  ['Payment no', <span className="num">{detail.expNo}</span>],
                  ['Payment date', fmtDate(detail.date)],
                  ['Paid from', accountLabel(s, detail.fund)],
                  ['Payment head', detail.category],
                  ['Vendor', detail.vendor || '—'],
                  ['Supporting document', detail.document ? <span className="inline-flex items-center gap-1.5"><Paperclip className="h-3.5 w-3.5 text-body" />{detail.document}</span> : <span className="text-mute">Not attached</span>],
                  ['Your remarks', detail.remarks || '—'],
                ]} />
              </div>
              {detail.status !== 'Rejected' && <EntryView amount={detail.amount} state={detail.status === 'Paid' ? 'In the ledger' : detail.status === 'Returned' ? 'Not in the ledger' : 'Reaches the ledger when you pay it'}
                debit={{ account: `${detail.category} · ${accountName(s, expenseDebit(s, detail))}`, note: paymentSideNote(paymentUse(s, 'HOSTEL', detail.category)) }}
                credit={{ account: accountLabel(s, detail.fund), note: 'Money goes out of this account' }} />}
            </div>
            <div className="lg:col-span-5">
              <div className="mb-3 font-display text-[15.5px] font-semibold">History</div>
              <Timeline events={detail.history} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
