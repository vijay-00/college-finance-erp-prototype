// Payment management, kept apart from approval: only bills the Principal has approved appear here.
// Paying a bill is the moment it is posted to the ledger and a payment voucher is issued.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BadgeIndianRupee, CalendarCheck, Check, CircleCheck, Download, Hourglass, Landmark, ReceiptText, TriangleAlert, Wallet } from 'lucide-react';
import { useStore, type State } from '../../lib/store';
import { ROLE_LABEL, ROLE_PERSON, type Bill, type Role } from '../../lib/types';
import { ACC, BANK_LABEL, FUND_LABEL, expenseAccount } from '../../lib/seed';
import { accountName, fundSummary, headName } from '../../lib/selectors';
import { MONTHS, daysBetween, downloadCsv, fmtDate, fyMonthIndex, inr } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { Button, Card, DataTable, Empty, Field, Input, KeyValue, Modal, Pill, SectionTitle, Select, Stat, cx, report, type Column } from '../../ui';

const MODES = ['NEFT', 'RTGS', 'Cheque', 'UPI'] as const;
const REF_HINT: Record<string, string> = {
  NEFT: 'UTR number from the bank confirmation.',
  RTGS: 'UTR number from the bank confirmation.',
  Cheque: 'Cheque number as issued to the vendor.',
  UPI: 'UPI transaction ID from the bank.',
};
const BANK_ACCOUNT = `${FUND_LABEL.COLLEGE} · ${BANK_LABEL.COLLEGE}`;

const sumOf = (list: Bill[]) => list.reduce((a, b) => a + b.amount, 0);
const approvedOn = (b: Bill) => [...b.history].reverse().find(h => h.action === 'Approved')?.at ?? b.date;
const ReadOnly = ({ children }: { children: ReactNode }) => <div className="rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-body">{children}</div>;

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
const rupeesInWords = (amount: number) => { const w = inWords(amount); return `Rupees ${w} only`; };

