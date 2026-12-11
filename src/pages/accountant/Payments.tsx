// Payments: the one page where the Assistant does everything about a college payment.
// A payment is made from one of the college's accounts. From the Block Grant account it is entered against an
// approved budget head; from any other account it is entered under a payment head and is limited by what is
// free in that account. Either way it goes with its supporting document to the Superintendent for verification,
// is corrected when it comes back, is approved by the Principal and is then paid here.
// Paying is the moment it is posted to the ledger and its payment voucher is issued.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BadgeIndianRupee, Check, CircleCheck, ClipboardCheck, CornerUpLeft, Download, FilePen, FilePlus2, FileText, Hourglass, Info, Paperclip, Pencil, Plus, ReceiptText, Send, TriangleAlert, Wallet } from 'lucide-react';
import { nextPaymentNo, useStore, type BillInput, type State } from '../../lib/store';
import { ROLE_LABEL, ROLE_PERSON, type Bill, type BillStatus, type BudgetHead, type Fund, type HistoryEvent, type PaymentUse, type Role } from '../../lib/types';
import { ACC, BLOCK_GRANT, COLLEGE_PAYMENT_HEAD_SUGGESTIONS, HEAD_GROUPS, SUGGESTED_PAYMENT_USE } from '../../lib/seed';
import { accountLabel, accountName, accountsOf, bankOf, billDebit, fundSummary, headRow, heldLeft, isBudgeted, orderLeft, paymentUse, purchasePaid, vendorName, type FundSummary, type HeadRow } from '../../lib/selectors';
import { MONTHS, daysBetween, downloadCsv, fmtDate, fyMonthIndex, inr, inrShort } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { DoubleEntry } from '../../components/DoubleEntry';
import { PAYMENT_USES, UsePicker, paymentSideNote, useTag } from '../../components/HeadUse';
import { AccountPicker } from '../../components/AccountPicker';
import { Button, Card, Combo, DataTable, Empty, Field, FilePick, Input, KeyValue, Modal, MoneyInput, Pill, Select, Stat, StatusPill, Tabs, Textarea, Timeline, cx, report, toast, type Column } from '../../ui';
import { Logo } from '../../components/Logo';

// The tab ids are also the values of the ?tab= parameter that dashboards and notifications link to.
type TabId = 'all' | 'draft' | 'verification' | 'principal' | 'approved' | 'paid' | 'returned' | 'rejected';
const TABS: { id: TabId; label: string; status?: BillStatus }[] = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft', status: 'Draft' },
  { id: 'verification', label: 'With Superintendent', status: 'Pending Verification' },
  { id: 'principal', label: 'With Principal', status: 'Pending Principal Approval' },
  { id: 'approved', label: 'Ready to pay', status: 'Approved' },
  { id: 'paid', label: 'Paid', status: 'Paid' },
  { id: 'returned', label: 'Returned', status: 'Returned' },
  { id: 'rejected', label: 'Rejected', status: 'Rejected' },
];
const STATUSES: BillStatus[] = ['Draft', 'Pending Verification', 'Pending Principal Approval', 'Approved', 'Returned', 'Rejected', 'Paid'];
const isTab = (v: string | null): v is TabId => TABS.some(t => t.id === v);

const MODES = ['Cheque', 'NEFT', 'RTGS', 'UPI'] as const;
const REF_HINT: Record<string, string> = {
  NEFT: 'UTR number from the transfer confirmation.',
  RTGS: 'UTR number from the transfer confirmation.',
  Cheque: 'Cheque number as issued to the vendor.',
  UPI: 'UPI transaction ID from the confirmation.',
};

