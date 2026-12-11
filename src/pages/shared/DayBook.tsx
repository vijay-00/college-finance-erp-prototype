// Day book: every voucher posted on one day, in the order the office would write them up.
import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, BookText, CalendarDays, Check, ChevronLeft, ChevronRight, Download, Scale } from 'lucide-react';
import { useStore } from '../../lib/store';
import { booksDesks, useBooks } from '../../components/AccountPicker';
import type { Fund, Journal } from '../../lib/types';
import { accountLabel, accountName, deskOf } from '../../lib/selectors';
import { downloadCsv, fmtDate, fmtDay, inr } from '../../lib/format';
import { Button, Card, CardTitle, DataTable, Empty, Input, Pill, Stat, cx, type Column } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';
import { VoucherModal } from './GeneralLedger';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const debitOf = (j: Journal) => sum(j.lines.map(l => l.debit));
const creditOf = (j: Journal) => sum(j.lines.map(l => l.credit));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The account a voucher belongs to: green for a hostel account, violet for a college account. */
function AccountPill({ fund }: { fund: Fund }) {
  const hostel = useStore(st => deskOf(st, fund) === 'HOSTEL');
  const name = useStore(st => accountLabel(st, fund));
  return <Pill tone={hostel ? 'leaf' : 'brand'}>{name}</Pill>;
}

const NAV_BUTTON = 'grid h-11 w-11 flex-none place-items-center rounded-full bg-ground text-ink transition hover:bg-brand-tint hover:text-brand disabled:opacity-40 disabled:hover:bg-ground disabled:hover:text-ink';