/** Debit and credit lines of the payment, read from the posted journal (or as they will be posted). */
function entryLines(s: State, bill: Bill): { side: 'Dr' | 'Cr'; account: string; code: string; amount: number }[] {
  const j = s.journals.find(x => x.refType === 'Payment' && x.refId === bill.id);
  if (j) return j.lines.map(l => ({ side: l.debit > 0 ? 'Dr' as const : 'Cr' as const, account: accountName(s, l.account), code: l.account, amount: l.debit || l.credit }));
  const head = s.heads.find(h => h.id === bill.headId);
  const exp = head ? expenseAccount(head.code) : '';
  return [
    { side: 'Dr', account: head ? `${head.name} expenses` : 'Expense account', code: exp, amount: bill.amount },
    { side: 'Cr', account: accountName(s, ACC.COLLEGE_BANK), code: ACC.COLLEGE_BANK, amount: bill.amount },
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

/** The payment voucher as it would be filed: who was paid, for what, from which head, and the ledger entry. */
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
        <span className="grid h-11 w-11 flex-none place-items-center rounded-[15px] bg-brand text-white"><Landmark className="h-[18px] w-[18px]" /></span>
        <div className="min-w-0">
          <div className="font-display text-[16px] font-semibold leading-tight">Thanthai Periyar Government Institute of Technology</div>
          <div className="text-[12.5px] text-body">Payment voucher · {FUND_LABEL.COLLEGE} · FY {bill.fy}</div>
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
          ['Budget head', `${headName(s, bill.headId)}${bill.subhead ? ` · ${bill.subhead}` : ''}`],
          ['Payment number', bill.billNo],
          ['Vendor invoice', bill.invoiceNo || '—'],
          ['Payment mode', p.mode],
          ['Transaction reference', p.ref],
          ['Paid from', FUND_LABEL.COLLEGE],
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

export default function Payments() {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const [payId, setPayId] = useState<string | null>(null);
  const [mode, setMode] = useState<string>('NEFT');
  const [ref, setRef] = useState('');
  const [voucherId, setVoucherId] = useState<string | null>(null);

  const f = useMemo(() => fundSummary(s, 'COLLEGE'), [s]);
  const approved = useMemo(() => s.bills.filter(b => b.status === 'Approved').sort((a, b) => approvedOn(a).localeCompare(approvedOn(b))), [s.bills]);
  const paid = useMemo(() => s.bills.filter(b => b.status === 'Paid' && b.payment).sort((a, b) => b.payment!.date.localeCompare(a.payment!.date) || b.payment!.voucherNo.localeCompare(a.payment!.voucherNo)), [s.bills]);
  const thisMonth = paid.filter(b => b.payment!.date.slice(0, 7) === s.today.slice(0, 7));
  const monthLabel = `${MONTHS[fyMonthIndex(s.today)]} ${s.today.slice(0, 4)}`;
  const paying = s.bills.find(b => b.id === payId) ?? null;
  const voucher = s.bills.find(b => b.id === voucherId) ?? null;

  const openPay = (id: string) => { setMode('NEFT'); setRef(''); setPayId(id); };

  // The dashboard and the bill page link here with ?pay=<bill id>.
  useEffect(() => {
    const id = params.get('pay');
    if (!id) return;
    if (s.bills.some(b => b.id === id && b.status === 'Approved')) openPay(id);
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const pay = () => {
    if (!paying) return;
    const id = paying.id;
    if (!report(s.payBill(id, { mode, ref }), `${inr(paying.amount)} paid to ${paying.vendor}`)) return;
    setPayId(null);
    setVoucherId(id);
  };
  const exportHistory = () => downloadCsv(`payments-${s.fy}.csv`, [
    ['Voucher number', 'Payment date', 'Payment number', 'Vendor', 'Budget head', 'Mode', 'Transaction reference', 'Amount'],
    ...paid.map(b => [b.payment!.voucherNo, b.payment!.date, b.billNo, b.vendor, headName(s, b.headId), b.payment!.mode, b.payment!.ref, b.amount]),
  ]);
  const exportVoucher = (b: Bill) => {
    if (!b.payment) return;
    downloadCsv(`${b.payment.voucherNo}.csv`, [
      ['Payment voucher', b.payment.voucherNo],
      ['Payment date', b.payment.date],
      ['Paid to', b.vendor],
      ['Towards', b.description],
      ['Budget head', headName(s, b.headId)],
      ['Payment number', b.billNo],
      ['Vendor invoice', b.invoiceNo],
      ['Amount', b.amount],
      ['Amount in words', rupeesInWords(b.amount)],
      ['Payment mode', b.payment.mode],
      ['Transaction reference', b.payment.ref],
      ['Paid from', BANK_ACCOUNT],
      [],
      ['Entry', 'Account', 'Debit', 'Credit'],
      ...entryLines(s, b).map(l => [l.side, `${l.account} (${l.code})`, l.side === 'Dr' ? l.amount : '', l.side === 'Cr' ? l.amount : '']),
    ]);
  };

  const columns: Column<Bill>[] = [
    { key: 'voucher', header: 'Voucher no.', sort: b => b.payment!.voucherNo, render: b => <span className="whitespace-nowrap font-semibold">{b.payment!.voucherNo}</span> },
    { key: 'date', header: 'Date', sort: b => b.payment!.date, render: b => <span className="whitespace-nowrap text-body">{fmtDate(b.payment!.date)}</span> },
    { key: 'bill', header: 'Payment no.', sort: b => b.billNo, render: b => <span className="whitespace-nowrap">{b.billNo}</span> },
    { key: 'vendor', header: 'Vendor', sort: b => b.vendor, render: b => <span className="block max-w-[230px] truncate">{b.vendor}</span> },
    { key: 'mode', header: 'Mode', sort: b => b.payment!.mode, render: b => <Pill tone="neutral">{b.payment!.mode}</Pill> },
    { key: 'ref', header: 'Reference', render: b => <span className="num whitespace-nowrap text-body">{b.payment!.ref}</span> },
    { key: 'amount', header: 'Amount', align: 'right', sort: b => b.amount, render: b => <span className="font-semibold">{inr(b.amount)}</span> },
  ];

  const short = paying ? f.balance < paying.amount : false;

  return (
    <>
      <PageHeader title="Payments" subtitle="Pay payments the Principal has approved. Each payment is posted to the ledger and gets a voucher." />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="amber" label="Awaiting payment" value={inr(sumOf(approved))} sub={approved.length ? `${approved.length} approved ${approved.length === 1 ? 'bill' : 'bills'}` : 'No approved payment is waiting'} icon={<Hourglass />} />
        <Stat tone="leaf" label="Paid this month" value={inr(sumOf(thisMonth))} sub={`${thisMonth.length} ${thisMonth.length === 1 ? 'payment' : 'payments'} in ${monthLabel}`} icon={<CalendarCheck />} />
        <Stat tone="leaf" label={`Paid in FY ${s.fy}`} value={inr(sumOf(paid))} sub={`${paid.length} ${paid.length === 1 ? 'bill' : 'bills'} paid and posted`} icon={<BadgeIndianRupee />} />
        <Stat solid tone="brand" label="College bank balance" value={inr(f.balance)} sub={BANK_LABEL.COLLEGE} icon={<Wallet />} />
      </div>

      <SectionTitle title="Approved, waiting for payment" note={approved.length ? 'Oldest approval first' : undefined} />
      {approved.length === 0 ? (
        <Card>
          <Empty icon={<CircleCheck />} title="Nothing is waiting for payment" body="Payments arrive here as soon as the Principal approves them. Until then there is nothing to pay." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {approved.map(b => {
            const days = Math.max(0, daysBetween(approvedOn(b), s.today));
            return (
              <div key={b.id} className="flex min-h-[212px] flex-col rounded-[26px] bg-sky-tint p-5">
                <div className="flex items-center gap-2">
                  <span className="text-[11.5px] font-bold uppercase tracking-[.1em] text-sky">{b.billNo}</span>
                  <span className="ml-auto text-[12px] text-body">{days === 0 ? 'Approved today' : `Approved ${days} ${days === 1 ? 'day' : 'days'} ago`}</span>
                </div>
                <div className="mt-2 truncate font-display text-[18px] font-semibold tracking-tight">{b.vendor}</div>
                <div className="mt-0.5 line-clamp-2 text-[13.5px] leading-snug text-body">{b.description}</div>
                <div className="mt-1 text-[12.5px] text-body">{headName(s, b.headId)}{b.subhead ? ` · ${b.subhead}` : ''}</div>
                <div className="mt-auto flex items-end gap-3 pt-4">
                  <div className="num font-display text-[24px] font-semibold leading-none tracking-tight">{inr(b.amount)}</div>
                  <Button size="sm" className="ml-auto" icon={<BadgeIndianRupee />} onClick={() => openPay(b.id)}>Process payment</Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SectionTitle title="Payment history" note="Every payment made from the college account this year" />
      <Card>
        <DataTable
          rows={paid}
          columns={columns}
          rowKey={b => b.id}
          pageSize={10}
          search={b => `${b.payment!.voucherNo} ${b.billNo} ${b.vendor} ${b.payment!.mode} ${b.payment!.ref} ${headName(s, b.headId)}`}
          placeholder="Search voucher, payment or vendor"
          onRowClick={b => setVoucherId(b.id)}
          toolbar={paid.length > 0 ? <Button size="sm" variant="soft" icon={<Download />} onClick={exportHistory}>Export</Button> : undefined}
          empty={<Empty icon={<ReceiptText />} title="No payments yet" body="Once you pay an approved payment, its voucher is listed here and the amount appears in the ledger." />}
        />
      </Card>

      {/* process a payment */}
      <Modal
        open={!!paying}
        onClose={() => setPayId(null)}
        title="Process payment"
        note={paying ? `${paying.billNo} · approved by the Principal on ${fmtDate(approvedOn(paying))}` : undefined}
        footer={paying ? (
          <>
            <Button variant="ghost" onClick={() => setPayId(null)}>Cancel</Button>
            <Button variant="success" icon={<Check />} onClick={pay}>Pay {inr(paying.amount)}</Button>
          </>
        ) : undefined}
      >
        {paying && (
          <div className="grid gap-4">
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
                <span>Head <b className="font-semibold text-ink">{headName(s, paying.headId)}{paying.subhead ? ` · ${paying.subhead}` : ''}</b></span>
                <span>Invoice <b className="font-semibold text-ink">{paying.invoiceNo || '—'}</b></span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Payment date" hint="Payments are dated today.">
                <ReadOnly>{fmtDate(s.today)}</ReadOnly>
              </Field>
              <Field label="Payment mode">
                <Select value={mode} onChange={e => setMode(e.target.value)}>
                  {MODES.map(m => <option key={m} value={m}>{m}</option>)}
                </Select>
              </Field>
              <Field label="Bank account">
                <ReadOnly>{BANK_ACCOUNT}</ReadOnly>
              </Field>
              <Field label="Transaction reference" hint={REF_HINT[mode]}>
                <Input value={ref} onChange={e => setRef(e.target.value)} placeholder={mode === 'Cheque' ? 'Cheque number' : 'Reference number'} />
              </Field>
            </div>

            <div className="rounded-tile bg-ground p-4">
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-mute">Ledger entry that will be posted</div>
              <EntryTable s={s} bill={paying} />
              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl bg-white px-4 py-3 text-[13.5px]">
                <span className="text-body">Bank balance now <b className="num ml-1 font-semibold text-ink">{inr(f.balance)}</b></span>
                <span className="text-body">After this payment <b className={cx('num ml-1 font-semibold', short ? 'text-rose-deep' : 'text-ink')}>{inr(f.balance - paying.amount)}</b></span>
              </div>
            </div>
            {short && (
              <div className="flex items-start gap-2.5 rounded-tile bg-rose-tint p-4 text-[13.5px] font-medium leading-snug text-rose-deep">
                <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
                <span>The college account does not have enough balance for this payment. It can be paid after the next sanction is posted.</span>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* voucher */}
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
    </>
  );
}
