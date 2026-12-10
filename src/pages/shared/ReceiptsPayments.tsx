// Receipts and payments account: the year's statement of one account in the classic two-sided form.
// Opening balance and everything received on the left, everything paid and the closing balance on the right.
// Every figure is read from the ledger, so the two sides always come to the same total.
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Check, CircleAlert, Download, Info, Printer, Vault, Wallet } from 'lucide-react';
import { useStore } from '../../lib/store';
import type { Fund } from '../../lib/types';
import { ACC, BANK_LABEL, BANK_OF, FUND_LABEL } from '../../lib/seed';
import { ledger, receiptsPaymentsAccount } from '../../lib/selectors';
import { downloadCsv, fmtDate, fyMonthIndex, fyStart, inr } from '../../lib/format';
import { PageHeader } from '../../layout/PageHeader';
import { Button, Card, CardTitle, Select, Stat, Tabs, cx } from '../../ui';

const MONTH_NAMES = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March'];
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface Line { key: string; label: string; amount: number; count: number }

/** One line of a side: what it is, how many entries make it up, and the amount. */
function Row({ label, note, amount, tint }: { label: string; note?: string; amount: number; tint?: string }) {
  return (
    <div className={cx('flex items-baseline gap-3 px-4 py-3', tint && `rounded-2xl ${tint}`)}>
      <span className="min-w-0">
        <span className={cx('text-[14.5px]', tint ? 'font-semibold text-ink' : 'font-medium text-ink')}>{label}</span>
        {note && <span className="ml-2 whitespace-nowrap text-xs text-mute">{note}</span>}
      </span>
      <span className={cx('num ml-auto whitespace-nowrap', tint ? 'font-display text-[16px] font-semibold' : 'text-[14.5px] font-semibold')}>{inr(amount)}</span>
    </div>
  );
}
function TotalRow({ amount, agrees }: { amount: number; agrees: boolean }) {
  return (
    <div className={cx('mt-2 flex items-baseline gap-3 rounded-2xl px-4 py-3.5', agrees ? 'bg-leaf-tint' : 'bg-rose-tint')}>
      <span className="font-display text-[15px] font-bold">Total</span>
      <span className="num ml-auto whitespace-nowrap font-display text-[19px] font-bold tracking-tight">{inr(amount)}</span>
    </div>
  );
}
const Nothing = ({ children }: { children: ReactNode }) => <div className="px-4 py-3 text-[14px] text-mute">{children}</div>;