const blank = (today: string, fund: Fund = BLOCK_GRANT): BillInput => ({ fund, category: '', date: today, headId: '', subhead: '', vendor: '', invoiceNo: '', description: '', amount: 0, contra: 0, tax: 0, document: undefined, remarks: '' });
/** A head whose only subhead is 'General' has nothing to choose or show under it. */
const onlyGeneral = (h?: BudgetHead) => !!h && h.subheads.length === 1 && h.subheads[0] === 'General';
/** The head a payment sits on: its budget head (Block Grant account) or its payment head (any other account). */
function headText(s: State, b: Bill): string {
  const h = s.heads.find(x => x.id === b.headId);
  return h ? `${h.code} · ${h.name}` : b.category || 'Not chosen';
}
const headLabel = (b: Bill) => (isBudgeted(b.fund) ? 'Budget head' : 'Payment head');
/** The subhead worth showing: nothing for a payment head, and nothing when the budget head only has 'General'. */
function subheadText(s: State, b: Bill): string {
  const h = s.heads.find(x => x.id === b.headId);
  return h && b.subhead && !onlyGeneral(h) ? b.subhead : '';
}
const headAndSub = (s: State, b: Bill) => { const sub = subheadText(s, b); return sub ? `${headText(s, b)} · ${sub}` : headText(s, b); };
const editable = (b: Bill) => b.status === 'Draft' || b.status === 'Returned';
/** GST slabs a payment can carry. The amount includes the tax, so tax = amount × rate ÷ (100 + rate). */
const GST_RATES = [0, 5, 12, 18, 28];
const taxOf = (amount: number, rate: number) => Math.round((amount * rate) / (100 + rate));
/** The slab a saved payment was most likely entered at, so reopening it does not change its tax. */
const rateOf = (amount: number, tax: number) => (amount > 0 ? GST_RATES.reduce((best, r) => (Math.abs(taxOf(amount, r) - tax) < Math.abs(taxOf(amount, best) - tax) ? r : best), 18) : 18);
/** The remarks of the desk that last sent the payment back or turned it down. */
const lastSetback = (b: Bill): HistoryEvent | undefined => [...b.history].reverse().find(h => /Returned|Rejected/.test(h.action));
const approvedOn = (b: Bill) => [...b.history].reverse().find(h => h.action === 'Approved')?.at ?? b.date;
const sumOf = (list: Bill[]) => list.reduce((a, b) => a + b.amount, 0);
const many = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`;

const ReadOnly = ({ children }: { children: ReactNode }) => <div className="rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-body">{children}</div>;
function Labelled({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div className={className}><div className="mb-1.5 text-[13px] font-semibold text-body">{label}</div>{children}</div>;
}

/** Remarks from the desk that returned or rejected the payment, shown where they cannot be missed. */
function SetbackNote({ bill }: { bill: Bill }) {
  const e = lastSetback(bill);
  if (!e || (bill.status !== 'Returned' && bill.status !== 'Rejected')) return null;
  return (
    <div className="flex items-start gap-3 rounded-tile bg-rose-tint p-4">
      <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-rose text-white"><CornerUpLeft className="h-[17px] w-[17px]" /></span>
      <div className="min-w-0">
        <div className="text-[12.5px] font-bold uppercase tracking-wider text-rose-deep">{bill.status === 'Returned' ? 'Returned for correction' : 'Rejected'} by the {ROLE_LABEL[e.by]} · {fmtDate(e.at)}</div>
        <div className="mt-1 text-[15px] font-medium leading-snug text-ink">{e.remarks ?? 'No remarks were given.'}</div>
      </div>
    </div>
  );
}

/** Live budget position of the chosen head, and what this payment would leave. */
function BudgetPanel({ row, amount }: { row: HeadRow | null; amount: number }) {
  if (!row) {
    return (
      <div className="rounded-tile bg-brand-tint p-5">
        <div className="font-display text-[17px] font-semibold">Budget position</div>
        <p className="mt-2 text-[13.5px] leading-relaxed text-body">Choose a budget head to see what has been allocated, what is already paid or committed, and what this payment will leave.</p>
      </div>
    );
  }
  const over = amount > row.available;
  const after = row.available - amount;
  const w = (n: number) => `${row.allocated > 0 ? Math.max(0, (n / row.allocated) * 100) : 0}%`;
  const lines: [string, number, string][] = [
    ['Total allocated', row.allocated, 'bg-white'],
    ['Total paid', row.paid, 'bg-leaf'],
    ['Pending commitments', row.committed, 'bg-amber'],
  ];
  return (
    <div className={cx('rounded-tile p-5 transition-colors', over ? 'bg-rose-tint' : 'bg-brand-tint')}>
      <div className="text-[12px] font-bold uppercase tracking-wider text-body">Budget position</div>
      <div className="mt-0.5 font-display text-[18px] font-semibold leading-tight">{row.code ? `${row.code} · ` : ''}{row.name}</div>

      <div className="mt-4 flex h-3.5 overflow-hidden rounded-full bg-white">
        <div className="h-full bg-leaf" style={{ width: w(row.paid) }} />
        <div className="h-full bg-amber" style={{ width: w(row.committed) }} />
        <div className={cx('h-full transition-all', over ? 'bg-rose' : 'bg-brand')} style={{ width: w(amount) }} />
      </div>

      <dl className="mt-4 grid gap-2.5 text-[13.5px]">
        {lines.map(([k, v, dot]) => (
          <div key={k} className="flex items-center gap-2">
            <i className={cx('h-2.5 w-2.5 flex-none rounded-full', dot)} />
            <dt className="text-body">{k}</dt>
            <dd className="num ml-auto font-semibold">{inr(v)}</dd>
          </div>
        ))}
        <div className="flex items-center gap-2 pt-1">
          <i className="h-2.5 w-2.5 flex-none rounded-full bg-transparent" />
          <dt className="font-semibold text-ink">Available now</dt>
          <dd className="num ml-auto font-display text-[16px] font-semibold">{inr(row.available)}</dd>
        </div>
        <div className="flex items-center gap-2">
          <i className={cx('h-2.5 w-2.5 flex-none rounded-full', over ? 'bg-rose' : 'bg-brand')} />
          <dt className="text-body">This payment</dt>
          <dd className="num ml-auto font-semibold">{amount > 0 ? `− ${inr(amount)}` : inr(0)}</dd>
        </div>
      </dl>

      <div className={cx('mt-4 rounded-[20px] p-4 text-white transition-colors', over ? 'bg-rose' : 'bg-brand')}>
        <div className="text-[12.5px] font-semibold opacity-90">Will remain after this payment</div>
        <div className="num mt-1 font-display text-[24px] font-semibold leading-tight tracking-tight">{inr(after)}</div>
      </div>
      {over && (
        <div className="mt-3 flex items-start gap-2 text-[13px] font-medium leading-snug text-rose-deep">
          <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
          <span>This is {inr(amount - row.available)} more than what is available under {row.name}. It will not be accepted until the amount is reduced or a revised budget is approved.</span>
        </div>
      )}
    </div>
  );
}

/** What an account other than the Block Grant can bear: its balance, what is already waiting to be paid, and what this payment would leave. */
function AccountPanel({ name, f, amount }: { name: string; f: FundSummary; amount: number }) {
  const over = amount > f.available;
  const after = f.available - amount;
  const w = (n: number) => `${f.balance > 0 ? Math.max(0, Math.min(100, (n / f.balance) * 100)) : 0}%`;
  return (
    <div className={cx('rounded-tile p-5 transition-colors', over ? 'bg-rose-tint' : 'bg-brand-tint')}>
      <div className="text-[12px] font-bold uppercase tracking-wider text-body">Account position</div>
      <div className="mt-0.5 font-display text-[18px] font-semibold leading-tight">{name}</div>

      <div className="mt-4 flex h-3.5 overflow-hidden rounded-full bg-white">
        <div className="h-full bg-amber" style={{ width: w(f.pending) }} />
        <div className={cx('h-full transition-all', over ? 'bg-rose' : 'bg-brand')} style={{ width: w(amount) }} />
      </div>

      <dl className="mt-4 grid gap-2.5 text-[13.5px]">
        <div className="flex items-center gap-2">
          <i className="h-2.5 w-2.5 flex-none rounded-full bg-white" />
          <dt className="text-body">Balance</dt>
          <dd className="num ml-auto font-semibold">{inr(f.balance)}</dd>
        </div>
        <div className="flex items-center gap-2">
          <i className="h-2.5 w-2.5 flex-none rounded-full bg-amber" />
          <dt className="text-body">Already waiting to be paid</dt>
          <dd className="num ml-auto font-semibold">{inr(f.pending)}</dd>
        </div>
        <div className="flex items-center gap-2 pt-1">
          <i className="h-2.5 w-2.5 flex-none rounded-full bg-transparent" />
          <dt className="font-semibold text-ink">Free to spend</dt>
          <dd className="num ml-auto font-display text-[16px] font-semibold">{inr(f.available)}</dd>
        </div>
        <div className="flex items-center gap-2">
          <i className={cx('h-2.5 w-2.5 flex-none rounded-full', over ? 'bg-rose' : 'bg-brand')} />
          <dt className="text-body">This payment</dt>
          <dd className="num ml-auto font-semibold">{amount > 0 ? `− ${inr(amount)}` : inr(0)}</dd>
        </div>
      </dl>

      <div className={cx('mt-4 rounded-[20px] p-4 text-white transition-colors', over ? 'bg-rose' : 'bg-brand')}>
        <div className="text-[12.5px] font-semibold opacity-90">Free after this payment</div>
        <div className="num mt-1 font-display text-[24px] font-semibold leading-tight tracking-tight">{inr(after)}</div>
      </div>
      {over && (
        <div className="mt-3 flex items-start gap-2 text-[13px] font-medium leading-snug text-rose-deep">
          <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
          <span>This is {inr(amount - f.available)} more than what is free in {name}. It will not be accepted until the amount is reduced or more money is received into this account.</span>
        </div>
      )}
    </div>
  );
}

/** The supporting document as a line with a paperclip, or a quiet reminder when nothing is attached. */
function DocumentLine({ name, missing }: { name?: string; missing: string }) {
  return (
    <div className={cx('flex items-center gap-3 rounded-2xl bg-ground px-4 py-3 text-[14px]', !name && 'text-body')}>
      <Paperclip className="h-4 w-4 flex-none" />
      <span className={cx('min-w-0', name ? 'truncate font-medium' : 'leading-snug')}>{name ?? missing}</span>
    </div>
  );
}

// Amount in words, Indian numbering (lakh and crore).
const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const below100 = (n: number) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''));
const below1000 = (n: number) => (n >= 100 ? `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${below100(n % 100)}` : ''}` : below100(n));
function inWords(amount: number): string {
  let n = Math.round(Math.abs(amount));
  if (n === 0) return 'zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${inWords(crore)} crore`);
  if (lakh) parts.push(`${below100(lakh)} lakh`);
  if (thousand) parts.push(`${below100(thousand)} thousand`);
  if (n) parts.push(below1000(n));
  return parts.join(' ');
}
const rupeesInWords = (amount: number) => `Rupees ${inWords(amount)} only`;

/** Debit and credit lines of a payment, read from the posted journal (or as they will be posted when it is paid). */
function entryLines(s: State, bill: Bill): { side: 'Dr' | 'Cr'; account: string; code: string; amount: number }[] {
  const j = s.journals.find(x => x.refType === 'Payment' && x.refId === bill.id);
  // Payments from accounts other than the Block Grant all go to one ledger account, so the line is named after the payment head.
  const named = (code: string) => (code === ACC.OTHER_PAYMENTS && bill.category ? bill.category : accountName(s, code));
  if (j) return j.lines.map(l => ({ side: l.debit > 0 ? 'Dr' as const : 'Cr' as const, account: named(l.account), code: l.account, amount: l.debit || l.credit }));
  // an expense, money held for others going back out, or an advance to staff (the golden rules)
  const exp = billDebit(s, bill);
  return [
    { side: 'Dr', account: named(exp), code: exp, amount: bill.amount },
    { side: 'Cr', account: accountLabel(s, bill.fund), code: bankOf(s, bill.fund), amount: bill.amount },
  ];
}

function EntryTable({ s, bill }: { s: State; bill: Bill }) {
  const lines = entryLines(s, bill);
  return (
    <div className="grid gap-1 text-[14px]">
      <div className="grid grid-cols-[34px_minmax(0,1fr)_110px_110px] gap-2 px-1 text-[11.5px] font-bold uppercase tracking-wider text-mute">
        <span /><span>Account</span><span className="text-right">Debit</span><span className="text-right">Credit</span>
      </div>
      {lines.map((l, i) => (
        <div key={i} className="grid grid-cols-[34px_minmax(0,1fr)_110px_110px] items-center gap-2 px-1 py-1">
          <span className={cx('rounded-md px-1.5 py-0.5 text-center text-[11px] font-bold', l.side === 'Dr' ? 'bg-brand-tint text-brand' : 'bg-leaf-tint text-leaf')}>{l.side}</span>
          <span className={cx('min-w-0 truncate', l.side === 'Cr' && 'pl-4')}>{l.account}<span className="ml-2 text-[12px] text-mute">{l.code}</span></span>
          <span className="num text-right font-semibold">{l.side === 'Dr' ? inr(l.amount) : ''}</span>
          <span className="num text-right font-semibold">{l.side === 'Cr' ? inr(l.amount) : ''}</span>
        </div>
      ))}
    </div>
  );
}