export default function DayBook() {
  // the Superintendent's day book is the college office's vouchers only
  const s = useBooks();
  const journals = s.journals;
  const collegeOnly = booksDesks(s.role).length === 1;

  /** Every date that has at least one voucher, oldest first, with its count and value. */
  const days = useMemo(() => {
    const m = new Map<string, { date: string; count: number; amount: number }>();
    for (const j of journals) {
      const d = m.get(j.date) ?? { date: j.date, count: 0, amount: 0 };
      d.count += 1;
      d.amount += debitOf(j);
      m.set(j.date, d);
    }
    return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [journals]);

  const latest = useMemo(() => [...days].reverse().find(d => d.date <= s.today)?.date ?? s.today, [days, s.today]);
  // Empty means "the latest day with entries", so the page keeps up when a new voucher is posted.
  const [picked, setPicked] = useState('');
  const date = picked || latest;
  const [voucher, setVoucher] = useState<Journal | null>(null);

  const prev = [...days].reverse().find(d => d.date < date)?.date;
  const next = days.find(d => d.date > date)?.date;

  const day = useMemo(() => {
    const all = journals.filter(j => j.date === date);
    return {
      all,
      receipts: all.filter(j => j.kind === 'Receipt'),
      payments: all.filter(j => j.kind === 'Payment'),
      others: all.filter(j => j.kind !== 'Receipt' && j.kind !== 'Payment'),
      debit: sum(all.map(debitOf)),
      credit: sum(all.map(creditOf)),
    };
  }, [journals, date]);
  const balanced = day.debit === day.credit;
  const openings = day.others.filter(j => j.kind === 'Opening').length;

  const sideNames = (j: Journal, side: 'debit' | 'credit') => j.lines.filter(l => l[side] > 0).map(l => accountName(s, l.account)).join(', ');

  // the first column is named after the section: Receipt voucher, Payment voucher, or Voucher no for journal and contra entries
  const columnsFor = (voucherHeader: string): Column<Journal>[] => [
    { key: 'voucher', header: voucherHeader, render: j => <span className="num whitespace-nowrap font-semibold text-brand">{j.voucherNo}</span>, sort: j => j.voucherNo },
    { key: 'fund', header: 'Account', render: j => <AccountPill fund={j.fund} />, sort: j => accountLabel(s, j.fund) },
    { key: 'narration', header: 'Narration', render: j => <span className="block min-w-[220px] text-body">{j.narration}</span> },
    { key: 'debit', header: 'Debit account', render: j => <span className="font-medium">{sideNames(j, 'debit')}</span>, sort: j => sideNames(j, 'debit') },
    { key: 'credit', header: 'Credit account', render: j => <span className="font-medium">{sideNames(j, 'credit')}</span>, sort: j => sideNames(j, 'credit') },
    { key: 'amount', header: 'Amount', align: 'right', render: j => <span className="whitespace-nowrap font-semibold">{inr(debitOf(j))}</span>, sort: j => debitOf(j) },
  ];
  const columns = columnsFor('Voucher no');
  const otherColumns: Column<Journal>[] = [
    columns[0],
    { key: 'kind', header: 'Type', render: j => <Pill tone={j.kind === 'Opening' ? 'brand' : 'sky'}>{j.kind}</Pill>, sort: j => j.kind },
    ...columns.slice(1),
  ];

  const exportCsv = () => {
    downloadCsv(`day-book-${date}.csv`, [
      ['Day book', fmtDate(date)],
      [],
      ['Voucher no', 'Date', 'Type', 'Account', 'Narration', 'Debit account', 'Credit account', 'Amount'],
      ...day.all.map(j => [j.voucherNo, j.date, j.kind, accountLabel(s, j.fund), j.narration, sideNames(j, 'debit'), sideNames(j, 'credit'), debitOf(j)]),
      ['', '', '', '', '', '', 'Total debit', day.debit],
      ['', '', '', '', '', '', 'Total credit', day.credit],
    ]);
  };

  // Seven days with entries around the chosen day, oldest on the left.
  const nearby = useMemo(() => {
    const at = days.findIndex(d => d.date >= date);
    const centre = at === -1 ? days.length - 1 : at;
    const start = Math.max(0, Math.min(centre - 3, days.length - 7));
    return days.slice(start, start + 7);
  }, [days, date]);

  // What each bank account received and paid out on this day. Money moved between two accounts shows on both.
  const movement = s.accounts.map(a => {
    const lines = day.all.filter(j => j.kind !== 'Opening').flatMap(j => j.lines.filter(l => l.account === a.bank));
    return { fund: a.id, name: a.name, hostel: a.desk === 'HOSTEL', received: sum(lines.map(l => l.debit)), paid: sum(lines.map(l => l.credit)) };
  }).filter(m => m.received > 0 || m.paid > 0);

  /** Totals row of a section: every voucher of the day in it, not only the page shown. */
  const totalRow = (rows: Journal[]) => ({
    voucher: 'Total',
    narration: <span className="font-sans text-[13px] font-normal text-body">{plural(rows.length, 'voucher', 'vouchers')}</span>,
    amount: inr(sum(rows.map(debitOf))),
  });
  const section = (title: string, note: string, icon: ReactNode, iconClass: string, rows: Journal[], cols: Column<Journal>[], emptyText: string, totals = false) => (
    <Card>
      <CardTitle title={title} note={note}>
        {rows.length > 0 && <span className="num font-display text-[17px] font-semibold">{inr(sum(rows.map(debitOf)))}</span>}
        <span className={cx('grid h-10 w-10 place-items-center rounded-2xl text-white [&>svg]:h-[18px] [&>svg]:w-[18px]', iconClass)}>{icon}</span>
      </CardTitle>
      {rows.length === 0
        ? <div className="rounded-2xl bg-ground px-4 py-3.5 text-[14px] text-body">{emptyText}</div>
        : <DataTable rows={rows} columns={cols} rowKey={j => j.id} onRowClick={setVoucher} pageSize={6} footer={totals ? totalRow(rows) : undefined} />}
    </Card>
  );

  return (
    <>
      <PageHeader title="Day book" subtitle={`All vouchers posted on one day, across ${collegeOnly ? 'the college accounts' : 'all accounts'}.`}>
        <Button variant="soft" icon={<Download />} disabled={day.all.length === 0} onClick={exportCsv}>Export CSV</Button>
      </PageHeader>

      <Card className="!p-4">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" aria-label="Previous day with entries" title={prev ? `Go to ${fmtDate(prev)}` : 'No earlier entries'} disabled={!prev} onClick={() => prev && setPicked(prev)} className={NAV_BUTTON}><ChevronLeft className="h-[18px] w-[18px]" /></button>
          <div className="flex items-center gap-3 px-1">
            <span className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-brand text-white"><CalendarDays className="h-[18px] w-[18px]" /></span>
            <div>
              <div className="font-display text-[20px] font-semibold leading-tight tracking-tight">{fmtDay(date)}</div>
              <div className="text-[13px] text-body">{day.all.length === 0 ? 'No vouchers on this day' : `${plural(day.all.length, 'voucher', 'vouchers')} posted`}{date === s.today ? ' · today' : ''}</div>
            </div>
          </div>
          <button type="button" aria-label="Next day with entries" title={next ? `Go to ${fmtDate(next)}` : 'No later entries'} disabled={!next} onClick={() => next && setPicked(next)} className={NAV_BUTTON}><ChevronRight className="h-[18px] w-[18px]" /></button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {date !== latest && <Button variant="ghost" size="sm" onClick={() => setPicked('')}>Latest entries</Button>}
            <label className="flex items-center gap-2 text-[13px] font-semibold text-body">Go to date
              <Input type="date" className="w-[170px] py-2.5" value={date} max={s.today} onChange={e => setPicked(e.target.value)} />
            </label>
          </div>
        </div>
        {nearby.length > 0 && (
          <div className="scroll-thin mt-3 overflow-x-auto">
            <div className="grid min-w-[760px] grid-cols-7 gap-2">
              {nearby.map(d => {
                const active = d.date === date;
                return (
                  <button key={d.date} type="button" aria-pressed={active} title={`Open the day book for ${fmtDate(d.date)}`} onClick={() => setPicked(d.date)}
                    className={cx('rounded-2xl px-3.5 py-2.5 text-left transition', active ? 'bg-brand text-white' : 'bg-ground hover:bg-brand-tint')}>
                    <span className="block text-[13.5px] font-semibold">{fmtDate(d.date)}</span>
                    <span className={cx('block text-xs', active ? 'text-white/80' : 'text-mute')}>{plural(d.count, 'voucher', 'vouchers')}</span>
                    <span className="num mt-1 block font-display text-[14.5px] font-semibold">{inr(d.amount)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="leaf" label="Receipts" value={inr(sum(day.receipts.map(debitOf)))} sub={plural(day.receipts.length, 'receipt voucher', 'receipt vouchers')} icon={<ArrowDownLeft />} />
        <Stat tone="amber" label="Payments" value={inr(sum(day.payments.map(debitOf)))} sub={plural(day.payments.length, 'payment voucher', 'payment vouchers')} icon={<ArrowUpRight />} />
        <Stat tone="sky" label="Journal and contra entries" value={day.others.length} sub={openings > 0 ? `Includes ${plural(openings, 'opening entry', 'opening entries')}` : 'Adjustments and transfers'} icon={<ArrowLeftRight />} />
        <Stat tone="brand" solid label="Day's total debit and credit" value={inr(day.debit)}
          sub={<span className="flex flex-wrap items-center gap-2"><span>Credit {inr(day.credit)}</span>
            <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-px text-[11.5px] font-bold', balanced ? 'bg-white text-leaf' : 'bg-rose-tint text-rose-deep')}>{balanced && <Check className="h-3 w-3" />}{balanced ? 'Balanced' : 'Not balanced'}</span></span>}
          icon={<Scale />} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-7 gap-y-1.5 rounded-[26px] bg-white px-6 py-3.5 text-[13.5px] text-body">
        <b className="mr-auto font-display text-[15px] font-semibold text-ink">Bank movement on this day</b>
        {movement.length === 0 && <span>No money came into or went out of any account.</span>}
        {movement.map(m => (
          <span key={m.fund} className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-2 font-semibold text-ink"><span className={cx('h-2.5 w-2.5 rounded-full', m.hostel ? 'bg-leaf' : 'bg-brand')} />{m.name}</span>
            <span>Received<b className="num ml-1.5 font-display text-[15px] font-semibold text-ink">{inr(m.received)}</b></span>
            <span>Paid out<b className="num ml-1.5 font-display text-[15px] font-semibold text-ink">{inr(m.paid)}</b></span>
          </span>
        ))}
      </div>

      <div className="mt-4 space-y-4">
        {day.all.length === 0 ? (
          <Card>
            <Empty icon={<BookText />} title={`No entries on ${fmtDate(date)}`} body="Nothing was posted to the ledger on this day. Jump to the nearest day that has vouchers.">
              <div className="flex flex-wrap justify-center gap-2">
                {prev && <Button variant="soft" icon={<ChevronLeft />} onClick={() => setPicked(prev)}>{fmtDate(prev)}</Button>}
                {next && <Button variant="soft" onClick={() => setPicked(next)}>{fmtDate(next)}<ChevronRight className="h-4 w-4" /></Button>}
              </div>
            </Empty>
          </Card>
        ) : (
          <>
            {section('Receipts', 'Money received into a bank account.', <ArrowDownLeft />, 'bg-leaf', day.receipts, columnsFor('Receipt voucher'), 'No receipts were posted on this day.', true)}
            {section('Payments', 'Money paid out of a bank account.', <ArrowUpRight />, 'bg-coral', day.payments, columnsFor('Payment voucher'), 'No payments were posted on this day.', true)}
            {section('Journal and contra entries', 'Opening balances, adjustments and money moved between accounts.', <ArrowLeftRight />, 'bg-sky', day.others, otherColumns, 'No journal or contra entries were posted on this day.')}
          </>
        )}
      </div>

      <VoucherModal journal={voucher} onClose={() => setVoucher(null)} />
    </>
  );
}