export default function ReceiptsPayments() {
  const s = useStore();
  const [params] = useSearchParams();
  const role = s.role;

  // Which account this desk sees. Only the Principal can switch.
  const [picked, setPicked] = useState<Fund>(() => (params.get('account') === 'hostel' ? 'HOSTEL' : 'COLLEGE'));
  const fund: Fund = role === 'WARDEN' ? 'HOSTEL' : role === 'PRINCIPAL' ? picked : 'COLLEGE';
  const account = FUND_LABEL[fund].toLowerCase();

  // "As on": today, or the last day of any earlier month of the financial year, newest first.
  const monthEnds = useMemo(() => {
    const startYear = +s.fy.slice(0, 4);
    const out: { date: string; label: string }[] = [];
    for (let i = fyMonthIndex(s.today) - 1; i >= 0; i--) {
      const month = (i + 3) % 12;
      const year = startYear + (i + 3 >= 12 ? 1 : 0);
      const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
      if (date < s.today) out.push({ date, label: `${fmtDate(date)} · end of ${MONTH_NAMES[i]}` });
    }
    return out;
  }, [s.fy, s.today]);
  const [asOn, setAsOn] = useState('today');
  const upTo = monthEnds.some(m => m.date === asOn) ? asOn : s.today;
  const isToday = upTo === s.today;

  const rp = useMemo(() => receiptsPaymentsAccount(s, fund, upTo), [s, fund, upTo]);

  // Receipts are named by their receipt head, exactly as on the Receipts page.
  const receiptLines: Line[] = useMemo(() => rp.receipts.map(l => ({
    key: l.account, label: s.receiptHeads.find(h => h.fund === fund && h.account === l.account)?.name ?? l.label, amount: l.amount, count: l.count,
  })), [rp, s.receiptHeads, fund]);

  // Payments are named by their head. The hostel keeps all its payments in one ledger account, so that line is
  // opened out by category from the same ledger entries; if the two ever differ, the single line is shown instead.
  const paymentLines: Line[] = useMemo(() => rp.payments.flatMap(l => {
    if (l.account !== ACC.HOSTEL_EXPENSE) return [{ key: l.account, label: l.label, amount: l.amount, count: l.count }];
    const whole: Line = { key: l.account, label: 'Hostel payments', amount: l.amount, count: l.count };
    const parts = new Map<string, Line>();
    for (const j of s.journals) {
      if (j.fund !== fund || j.kind === 'Opening' || j.date > upTo) continue;
      const amount = sum(j.lines.filter(x => x.account === ACC.HOSTEL_EXPENSE).map(x => x.debit));
      if (!(amount > 0)) continue;
      const category = (j.refType === 'Expense' ? s.expenses.find(e => e.id === j.refId)?.category : undefined) ?? 'Other hostel payments';
      const part = parts.get(category) ?? { key: `${l.account}-${category}`, label: category, amount: 0, count: 0 };
      part.amount += amount;
      part.count += 1;
      parts.set(category, part);
    }
    const list = [...parts.values()].sort((a, b) => b.amount - a.amount);
    return list.length > 0 && sum(list.map(p => p.amount)) === l.amount ? list : [whole];
  }), [rp, s.journals, s.expenses, fund, upTo]);

  const receiptsSide = rp.opening + rp.totalReceipts;
  const paymentsSide = rp.totalPayments + rp.closing;
  const agrees = receiptsSide === paymentsSide;
  // The closing balance must also be the balance of the account's bank ledger on the same day.
  const bookBalance = useMemo(() => ledger(s, BANK_OF[fund], undefined, upTo).closing, [s, fund, upTo]);
  const matchesLedger = rp.closing === bookBalance;
  const receiptEntries = sum(rp.receipts.map(l => l.count));
  const paymentEntries = sum(rp.payments.map(l => l.count));
  const period = `${fmtDate(fyStart(s.fy))} to ${fmtDate(upTo)}`;

  const exportCsv = () => {
    const left: (string | number)[][] = [['Opening balance', '', rp.opening], ...receiptLines.map(l => [l.label, l.count, l.amount])];
    const right: (string | number)[][] = [...paymentLines.map(l => [l.label, l.count, l.amount]), ['Closing balance', '', rp.closing]];
    const height = Math.max(left.length, right.length);
    downloadCsv(`receipts-and-payments-${fund.toLowerCase()}-${upTo}.csv`, [
      ['Receipts and payments account', FUND_LABEL[fund], `FY ${s.fy}`, `As on ${fmtDate(upTo)}`],
      [],
      ['Receipts', 'Entries', 'Amount', '', 'Payments', 'Entries', 'Amount'],
      ...Array.from({ length: height }, (_, i) => [...(left[i] ?? ['', '', '']), '', ...(right[i] ?? ['', '', ''])]),
      ['Total', '', receiptsSide, '', 'Total', '', paymentsSide],
    ]);
  };

  return (
    <>
      {/* When printing, only the statement goes on paper. */}
      <style>{'@media print { body * { visibility: hidden !important; } #rp-statement, #rp-statement * { visibility: visible !important; } #rp-statement { position: absolute; left: 0; top: 0; width: 100%; padding: 16px; -webkit-print-color-adjust: exact; print-color-adjust: exact; } }'}</style>

      <PageHeader title="Receipts and payments account" subtitle={`What came into the ${account} and what went out of it, from ${period}.`}>
        <Button variant="soft" icon={<Download />} onClick={exportCsv}>Export</Button>
        <Button icon={<Printer />} onClick={() => window.print()}>Print</Button>
      </PageHeader>

      <div className="mb-3 flex flex-wrap items-center gap-3">
        {role === 'PRINCIPAL' && <Tabs<Fund> value={fund} onChange={setPicked} tabs={[{ id: 'COLLEGE', label: FUND_LABEL.COLLEGE }, { id: 'HOSTEL', label: FUND_LABEL.HOSTEL }]} />}
        <span className="text-[13.5px] text-body">{FUND_LABEL[fund]} · {BANK_LABEL[fund]}</span>
        <div className="ml-auto flex items-center gap-2.5 rounded-full bg-white py-1.5 pl-4 pr-1.5 text-[13px] font-semibold text-body">
          As on
          <Select aria-label="As on" className="!w-auto min-w-[230px] !rounded-full !py-2 text-sm" value={isToday ? 'today' : upTo} onChange={e => setAsOn(e.target.value)}>
            <option value="today">Today · {fmtDate(s.today)}</option>
            {monthEnds.map(m => <option key={m.date} value={m.date}>{m.label}</option>)}
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="sky" label="Opening balance" value={inr(rp.opening)} sub={`Brought forward on ${fmtDate(fyStart(s.fy))}`} icon={<Vault />} />
        <Stat tone="leaf" label="Receipts" value={inr(rp.totalReceipts)} sub={receiptEntries ? `${plural(receiptEntries, 'entry', 'entries')} under ${plural(receiptLines.length, 'head', 'heads')}` : 'Nothing received yet'} icon={<ArrowDownLeft />} />
        <Stat tone="amber" label="Payments" value={inr(rp.totalPayments)} sub={paymentEntries ? `${plural(paymentEntries, 'entry', 'entries')} under ${plural(paymentLines.length, 'head', 'heads')}` : 'Nothing paid yet'} icon={<ArrowUpRight />} />
        <Stat solid tone={fund === 'HOSTEL' ? 'leaf' : 'brand'} label="Closing balance" value={inr(rp.closing)} sub={isToday ? `In the ${account} today` : `In the ${account} on ${fmtDate(upTo)}`} icon={<Wallet />} />
      </div>

      <div id="rp-statement" className="mt-4">
        <div className="mb-4 hidden print:block">
          <div className="font-display text-[20px] font-semibold">Thanthai Periyar Government Institute of Technology</div>
          <div className="text-[14px] text-body">Receipts and payments account · {FUND_LABEL[fund]} · FY {s.fy} · {period}</div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 print:grid-cols-2">
          <Card className="flex flex-col">
            <CardTitle title="Receipts" note="Opening balance and money received">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-leaf text-white"><ArrowDownLeft className="h-[18px] w-[18px]" /></span>
            </CardTitle>
            <Row label="Opening balance" note={`On ${fmtDate(fyStart(s.fy))}`} amount={rp.opening} tint="bg-sky-tint" />
            <div className="mt-1">
              {receiptLines.length === 0
                ? <Nothing>Nothing received yet.</Nothing>
                : receiptLines.map(l => <Row key={l.key} label={l.label} note={plural(l.count, 'entry', 'entries')} amount={l.amount} />)}
            </div>
            <div className="mt-auto pt-3">
              <TotalRow amount={receiptsSide} agrees={agrees} />
            </div>
          </Card>

          <Card className="flex flex-col">
            <CardTitle title="Payments" note="Money paid out and closing balance">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-coral text-white"><ArrowUpRight className="h-[18px] w-[18px]" /></span>
            </CardTitle>
            <div>
              {paymentLines.length === 0
                ? <Nothing>Nothing paid yet.</Nothing>
                : paymentLines.map(l => <Row key={l.key} label={l.label} note={plural(l.count, 'entry', 'entries')} amount={l.amount} />)}
            </div>
            <div className="mt-auto pt-3">
              <Row label="Closing balance" note={`On ${fmtDate(upTo)}`} amount={rp.closing} tint={fund === 'HOSTEL' ? 'bg-leaf-tint' : 'bg-brand-tint'} />
              <TotalRow amount={paymentsSide} agrees={agrees} />
            </div>
          </Card>
        </div>

        <div className={cx('mt-3 flex flex-wrap items-center gap-3 rounded-tile px-5 py-3.5', agrees && matchesLedger ? 'bg-leaf-tint' : 'bg-rose-tint')}>
          <span className={cx('grid h-9 w-9 flex-none place-items-center rounded-xl text-white', agrees && matchesLedger ? 'bg-leaf' : 'bg-rose')}>
            {agrees && matchesLedger ? <Check className="h-[17px] w-[17px]" /> : <CircleAlert className="h-[17px] w-[17px]" />}
          </span>
          <div className="min-w-0 flex-1 text-[14px]">
            <b className="font-display text-[15.5px] font-semibold">{agrees ? (matchesLedger ? 'Both sides agree' : 'The closing balance does not match the ledger') : 'The two sides do not agree'}</b>
            <span className="ml-2 text-body">
              {!agrees ? `Receipts come to ${inr(receiptsSide)} and payments to ${inr(paymentsSide)}, a difference of ${inr(Math.abs(receiptsSide - paymentsSide))}. Check the day book for an entry that is out of balance.`
                : !matchesLedger ? `The statement closes at ${inr(rp.closing)} but the ledger shows ${inr(bookBalance)}. Check the general ledger for the ${account}.`
                  : `Opening balance and receipts come to ${inr(receiptsSide)}, the same as payments and closing balance.`}
            </span>
          </div>
        </div>

        <div className="mt-3 flex items-start gap-3 px-1 text-[13.5px] leading-relaxed text-body">
          <Info className="mt-0.5 h-4 w-4 flex-none text-brand" />
          <span>This statement is built from the ledger, so it always matches the general ledger and the trial balance.</span>
        </div>
      </div>
    </>
  );
}