/** The payment voucher as it would be filed: who was paid, for what, from which account and head, and the ledger entry. */
function Voucher({ s, bill }: { s: State; bill: Bill }) {
  const p = bill.payment;
  if (!p) return null;
  const who = (role: Role, test: RegExp) => bill.history.find(h => h.by === role && test.test(h.action));
  const signs: [string, Role, string | undefined][] = [
    ['Verified by', 'SUPERINTENDENT', who('SUPERINTENDENT', /Verified/)?.at],
    ['Approved by', 'PRINCIPAL', who('PRINCIPAL', /Approved/)?.at],
    ['Paid by', 'ACCOUNTANT', p.date],
  ];
  return (
    <div className="rounded-tile bg-ground p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid h-14 w-14 flex-none place-items-center rounded-[15px] bg-white p-1"><Logo className="h-full" /></span>
        <div className="min-w-0">
          <div className="font-display text-[16px] font-semibold leading-tight">Thanthai Periyar Government Institute of Technology</div>
          <div className="text-[12.5px] text-body">Payment voucher · {accountLabel(s, bill.fund)} · FY {bill.fy}</div>
        </div>
        <div className="ml-auto text-right">
          <div className="num font-display text-[20px] font-semibold leading-tight tracking-tight">{p.voucherNo}</div>
          <div className="text-[12.5px] text-body">{fmtDate(p.date)}</div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="rounded-[20px] bg-white p-4">
          <div className="text-xs font-semibold text-mute">Paid to</div>
          <div className="mt-0.5 font-display text-[17px] font-semibold leading-snug">{bill.vendor}</div>
          <div className="mt-3 text-xs font-semibold text-mute">Towards</div>
          <div className="mt-0.5 text-[14.5px] leading-snug">{bill.description}</div>
        </div>
        <div className="flex flex-col rounded-[20px] bg-leaf p-4 text-white">
          <div className="flex items-center gap-2 text-[12.5px] font-semibold opacity-90"><CircleCheck className="h-4 w-4" />Amount paid</div>
          <div className="num mt-auto pt-3 font-display text-[30px] font-semibold leading-tight tracking-tight">{inr(bill.amount)}</div>
          <div className="mt-1 text-[12.5px] leading-snug opacity-90">{rupeesInWords(bill.amount)}</div>
        </div>
      </div>

      <div className="mt-3 rounded-[20px] bg-white p-4">
        <KeyValue cols={3} items={[
          ['Paid from', accountLabel(s, bill.fund)],
          [headLabel(bill), headAndSub(s, bill)],
          ['Payment number', bill.billNo],
          [isBudgeted(bill.fund) ? 'Vendor invoice' : 'Invoice number', bill.invoiceNo || '—'],
          ['Payment mode', p.mode],
          ['Transaction reference', p.ref],
          ['Supporting document', bill.document ?? 'Not attached'],
        ]} />
      </div>

      <div className="mt-3 rounded-[20px] bg-white p-4">
        <div className="mb-2 text-xs font-semibold text-mute">Ledger entry</div>
        <EntryTable s={s} bill={bill} />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {signs.map(([label, role, at]) => (
          <div key={label} className="min-w-0">
            <div className="text-[11.5px] font-bold uppercase tracking-wider text-mute">{label}</div>
            <div className="mt-0.5 truncate text-[13.5px] font-semibold">{ROLE_PERSON[role]}</div>
            <div className="truncate text-[12px] text-body">{ROLE_LABEL[role]}{at ? ` · ${fmtDate(at)}` : ''}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Beside the amount in the detail pop-up: what is left under the budget head, or what is free in the account it is paid from. */
function PositionBox({ s, bill }: { s: State; bill: Bill }) {
  const idle = bill.status === 'Draft' || bill.status === 'Returned' || bill.status === 'Rejected';
  const head = s.heads.find(h => h.id === bill.headId);
  const budget = isBudgeted(bill.fund) && head ? headRow(s, head.id) : null;
  const f = fundSummary(s, bill.fund);
  return (
    <div className="rounded-tile bg-ground p-5 sm:min-w-[250px] sm:max-w-[320px]">
      <div className="text-[13px] font-semibold text-body">{budget && head ? `${head.code} · ${head.name} · available now` : `${accountLabel(s, bill.fund)} · free to spend now`}</div>
      <div className="num mt-1 font-display text-[22px] font-semibold tracking-tight">{inr(budget ? budget.available : f.available)}</div>
      <div className="mt-0.5 text-[12.5px] text-body">
        {budget
          ? (bill.status === 'Paid' ? 'This payment is already counted as paid' : idle ? 'This payment is not reserving budget' : 'After reserving this payment')
          : `Balance ${inr(f.balance)} · ${bill.status === 'Paid' ? 'this payment is already paid' : idle ? 'this payment is not reserving money' : 'after reserving this payment'}`}
      </div>
    </div>
  );
}

export default function Payments() {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: TabId = isTab(tabParam) ? tabParam : 'all';
  // enter or correct a payment
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<BillInput>(() => blank(s.today));
  const [gst, setGst] = useState(18);
  // look at one payment, pay it, see its voucher
  const [detailId, setDetailId] = useState<string | null>(null);
  const [payId, setPayId] = useState<string | null>(null);
  const [mode, setMode] = useState<string>('Cheque');
  const [ref, setRef] = useState('');
  const [voucherId, setVoucherId] = useState<string | null>(null);
  // the account whose payments are listed ('' is all accounts), and adding a payment head from the form
  const [acct, setAcct] = useState<Fund>('');
  const [headOpen, setHeadOpen] = useState(false);
  const [newHead, setNewHead] = useState('');
  const [newUse, setNewUse] = useState<PaymentUse | ''>('');

  const collegeAccounts = useMemo(() => accountsOf(s, 'COLLEGE'), [s]);
  const accountGroups = useMemo(() => [...new Set(collegeAccounts.map(a => a.group))], [collegeAccounts]);
  const sorted = useMemo(() => s.bills.filter(b => !acct || b.fund === acct).sort((a, b) => b.date.localeCompare(a.date) || b.billNo.localeCompare(a.billNo)), [s.bills, acct]);
  const by = useMemo(() => {
    const m = {} as Record<BillStatus, Bill[]>;
    STATUSES.forEach(k => { m[k] = []; });
    sorted.forEach(b => m[b.status].push(b));
    // Ready to pay: the longest-approved first. Paid: the latest voucher first.
    m.Approved.sort((a, b) => approvedOn(a).localeCompare(approvedOn(b)));
    m.Paid.sort((a, b) => (b.payment?.date ?? '').localeCompare(a.payment?.date ?? '') || (b.payment?.voucherNo ?? '').localeCompare(a.payment?.voucherNo ?? ''));
    return m;
  }, [sorted]);
  const status = TABS.find(t => t.id === tab)?.status;
  const rows = status ? by[status] : sorted;
  const inApproval = [...by['Pending Verification'], ...by['Pending Principal Approval']];
  const returned = by.Returned;
  const approved = by.Approved;
  const paid = by.Paid;
  const paidThisMonth = paid.filter(b => b.payment?.date.slice(0, 7) === s.today.slice(0, 7));
  const monthLabel = `${MONTHS[fyMonthIndex(s.today)]} ${s.today.slice(0, 4)}`;

  const editing = s.bills.find(b => b.id === editId) ?? null;
  const detail = s.bills.find(b => b.id === detailId) ?? null;
  const paying = s.bills.find(b => b.id === payId) ?? null;
  const voucher = s.bills.find(b => b.id === voucherId) ?? null;
  // A payment against a purchase order is covered by the amount the order holds on its head, so that hold is left out here.
  const heads = useMemo(() => s.heads.map(h => ({ head: h, row: headRow(s, h.id, editId ?? undefined, undefined, form.purchaseId) })), [s, editId, form.purchaseId]);
  const order = form.purchaseId ? s.purchases.find(p => p.id === form.purchaseId) ?? null : null;
  const orderRoom = order ? orderLeft(s, order, editId ?? undefined) : 0;
  // The account the form pays from decides what the payment sits on: a budget head (Block Grant) or a payment head (any other).
  const fund = form.fund ?? BLOCK_GRANT;
  const budgeted = isBudgeted(fund);
  const fundName = accountLabel(s, fund);
  const free = useMemo(() => fundSummary(s, fund), [s, fund]);
  const chosen = budgeted ? heads.find(x => x.head.id === form.headId) ?? null : null;
  const showSubhead = !!chosen && !onlyGeneral(chosen.head);
  const payHeads = form.category && !s.paymentHeads.includes(form.category) ? [...s.paymentHeads, form.category] : s.paymentHeads;
  // a head that refunds or passes on money held for others, or lends to staff, is not an expense
  const use = budgeted ? (chosen?.head.advance ? 'advance' as const : undefined) : paymentUse(s, 'COLLEGE', form.category);
  const heldRoom = !budgeted && use === 'release' ? heldLeft(s, fund, { billId: editId ?? undefined }) : 0;
  // Paying is checked against the balance of the account the payment is made from.
  const payingFund = paying ? fundSummary(s, paying.fund) : null;
  const short = paying && payingFund ? payingFund.balance < paying.amount : false;

  const set = <K extends keyof BillInput>(k: K, v: BillInput[K]) => setForm(x => ({ ...x, [k]: v }));
  // Changing the account keeps everything typed so far, except the head: that belongs to the kind of account.
  // Payments from the other accounts are mostly refunds and remittances, so they start with no GST.
  const setFund = (id: Fund) => {
    if (id === fund) return;
    const toBudget = isBudgeted(id);
    const rate = toBudget === budgeted ? gst : toBudget ? 18 : 0;
    setGst(rate);
    setForm(x => ({ ...x, fund: id, headId: toBudget ? x.headId : '', subhead: toBudget ? x.subhead : '', category: toBudget ? '' : x.category, tax: taxOf(x.amount, rate) }));
  };
  const addHead = () => {
    const name = newHead.trim();
    if (!report(s.addPaymentHead(name, 'COLLEGE', newUse || undefined), `${name} added to the payment heads`)) return;
    setNewHead('');
    setNewUse('');
    setForm(x => ({ ...x, category: name }));
    setHeadOpen(false);
  };
  // Tax is never typed: it follows the amount and the GST rate.
  // Double entry: the bank side (contra) always carries the same amount as the head side.
  const setAmount = (n: number) => setForm(x => ({ ...x, amount: n, contra: n, tax: taxOf(n, gst) }));
  const changeGst = (r: number) => { setGst(r); setForm(x => ({ ...x, tax: taxOf(x.amount, r) })); };
  const setTab = (id: TabId) => setParams(id === 'all' ? {} : { tab: id }, { replace: true });
  // A new payment starts from the Block Grant account, or from the account the list is showing.
  const openNew = (from: Fund = acct || BLOCK_GRANT) => { setEditId(null); setGst(isBudgeted(from) ? 18 : 0); setForm(blank(s.today, from)); setFormOpen(true); };
  const openEdit = (b: Bill) => {
    setDetailId(null);
    setEditId(b.id);
    setGst(rateOf(b.amount, b.tax));
    setForm({ fund: b.fund, category: b.category ?? '', purchaseId: b.purchaseId, date: b.date, headId: b.headId, subhead: b.subhead, vendor: b.vendor, invoiceNo: b.invoiceNo, description: b.description, amount: b.amount, contra: b.amount, tax: b.tax, document: b.document, remarks: b.remarks });
    setFormOpen(true);
  };
  /** A new payment against a purchase order: the vendor, the head and what is left of the order come from it. */
  const openForOrder = (purchaseId: string) => {
    const p = s.purchases.find(x => x.id === purchaseId);
    if (!p?.award) { toast('That purchase has no purchase order yet.', 'error'); return; }
    const left = orderLeft(s, p);
    if (left <= 0) { toast(`Purchase order ${p.award.poNo} is already fully covered by payments.`, 'error'); return; }
    const h = s.heads.find(x => x.id === p.headId);
    setEditId(null);
    setGst(18);
    setForm({ ...blank(s.today, BLOCK_GRANT), purchaseId: p.id, headId: p.headId, subhead: h?.subheads[0] ?? '', vendor: vendorName(s, p.award.vendorId), description: `${p.title} · purchase order ${p.award.poNo}`, amount: left, contra: left, tax: taxOf(left, 18) });
    setFormOpen(true);
  };
  const openPay = (id: string) => { setDetailId(null); setMode('Cheque'); setRef(''); setPayId(id); };
  const openVoucher = (id: string) => { setDetailId(null); setVoucherId(id); };

  // Dashboards and notifications land here with ?new=1 (open the new-payment form) or ?pay=<id> (open the pay
  // dialog of that approved payment). Either one is used once and then removed, so a refresh does not reopen it.
  // ?account=<id> names a college account: with ?new=1 the new payment is made from it, on its own the list shows it.
  useEffect(() => {
    const wantsNew = params.get('new') === '1';
    const target = params.get('pay');
    const named = params.get('account');
    const forOrder = params.get('purchase');
    if (!wantsNew && !target && !named && !forOrder) return;
    const from = s.accounts.find(a => a.id === named && a.desk === 'COLLEGE')?.id;
    if (target) {
      const b = s.bills.find(x => x.id === target);
      if (b?.status === 'Approved') openPay(b.id);
      else if (b) setDetailId(b.id); // no longer waiting to be paid: show where it stands instead
    } else if (forOrder) openForOrder(forOrder);
    else if (wantsNew) openNew(from ?? BLOCK_GRANT);
    else if (from) setAcct(from);
    const next = new URLSearchParams(params);
    next.delete('new');
    next.delete('pay');
    next.delete('account');
    next.delete('purchase');
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const persist = (submit: boolean) => {
    if (!form.date) { toast('Enter the payment date.', 'error'); return; }
    if (form.date > s.today) { toast('The payment date cannot be after today.', 'error'); return; }
    if (form.tax > form.amount) { toast('The tax amount cannot be more than the payment amount.', 'error'); return; }
    // One amount, both sides: the bank side always carries what the head side carries.
    const input: BillInput = { ...form, fund, category: budgeted ? undefined : form.category, headId: budgeted ? form.headId : '', subhead: budgeted ? form.subhead : '', contra: form.amount, vendor: form.vendor.trim(), invoiceNo: form.invoiceNo.trim(), description: form.description.trim(), remarks: form.remarks.trim() };
    const before = editing?.document;
    const wasReturned = editing?.status === 'Returned';
    const saved = s.saveBill(input, editId ?? undefined);
    if (!saved.ok) { report(saved, ''); return; }
    const id = saved.id ?? editId;
    if (!id) return;
    const billNo = useStore.getState().bills.find(b => b.id === id)?.billNo ?? 'Payment';
    // A newly attached document is also filed in the document store, linked to the payment number.
    if (input.document && input.document !== before) {
      const up = s.uploadDocument(input.document, 'Payments and Invoices', billNo);
      if (!up.ok) toast(up.error, 'error');
    }
    if (!submit) {
      report(saved, editId ? `${billNo} updated` : `${billNo} saved as a draft`);
      setFormOpen(false);
      return;
    }
    // The payment now exists, so if submitting fails the form keeps editing it instead of creating a second one.
    setEditId(id);
    if (report(s.submitBill(id), wasReturned ? `${billNo} corrected and sent for verification` : `${billNo} submitted for verification`)) setFormOpen(false);
    else toast(`Your changes to ${billNo} are saved. It has not been submitted.`);
  };
  const submitFromDetail = (b: Bill) => {
    if (report(s.submitBill(b.id), b.status === 'Returned' ? `${b.billNo} sent again for verification` : `${b.billNo} submitted for verification`)) setDetailId(null);
  };
  const pay = () => {
    if (!paying) return;
    const id = paying.id;
    if (!report(s.payBill(id, { mode, ref }), `${inr(paying.amount)} paid to ${paying.vendor}`)) return;
    setPayId(null);
    setVoucherId(id);
  };

  const exportCsv = () => downloadCsv(`payments-${tab}-${s.fy}.csv`, [
    ['Payment number', 'Payment date', 'Paid from', 'Kind of head', 'Head', 'Subhead', 'Paid to', 'Invoice number', 'Description', 'Amount', 'Tax', 'Supporting document', 'Status', 'Voucher number', 'Paid on', 'Payment mode', 'Transaction reference'],
    ...rows.map(b => [b.billNo, b.date, accountLabel(s, b.fund), headLabel(b), headText(s, b), subheadText(s, b), b.vendor, b.invoiceNo, b.description, b.amount, b.tax, b.document ?? '', b.status, b.payment?.voucherNo ?? '', b.payment?.date ?? '', b.payment?.mode ?? '', b.payment?.ref ?? '']),
  ]);
  const exportVoucher = (b: Bill) => {
    if (!b.payment) return;
    downloadCsv(`payment-voucher-${b.payment.voucherNo}.csv`, [
      ['Payment voucher', b.payment.voucherNo],
      ['Paid on', b.payment.date],
      ['Paid to', b.vendor],
      ['Towards', b.description],
      ['Paid from', accountLabel(s, b.fund)],
      [headLabel(b), headAndSub(s, b)],
      ['Payment number', b.billNo],
      [isBudgeted(b.fund) ? 'Vendor invoice' : 'Invoice number', b.invoiceNo],
      ['Supporting document', b.document ?? ''],
      ['Amount', b.amount],
      ['Amount in words', rupeesInWords(b.amount)],
      ['Payment mode', b.payment.mode],
      ['Transaction reference', b.payment.ref],
      [],
      ['Entry', 'Account', 'Debit', 'Credit'],
      ...entryLines(s, b).map(l => [l.side, `${l.account} (${l.code})`, l.side === 'Dr' ? l.amount : '', l.side === 'Cr' ? l.amount : '']),
    ]);
  };

  // ── table columns ──
  // The list is the same on every tab; what changes is the second line of the first cell and the last column.
  // Cells are stacked two lines deep so the whole row fits without scrolling sideways on a desktop screen.
  const twoLine = (top: ReactNode, under: ReactNode) => (
    <span className="block whitespace-nowrap">
      <span className="block font-semibold">{top}</span>
      <span className="block text-[12.5px] font-normal text-body">{under}</span>
    </span>
  );
  const noCol: Column<Bill> = { key: 'no', header: 'Payment no.', sort: b => b.billNo, render: b => twoLine(b.billNo, fmtDate(b.date)) };
  const noApprovedCol: Column<Bill> = {
    key: 'no', header: 'Payment no.', sort: b => approvedOn(b), render: b => {
      const days = Math.max(0, daysBetween(approvedOn(b), s.today));
      return twoLine(b.billNo, days === 0 ? 'Approved today' : `Approved ${many(days, 'day')} ago`);
    },
  };
  // The budget head of a Block Grant payment, or the payment head of a payment from any other account.
  const headCol: Column<Bill> = { key: 'head', header: 'Head', sort: b => headText(s, b), render: b => <span title={headText(s, b)} className="block max-w-[170px] truncate">{headText(s, b)}</span> };
  const accountCol: Column<Bill> = { key: 'account', header: 'Account', sort: b => accountLabel(s, b.fund), render: b => <span title={accountLabel(s, b.fund)} className="block max-w-[150px] truncate text-body">{accountLabel(s, b.fund)}</span> };
  // Who is paid, what the payment is for, and (when it was sent back) the remarks of the desk that returned it.
  const vendorCol: Column<Bill> = {
    key: 'vendor', header: 'Paid to', sort: b => b.vendor, render: b => {
      const back = b.status === 'Returned' ? lastSetback(b) : undefined;
      return (
        <span className="block max-w-[230px]">
          <span className="block truncate font-medium">{b.vendor}</span>
          <span className="block truncate text-[12.5px] text-body">{b.description}</span>
          {back?.remarks && <span className="mt-0.5 block truncate text-[12.5px] font-medium text-rose-deep">{ROLE_LABEL[back.by]}: {back.remarks}</span>}
        </span>
      );
    },
  };
  // The paperclip column: filled when a supporting document is attached, a dash when it is not.
  const docCol: Column<Bill> = {
    key: 'doc', header: 'Document', sort: b => (b.document ? 0 : 1), render: b => (b.document
      ? <span title={b.document} aria-label={`Document attached: ${b.document}`} className="inline-grid h-7 w-7 place-items-center rounded-full bg-brand-tint text-brand"><Paperclip className="h-3.5 w-3.5" /></span>
      : <span title="No document attached" aria-label="No document attached" className="inline-grid h-7 w-7 place-items-center text-mute">—</span>),
  };
  const amountCol: Column<Bill> = { key: 'amount', header: 'Amount', align: 'right', sort: b => b.amount, render: b => <span className="font-semibold">{inr(b.amount)}</span> };
  const statusCol: Column<Bill> = { key: 'status', header: 'Status', sort: b => b.status, render: b => <StatusPill status={b.status} /> };
  // The quickest next step for the row, without opening it first. Used on the tabs where every row has the same status.
  const actionCol: Column<Bill> = {
    key: 'action', header: '', align: 'right', render: b => {
      const stop = (run: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); run(); };
      if (b.status === 'Approved') return <Button size="sm" icon={<BadgeIndianRupee />} onClick={stop(() => openPay(b.id))}>Pay now</Button>;
      if (b.status === 'Paid') return <Button size="sm" variant="soft" icon={<ReceiptText />} onClick={stop(() => openVoucher(b.id))}>Voucher</Button>;
      if (editable(b)) return <Button size="sm" variant="soft" icon={<Pencil />} onClick={stop(() => openEdit(b))}>{b.status === 'Returned' ? 'Correct' : 'Edit'}</Button>;
      return null;
    },
  };
  const voucherCols: Column<Bill>[] = [
    { key: 'voucher', header: 'Voucher no.', sort: b => b.payment?.voucherNo ?? '', render: b => twoLine(b.payment?.voucherNo ?? '—', b.payment ? `Paid on ${fmtDate(b.payment.date)}` : '') },
    { key: 'no', header: 'Payment no.', sort: b => b.billNo, render: b => <span className="whitespace-nowrap">{b.billNo}</span> },
    { key: 'vendor', header: 'Paid to', sort: b => b.vendor, render: b => <span className="block max-w-[210px] truncate font-medium">{b.vendor}</span> },
    accountCol,
    { key: 'mode', header: 'Mode and reference', sort: b => b.payment?.mode ?? '', render: b => twoLine(<span className="font-medium">{b.payment?.mode ?? '—'}</span>, <span className="num">{b.payment?.ref ?? ''}</span>) },
  ];
  const columns: Column<Bill>[] = tab === 'paid' ? [...voucherCols, docCol, amountCol, actionCol]
    : tab === 'approved' ? [noApprovedCol, accountCol, headCol, vendorCol, docCol, amountCol, actionCol]
    : tab === 'draft' || tab === 'returned' ? [noCol, accountCol, headCol, vendorCol, docCol, amountCol, actionCol]
    : [noCol, accountCol, headCol, vendorCol, docCol, amountCol, statusCol];

  // On the Ready to pay tab: what each account with approved payments can bear (or the one account the list is showing).
  const payStrip = tab !== 'approved' ? [] : (acct ? [acct] : approved.length ? [...new Set(approved.map(b => b.fund))] : [BLOCK_GRANT]).map(id => {
    const due = sumOf(approved.filter(b => b.fund === id));
    const balance = fundSummary(s, id).balance;
    return { id, due, balance };
  });

  const emptyFor: Record<TabId, { title: string; body: string }> = {
    all: acct
      ? { title: 'No payments from this account yet', body: `Nothing has been entered from ${accountLabel(s, acct)}. Use New payment to enter one, or choose All accounts to see every payment.` }
      : { title: 'No payments yet', body: 'Enter the first payment with its document. It goes to the Superintendent for verification, then to the Principal, and comes back here to be paid.' },
    draft: { title: 'No drafts', body: 'A payment you save without submitting waits here until you send it for verification.' },
    verification: { title: 'Nothing is with the Superintendent', body: 'Payments you submit wait here until the Superintendent verifies them.' },
    principal: { title: 'Nothing is with the Principal', body: 'Verified payments wait here for the final approval.' },
    approved: { title: 'Nothing is ready to pay', body: 'A payment arrives here as soon as the Principal approves it. Use Pay now to pay it and issue its voucher.' },
    paid: { title: 'Nothing has been paid yet', body: 'When you use Pay now on an approved payment, its voucher is listed here and the amount appears in the ledger.' },
    returned: { title: 'Nothing has been returned', body: 'Payments sent back for correction appear here with the remarks of the desk that returned them.' },
    rejected: { title: 'No rejected payments', body: 'Payments turned down by the Superintendent or the Principal are kept here for the record.' },
  };

  return (
    <>
      <PageHeader title="Payments" subtitle="Enter each payment with its document, follow it through verification and approval, then pay it and issue the voucher.">
        <Button icon={<FilePlus2 />} onClick={() => openNew()}>New payment</Button>
      </PageHeader>

      <div className="five-up">
        <Stat tone="brand" label="Drafts with you" value={by.Draft.length} sub={by.Draft.length ? `${inr(sumOf(by.Draft))} not yet submitted` : 'Nothing waiting to be submitted'} icon={<FilePen />} onClick={() => setTab('draft')} />
        <Stat tone="amber" label="In verification and approval" value={inApproval.length} sub={inApproval.length ? `${inr(sumOf(inApproval))} reserved until paid` : 'Nothing is with the other desks'} icon={<Hourglass />} onClick={() => setTab(by['Pending Verification'].length || !by['Pending Principal Approval'].length ? 'verification' : 'principal')} />
        <Stat tone="sky" label="Approved, ready to pay" value={approved.length} sub={approved.length ? `${inr(sumOf(approved))} to pay` : 'Nothing is due'} icon={<BadgeIndianRupee />} onClick={() => setTab('approved')} />
        <Stat tone="rose" label="Returned to you" value={returned.length} sub={returned.length ? `${inr(sumOf(returned))} to correct and send again` : 'Nothing to correct'} icon={<CornerUpLeft />} onClick={() => setTab('returned')} />
        <Stat tone="leaf" label={`Paid in FY ${s.fy}`} value={inr(sumOf(paid))} sub={paid.length ? `${many(paid.length, 'voucher')} · ${inr(sumOf(paidThisMonth))} in ${monthLabel}` : 'No voucher issued yet'} icon={<CircleCheck />} onClick={() => setTab('paid')} />
      </div>

      {returned.length > 0 && tab !== 'returned' && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-tile bg-rose-tint px-5 py-3.5">
          <CornerUpLeft className="h-4 w-4 flex-none text-rose-deep" />
          <div className="min-w-0 flex-1 text-[14px]">
            <b className="font-semibold">{returned.length === 1 ? `${returned[0].billNo} was returned for correction.` : `${returned.length} payments were returned for correction.`}</b>
            <span className="ml-1.5 text-body">{returned.length === 1 ? lastSetback(returned[0])?.remarks : 'Read the remarks, correct them and send them again.'}</span>
          </div>
          <Button size="sm" variant="danger" className="!bg-white" onClick={() => (returned.length === 1 ? openEdit(returned[0]) : setTab('returned'))}>{returned.length === 1 ? 'Correct it now' : 'Show returned payments'}</Button>
        </div>
      )}

      <div className="mt-4">
        <Tabs tabs={TABS.map(t => ({ id: t.id, label: t.label, count: t.status ? by[t.status].length : sorted.length }))} value={tab} onChange={setTab} />
      </div>

      {/* what each account can bear, shown where the paying is done */}
      {payStrip.length > 0 && (
        <div className="mt-3 grid gap-2 rounded-tile bg-sky-tint px-5 py-3.5 text-[14px]">
          {payStrip.map((x, i) => (
            <div key={x.id} className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
              <span className="flex items-center gap-2 font-semibold"><Wallet className="h-4 w-4 text-sky" />{accountLabel(s, x.id)}</span>
              <span className="text-body">Balance now <b className="num ml-1 font-semibold text-ink">{inr(x.balance)}</b></span>
              <span className="text-body">Approved and waiting <b className="num ml-1 font-semibold text-ink">{inr(x.due)}</b></span>
              <span className="text-body">Balance after paying all <b className={cx('num ml-1 font-semibold', x.balance < x.due ? 'text-rose-deep' : 'text-ink')}>{inr(x.balance - x.due)}</b></span>
              {i === 0 && approved.length > 0 && <span className="ml-auto text-[12.5px] text-body">Oldest approval first</span>}
            </div>
          ))}
        </div>
      )}

      <Card className="mt-3">
        <DataTable
          key={tab}
          rows={rows}
          columns={columns}
          rowKey={b => b.id}
          pageSize={10}
          search={b => `${b.billNo} ${b.vendor} ${b.description} ${headText(s, b)} ${accountLabel(s, b.fund)} ${b.invoiceNo} ${b.status} ${b.document ?? ''} ${b.payment ? `${b.payment.voucherNo} ${b.payment.mode} ${b.payment.ref}` : ''}`}
          placeholder={tab === 'paid' ? 'Search voucher, name or reference' : 'Search payment, name or head'}
          onRowClick={b => setDetailId(b.id)}
          toolbar={(
            <>
              <Select aria-label="Show payments from" className="!w-[230px] !rounded-full !py-2.5 !text-sm" value={acct} onChange={e => setAcct(e.target.value)}>
                <option value="">All accounts</option>
                {accountGroups.map(g => (
                  <optgroup key={g} label={g}>
                    {collegeAccounts.filter(a => a.group === g).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </optgroup>
                ))}
              </Select>
              {rows.length > 0 && <Button size="sm" variant="soft" icon={<Download />} onClick={exportCsv}>Export</Button>}
            </>
          )}
          empty={(
            <Empty icon={tab === 'paid' ? <ReceiptText /> : tab === 'approved' ? <CircleCheck /> : <FileText />} title={emptyFor[tab].title} body={emptyFor[tab].body}>
              {(tab === 'all' || tab === 'draft') && <Button icon={<FilePlus2 />} onClick={() => openNew()}>New payment</Button>}
            </Empty>
          )}
        />
      </Card>

      {/* enter a new payment, or edit or correct one */}
      <Modal
        wide
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? (editing.status === 'Returned' ? `Correct ${editing.billNo}` : `Edit ${editing.billNo}`) : 'New payment'}
        meta={(
          <>
            {/* the payment number and year are given by the system, so they sit up here and not as boxes in the form */}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-3 py-1 text-[13px] text-body">Payment no.<b className="num font-semibold text-brand">{editing ? editing.billNo : nextPaymentNo(s)}</b></span>
            <span className="inline-flex items-center rounded-full bg-ground px-3 py-1 text-[13px] font-medium text-body">FY {s.fy}</span>
          </>
        )}
        note={editing ? 'Change what is needed, then save or send it for verification.' : budgeted ? 'A payment reserves budget as soon as it is submitted, and reaches the ledger only when you pay it.' : 'A payment reserves money in its account as soon as it is submitted, and reaches the ledger only when you pay it.'}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="soft" onClick={() => persist(false)}>{editing ? 'Save changes' : 'Save draft'}</Button>
            <Button icon={<Send />} onClick={() => persist(true)}>{editing?.status === 'Returned' ? 'Save and resubmit' : 'Save and submit'}</Button>
          </>
        )}
      >
        <div className="grid grid-cols-1 gap-4">
          {editing && <SetbackNote bill={editing} />}
          {order?.award && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-tile bg-leaf-tint px-4 py-3">
              <span className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-leaf text-white"><ClipboardCheck className="h-[17px] w-[17px]" /></span>
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-bold uppercase tracking-wider text-leaf">Against purchase order {order.award.poNo}</div>
                <div className="truncate text-[14.5px] font-medium">{order.title} · {vendorName(s, order.award.vendorId)}</div>
              </div>
              <div className="text-right text-[13px] text-body">
                <div>Order <b className="num text-ink">{inr(order.award.amount)}</b> · paid <b className="num text-ink">{inr(purchasePaid(s, order))}</b></div>
                <div>Up to <b className="num text-ink">{inr(orderRoom)}</b> can go in this payment</div>
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_292px]">
            <div className="grid grid-cols-1 content-start gap-4 sm:grid-cols-2">
              {/* The account comes first: it decides whether the payment sits on a budget head or on a payment head. */}
              <Field label="Paid from" hint={budgeted ? 'Payments from this account are made against a budget head.' : 'Payments from this account are limited by what is free in it.'}>
                {order ? <div className="flex h-[46px] items-center rounded-2xl bg-ground px-4 text-[14.5px] font-medium">{fundName}</div>
                  : <AccountPicker label="Paid from" desks={['COLLEGE']} value={fund} onChange={setFund} />}
              </Field>
              <Field label="Payment date">
                <Input type="date" max={s.today} value={form.date} onChange={e => set('date', e.target.value)} />
              </Field>
              {budgeted ? (
                <>
                  <Field label="Budget head" hint={order ? 'The head the purchase order sits on.' : 'Only heads with an approved budget can be chosen.'} className={showSubhead ? undefined : 'sm:col-span-2'}>
                    <Select value={form.headId} disabled={!!order} onChange={e => { const h = s.heads.find(x => x.id === e.target.value); setForm(x => ({ ...x, headId: e.target.value, subhead: h?.subheads[0] ?? '' })); }}>
                      <option value="">Choose a head</option>
                      {HEAD_GROUPS.map(g => (
                        <optgroup key={g} label={g}>
                          {heads.filter(x => x.head.group === g).map(({ head, row }) => (
                            <option key={head.id} value={head.id} disabled={row.allocated <= 0}>
                              {head.code} · {head.name} · {row.allocated > 0 ? `${inrShort(row.available)} available` : 'no approved budget'}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </Select>
                  </Field>
                  {/* A head that only has 'General' has nothing to choose: the subhead is filled in for the desk. */}
                  {showSubhead && chosen && (
                    <Field label="Subhead">
                      <Select value={form.subhead} onChange={e => set('subhead', e.target.value)}>
                        {chosen.head.subheads.map(sub => <option key={sub} value={sub}>{sub}</option>)}
                      </Select>
                    </Field>
                  )}
                </>
              ) : (
                <Labelled label="Payment head" className="sm:col-span-2">
                  <Select aria-label="Payment head" value={form.category ?? ''} onChange={e => set('category', e.target.value)}>
                    <option value="">Choose a payment head</option>
                    {payHeads.map(h => { const tag = useTag(paymentUse(s, 'COLLEGE', h)); return <option key={h} value={h}>{tag ? `${h} (${tag})` : h}</option>; })}
                  </Select>
                  {use === 'release' && <span className="mt-1 block text-xs font-semibold text-brand">{heldRoom > 0 ? `${inr(heldRoom)} is held for others in ${fundName} and can be refunded or passed on.` : `${fundName} holds no money for others, so nothing can be paid under this head from it.`}</span>}
                  {use === 'advance' && <span className="mt-1 block text-xs font-semibold text-brand">An advance: it is owed back by the person paid, and is recovered under the receipt head Advance recovered.</span>}
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-mute">
                    <span>What the payment is for. Not in the list?</span>
                    <button type="button" onClick={() => { setNewHead(''); setHeadOpen(true); }} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"><Plus className="h-3 w-3" />Add a payment head</button>
                  </span>
                </Labelled>
              )}
              <Field label={budgeted ? 'Vendor name' : 'Paid to'} hint={order ? 'The vendor the tender was awarded to.' : undefined}>
                {order ? <div className="flex h-[46px] items-center rounded-2xl bg-ground px-4 text-[14.5px] font-medium">{form.vendor}</div> : <Combo value={form.vendor} onChange={v => set('vendor', v)} placeholder="Type a name or pick one" newLabel={budgeted ? 'New vendor, used as typed' : 'New name, used as typed'} options={s.vendors.map(v => ({ value: v.name, hint: v.category }))} />}
              </Field>
              <Field label="Invoice number">
                <Input value={form.invoiceNo} onChange={e => set('invoiceNo', e.target.value)} placeholder={budgeted ? 'As printed on the vendor invoice' : 'Bill or reference number, if there is one'} />
              </Field>
              {/* The document travels with the payment to the Superintendent and the Principal. Not mandatory, but expected. */}
              <Labelled label="Supporting document" className="sm:col-span-2">
                <FilePick value={form.document} onChange={name => set('document', name)} label={budgeted ? 'Attach the vendor invoice or the order copy' : 'Attach the bill, the order or the letter for this payment'} />
                <span className="mt-1 block text-xs text-mute">{form.document ? 'Attached. The Superintendent and the Principal see it with the payment.' : 'Nothing attached yet. A payment is expected to carry its document; you can still save without one.'}</span>
              </Labelled>
              <Field label="Description" className="sm:col-span-2">
                <Textarea rows={2} value={form.description} onChange={e => set('description', e.target.value)} placeholder="What the payment is for" />
              </Field>
              <Field label="Payment amount" hint={order ? `Tax included. Up to ${inr(orderRoom)} is left on the order.` : budgeted ? 'Total payable to the vendor, tax included.' : 'Total payable, tax included.'}>
                <MoneyInput value={form.amount} onChange={setAmount} />
              </Field>
              <Labelled label="Tax amount">
                <div className="flex gap-2">
                  <Select aria-label="GST rate" className="!w-[112px] flex-none" value={gst} onChange={e => changeGst(Number(e.target.value))}>
                    {GST_RATES.map(r => <option key={r} value={r}>{r === 0 ? 'No GST' : `GST ${r}%`}</option>)}
                  </Select>
                  <div aria-live="polite" className="num flex min-w-0 flex-1 items-center rounded-2xl bg-brand-tint px-4 text-[14.5px] font-semibold text-ink">{inr(form.tax)}</div>
                </div>
                <span className="mt-1 block text-xs text-mute">{gst === 0 ? 'No tax on this payment.' : `Worked out for you: GST at ${gst}% inside the payment amount.`}</span>
              </Labelled>
              <DoubleEntry what="payment" amount={form.amount}
                debit={budgeted
                  ? { account: chosen ? accountName(s, billDebit(s, { fund, headId: chosen.head.id, category: undefined })) : 'Choose a budget head above', note: chosen?.head.advance ? `${chosen.head.name}: ${paymentSideNote('advance').toLowerCase()}` : 'Money is spent under this head', unset: !chosen }
                  : { account: form.category ? (use ? `${form.category} · ${accountName(s, billDebit(s, { fund, headId: '', category: form.category }))}` : form.category) : 'Choose a payment head above', note: paymentSideNote(use), unset: !form.category }}
                credit={{ account: fundName, note: 'Money goes out of this account' }} />
              <Field label="Remarks" className="sm:col-span-2">
                <Textarea rows={2} value={form.remarks} onChange={e => set('remarks', e.target.value)} placeholder="Notes for the Superintendent" />
              </Field>
            </div>
            <div className="md:sticky md:top-0 md:self-start">
              {budgeted ? <BudgetPanel row={chosen?.row ?? null} amount={form.amount} /> : <AccountPanel name={fundName} f={free} amount={form.amount} />}
              <div className="mt-3 flex items-start gap-2 px-1 text-[12.5px] leading-relaxed text-body">
                <Info className="mt-0.5 h-3.5 w-3.5 flex-none text-brand" />
                <span>{budgeted ? 'Pending commitments are payments already submitted or approved under this head but not yet paid, and purchase orders awarded on it.' : 'Waiting to be paid are payments from this account already submitted or approved but not yet paid.'}</span>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {/* one payment in full, with the action that fits its status */}
      <Modal
        wide
        open={!!detail}
        onClose={() => setDetailId(null)}
        title={detail?.billNo ?? ''}
        note={detail ? `${detail.vendor} · ${headText(s, detail)} · ${accountLabel(s, detail.fund)}` : undefined}
        footer={detail && editable(detail) ? (
          <>
            <Button variant="soft" icon={<Pencil />} onClick={() => openEdit(detail)}>{detail.status === 'Returned' ? 'Correct this payment' : 'Edit'}</Button>
            <Button icon={<Send />} onClick={() => submitFromDetail(detail)}>{detail.status === 'Returned' ? 'Resubmit for verification' : 'Submit for verification'}</Button>
          </>
        ) : detail?.status === 'Approved' ? (
          <Button icon={<BadgeIndianRupee />} onClick={() => openPay(detail.id)}>Pay now</Button>
        ) : detail?.status === 'Paid' && detail.payment ? (
          <Button icon={<ReceiptText />} onClick={() => openVoucher(detail.id)}>View voucher</Button>
        ) : undefined}
      >
        {detail && (
          <div className="grid grid-cols-1 gap-5">
            <SetbackNote bill={detail} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className={cx('rounded-tile p-5', detail.status === 'Paid' ? 'bg-leaf-tint' : detail.status === 'Approved' ? 'bg-sky-tint' : detail.status === 'Returned' || detail.status === 'Rejected' ? 'bg-ground' : detail.status === 'Draft' ? 'bg-brand-tint' : 'bg-amber-tint')}>
                <div className="flex items-center gap-2 text-[13px] font-semibold text-body">Payment amount<StatusPill status={detail.status} /></div>
                <div className="num mt-1 font-display text-[30px] font-semibold leading-tight tracking-tight">{inr(detail.amount)}</div>
                <div className="mt-0.5 text-[13px] text-body">{detail.tax > 0 ? `Includes tax of ${inr(detail.tax)}` : 'No tax recorded'}</div>
              </div>
              <PositionBox s={s} bill={detail} />
            </div>

            <div>
              <div className="text-xs font-semibold text-mute">Description</div>
              <div className="mt-1 text-[15px]">{detail.description}</div>
            </div>
            <KeyValue cols={3} items={[
              ['Payment number', detail.billNo],
              ['Payment date', fmtDate(detail.date)],
              ['Financial year', `FY ${detail.fy}`],
              ['Paid from', accountLabel(s, detail.fund)],
              [headLabel(detail), headText(s, detail)],
              ...(subheadText(s, detail) ? [['Subhead', subheadText(s, detail)] as [string, ReactNode]] : []),
              [isBudgeted(detail.fund) ? 'Vendor' : 'Paid to', detail.vendor],
              ['Invoice number', detail.invoiceNo || '—'],
              ...(detail.purchaseId ? [['Purchase order', (() => { const p = s.purchases.find(x => x.id === detail.purchaseId); return p?.award ? `${p.award.poNo} · ${p.title}` : '—'; })()] as [string, ReactNode]] : []),
            ]} />
            <div>
              <div className="mb-1 text-xs font-semibold text-mute">Supporting document</div>
              <DocumentLine name={detail.document} missing={editable(detail) ? 'Nothing attached. A document is expected with every payment. Edit this payment to attach it.' : 'Nothing was attached to this payment.'} />
            </div>
            {detail.remarks && (
              <div>
                <div className="text-xs font-semibold text-mute">Remarks</div>
                <div className="mt-1 text-[14.5px]">{detail.remarks}</div>
              </div>
            )}

            {detail.payment && (
              <div className="rounded-tile bg-leaf-tint p-5">
                <div className="mb-3 flex items-center gap-2 font-display text-[16px] font-semibold"><BadgeIndianRupee className="h-4 w-4 text-leaf" />Paid</div>
                <KeyValue cols={3} items={[
                  ['Voucher number', detail.payment.voucherNo],
                  ['Paid on', fmtDate(detail.payment.date)],
                  ['Payment mode', detail.payment.mode],
                  ['Transaction reference', detail.payment.ref],
                  ['Paid from', accountLabel(s, detail.fund)],
                  ['Amount paid', inr(detail.amount)],
                ]} />
              </div>
            )}

            <div>
              <div className="mb-3 font-display text-[16px] font-semibold">History</div>
              <Timeline events={detail.history} />
            </div>
          </div>
        )}
      </Modal>

      {/* pay an approved payment: this posts it to the ledger and issues the voucher */}
      <Modal
        open={!!paying}
        onClose={() => setPayId(null)}
        title="Pay now"
        note={paying ? `${paying.billNo} · approved by the Principal on ${fmtDate(approvedOn(paying))}` : undefined}
        footer={paying ? (
          <>
            <Button variant="ghost" onClick={() => setPayId(null)}>Cancel</Button>
            <Button variant="success" icon={<Check />} onClick={pay}>Pay {inr(paying.amount)}</Button>
          </>
        ) : undefined}
      >
        {paying && (
          <div className="grid grid-cols-1 gap-4">
            <div className="rounded-tile bg-sky-tint p-5">
              <div className="flex items-start gap-3">
                <div className="min-w-0">
                  <div className="truncate font-display text-[18px] font-semibold tracking-tight">{paying.vendor}</div>
                  <div className="mt-0.5 text-[13.5px] leading-snug text-body">{paying.description}</div>
                </div>
                <div className="ml-auto text-right">
                  <div className="num whitespace-nowrap font-display text-[24px] font-semibold leading-tight tracking-tight">{inr(paying.amount)}</div>
                  <div className="text-[12px] text-body">{paying.tax > 0 ? `incl. tax ${inr(paying.tax)}` : 'no tax'}</div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-body">
                <span>{headLabel(paying)} <b className="font-semibold text-ink">{headAndSub(s, paying)}</b></span>
                <span>Invoice <b className="font-semibold text-ink">{paying.invoiceNo || '—'}</b></span>
                <span className="inline-flex items-center gap-1"><Paperclip className="h-3.5 w-3.5" /><b className="font-semibold text-ink">{paying.document ?? 'No document attached'}</b></span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Paid on" hint="The voucher is dated today.">
                <ReadOnly>{fmtDate(s.today)}</ReadOnly>
              </Field>
              <Field label="Payment mode">
                <Select value={mode} onChange={e => setMode(e.target.value)}>
                  {MODES.map(m => <option key={m} value={m}>{m}</option>)}
                </Select>
              </Field>
              <Field label="Paid from">
                <ReadOnly>{accountLabel(s, paying.fund)}</ReadOnly>
              </Field>
              <Field label="Transaction reference" hint={REF_HINT[mode]}>
                <Input value={ref} onChange={e => setRef(e.target.value)} placeholder={mode === 'Cheque' ? 'Cheque number' : 'Reference number'} />
              </Field>
            </div>

            <div className="rounded-tile bg-ground p-4">
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-mute">Ledger entry that will be posted</div>
              <EntryTable s={s} bill={paying} />
              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl bg-white px-4 py-3 text-[13.5px]">
                <span className="font-semibold">{accountLabel(s, paying.fund)}</span>
                <span className="text-body">Balance now <b className="num ml-1 font-semibold text-ink">{inr(payingFund?.balance ?? 0)}</b></span>
                <span className="text-body">After paying <b className={cx('num ml-1 font-semibold', short ? 'text-rose-deep' : 'text-ink')}>{inr((payingFund?.balance ?? 0) - paying.amount)}</b></span>
              </div>
            </div>
            {short && (
              <div className="flex items-start gap-2.5 rounded-tile bg-rose-tint p-4 text-[13.5px] font-medium leading-snug text-rose-deep">
                <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
                <span>{accountLabel(s, paying.fund)} does not have enough balance for this. It can be paid after the next receipt into this account is posted.</span>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* the payment voucher */}
      <Modal
        wide
        open={!!voucher}
        onClose={() => setVoucherId(null)}
        title="Payment voucher"
        note={voucher?.payment ? `${voucher.payment.voucherNo} · posted to the ledger on ${fmtDate(voucher.payment.date)}` : undefined}
        footer={voucher ? (
          <>
            <Button variant="soft" icon={<Download />} onClick={() => exportVoucher(voucher)}>Download voucher</Button>
            <Button onClick={() => setVoucherId(null)}>Done</Button>
          </>
        ) : undefined}
      >
        {voucher && <Voucher s={s} bill={voucher} />}
      </Modal>

      {/* add a payment head for the accounts other than the Block Grant: a suggested name, or their own. Drawn last so it opens over the form. */}
      <Modal open={headOpen} onClose={() => setHeadOpen(false)} title="Add a payment head" note="For payments from college accounts other than the Block Grant account. Each head gets its own line in the receipts and payments statement."
        footer={<><Button variant="ghost" onClick={() => setHeadOpen(false)}>Cancel</Button><Button icon={<Plus />} disabled={!newHead.trim()} onClick={addHead}>Add head</Button></>}>
        <div className="text-[13px] font-semibold">Pick a common head, or type your own below</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {COLLEGE_PAYMENT_HEAD_SUGGESTIONS.filter(x => !s.paymentHeads.some(h => h.toLowerCase() === x.toLowerCase())).map(x => (
            <button key={x} type="button" onClick={() => { setNewHead(x); setNewUse(SUGGESTED_PAYMENT_USE[x] ?? ''); }} className={cx('rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition', newHead === x ? 'bg-brand text-white' : 'bg-brand-tint text-brand hover:bg-[#DCD7FA]')}>{x}</button>
          ))}
        </div>
        <Field label="Name of the payment head" className="mt-4">
          <Input autoFocus value={newHead} onChange={e => setNewHead(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && newHead.trim()) addHead(); }} placeholder="For example, Travel and conveyance" />
        </Field>
        <UsePicker label="What is paid under it" options={PAYMENT_USES} value={newUse} onChange={setNewUse} />
        <div className="mt-4 text-[12.5px] font-semibold text-body">{s.paymentHeads.length} payment heads so far</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">{s.paymentHeads.map(h => { const tag = useTag(paymentUse(s, 'COLLEGE', h)); return <Pill key={h} tone={tag ? 'brand' : 'neutral'}>{tag ? `${h} · ${tag}` : h}</Pill>; })}</div>
      </Modal>
    </>
  );
}
