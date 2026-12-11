// General ledger: every account, its entries and a running balance — all read from posted journals.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, BookOpen, Check, Download, Search, Wallet } from 'lucide-react';
import { useStore } from '../../lib/store';
import { useBooks } from '../../components/AccountPicker';
import type { Data, Journal, JournalKind } from '../../lib/types';
import { accountBalance, accountCodes, accountLabel, accountName, accountOf, deskOf, ledger } from '../../lib/selectors';
import { ACC } from '../../lib/seed';
import { downloadCsv, fmtDate, fyStart, inr, quarterOf } from '../../lib/format';
import { Button, Card, CardTitle, Empty, Input, KeyValue, Modal, Pill, Stat, cx, type Tone } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// Grouped as the golden rules read them: what the college has, what it is owed, what it holds for others, its own funds, income, expenses.
const GROUPS: { test: (code: string) => boolean; label: string }[] = [
  { test: c => c[0] === '1' && c !== ACC.ADVANCES, label: 'Bank accounts' },
  { test: c => c === ACC.ADVANCES, label: 'Advances owed by staff' },
  { test: c => c[0] === '2', label: 'Held for others' },
  { test: c => c[0] === '3', label: 'Opening balances' },
  { test: c => c[0] === '4', label: 'Income' },
  { test: c => c[0] === '5', label: 'Expenses' },
];
const groupLabel = (code: string) => GROUPS.find(g => g.test(code))?.label ?? 'Other accounts';

const KIND_TONE: Record<JournalKind, Tone> = { Opening: 'brand', Receipt: 'leaf', Payment: 'neutral', Journal: 'sky', Contra: 'sky' };

/** What a voucher was raised for, in the office's own reference numbers. */
function referenceOf(d: Data, j: Journal): string {
  switch (j.refType) {
    case 'Payment': { const b = d.bills.find(x => x.id === j.refId); return b ? `Payment ${b.billNo}` : 'Payment'; }
    case 'Sanction': { const x = d.sanctions.find(y => y.id === j.refId); return x ? `Block Grant · sanction order ${x.refNo}` : 'Block Grant received'; }
    case 'Collection': { const c = d.collections.find(x => x.id === j.refId); return c ? `Hostel receipt ${c.receiptNo}` : 'Hostel receipt'; }
    case 'Expense': { const e = d.expenses.find(x => x.id === j.refId); return e ? `Hostel payment ${e.expNo}` : 'Hostel payment'; }
    case 'Receipt': { const r = d.receipts.find(x => x.id === j.refId); return r ? `Receipt ${r.receiptNo}` : 'Receipt'; }
    case 'Transfer': { const x = d.transfers.find(y => y.id === j.refId); return x ? `Transfer between accounts ${x.transferNo}` : 'Transfer between accounts'; }
    case 'BankLine': return 'Bank statement line';
    case 'Opening': return 'Balance brought forward';
    default: return j.refType || 'Not linked to a record';
  }
}

/** Both sides of one journal entry. Shared by the ledger, the day book and bank reconciliation. */
export function VoucherModal({ journal, onClose }: { journal: Journal | null; onClose: () => void }) {
  const s = useStore();
  const debit = journal ? sum(journal.lines.map(l => l.debit)) : 0;
  const credit = journal ? sum(journal.lines.map(l => l.credit)) : 0;
  const hostel = journal ? deskOf(s, journal.fund) === 'HOSTEL' : false;
  // Money moved between two accounts belongs to both of them.
  const moved = journal?.refType === 'Transfer' ? s.transfers.find(x => x.id === journal.refId) : undefined;
  return (
    <Modal open={!!journal} onClose={onClose} title={journal ? `Voucher ${journal.voucherNo}` : 'Voucher'} note="Both sides of this ledger entry." footer={<Button variant="soft" onClick={onClose}>Close</Button>}>
      {journal && (
        <div className="space-y-5">
          <div className={cx('flex flex-wrap items-center gap-4 rounded-tile p-5', hostel ? 'bg-leaf-tint' : 'bg-brand-tint')}>
            <div className={cx('grid h-12 w-12 flex-none place-items-center rounded-2xl text-white', hostel ? 'bg-leaf' : 'bg-brand')}><BookOpen className="h-5 w-5" /></div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-body">{moved ? `${accountLabel(s, moved.from)} to ${accountLabel(s, moved.to)}` : accountLabel(s, journal.fund)}</div>
              <div className="num font-display text-[26px] font-semibold leading-tight tracking-tight">{inr(debit)}</div>
            </div>
            <div className="ml-auto flex flex-col items-end gap-1.5">
              <Pill tone={KIND_TONE[journal.kind]}>{journal.kind}</Pill>
              {debit === credit
                ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-leaf"><Check className="h-3.5 w-3.5" />Debit equals credit</span>
                : <span className="text-xs font-semibold text-rose-deep">Debit and credit differ</span>}
            </div>
          </div>
          <KeyValue items={[
            ['Voucher no', journal.voucherNo],
            ['Date', fmtDate(journal.date)],
            ['Voucher type', journal.kind],
            ['Raised for', referenceOf(s, journal)],
          ]} />
          <div>
            <div className="text-xs font-semibold text-mute">Narration</div>
            <div className="mt-1 rounded-2xl bg-ground px-4 py-3 text-[14.5px] text-ink">{journal.narration}</div>
          </div>
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-[14px]">
              <thead>
                <tr>
                  {['Code', 'Ledger account', 'Debit', 'Credit'].map((h, i) => (
                    <th key={h} className={cx('whitespace-nowrap bg-ground px-3.5 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl', i > 1 ? 'text-right' : 'text-left')}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {journal.lines.map((l, i) => (
                  <tr key={i}>
                    <td className="num px-3.5 py-3 text-body">{l.account}</td>
                    <td className="px-3.5 py-3 font-medium">{accountName(s, l.account)}</td>
                    <td className="num px-3.5 py-3 text-right">{l.debit ? inr(l.debit) : <span className="text-mute">—</span>}</td>
                    <td className="num px-3.5 py-3 text-right">{l.credit ? inr(l.credit) : <span className="text-mute">—</span>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="rounded-l-xl bg-ground px-3.5 py-3" />
                  <td className="bg-ground px-3.5 py-3 font-display font-semibold">Total</td>
                  <td className="num bg-ground px-3.5 py-3 text-right font-display font-semibold">{inr(debit)}</td>
                  <td className="num rounded-r-xl bg-ground px-3.5 py-3 text-right font-display font-semibold">{inr(credit)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Balance({ n, onSolid }: { n: number; onSolid?: boolean }) {
  return (
    <span className="num whitespace-nowrap">
      {inr(Math.abs(n))}
      {n !== 0 && <span className={cx('ml-1 text-[11.5px] font-bold', onSolid ? 'text-white/80' : 'text-mute')}>{n > 0 ? 'Dr' : 'Cr'}</span>}
    </span>
  );
}
const balanceText = (n: number) => (n === 0 ? inr(0) : `${inr(Math.abs(n))} ${n > 0 ? 'Dr' : 'Cr'}`);

const quarterStart = (iso: string) => {
  const y = +iso.slice(0, 4);
  const q = quarterOf(iso);
  return q === 1 ? `${y}-04-01` : q === 2 ? `${y}-07-01` : q === 3 ? `${y}-10-01` : `${y}-01-01`;
};

const TH = 'whitespace-nowrap bg-ground px-3 py-2.5 text-[11.5px] font-bold uppercase tracking-wider text-mute first:rounded-l-xl last:rounded-r-xl';

export default function GeneralLedger() {
  // the Superintendent sees the college office's ledger accounts only
  const s = useBooks();
  const [params, setParams] = useSearchParams();
  const codes = useMemo(() => accountCodes(s), [s]);
  // A link such as …/ledger?account=5005 (from the trial balance) opens that ledger account.
  // The id of a bank account (as in …/ledger?account=A-SPF) opens that account's bank ledger.
  const asked = params.get('account');
  const wanted = asked ? accountOf(s, asked)?.bank ?? asked : null;
  const [picked, setPicked] = useState<string>(wanted ?? ACC.COLLEGE_BANK);
  useEffect(() => { if (wanted) setPicked(wanted); }, [wanted]);
  const code = codes.includes(picked) ? picked : codes.includes(ACC.COLLEGE_BANK) ? ACC.COLLEGE_BANK : codes[0] ?? '';

  // Keep the chosen account in view inside the scrolling list (it may be far down when a link opens it).
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = listRef.current;
    const el = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!box || !el) return;
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (r.top < b.top) box.scrollTop -= b.top - r.top + 8;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom + 8;
  }, [code]);

  const yearStart = fyStart(s.fy);
  // Empty means "start of the financial year" and "today", so the range follows the demo clock.
  const [fromPick, setFromPick] = useState('');
  // a link from the trial balance carries its "as on" date, so the ledger shows the same balance
  const [toPick, setToPick] = useState(params.get('to') ?? '');
  const from = fromPick || yearStart;
  const to = toPick || s.today;
  const [q, setQ] = useState('');
  const [voucher, setVoucher] = useState<Journal | null>(null);

  const balances = useMemo(() => new Map(codes.map(c => [c, accountBalance(s, c)])), [s, codes]);
  const grouped = useMemo(() => {
    const labels = [...GROUPS.map(g => g.label), 'Other accounts'];
    return labels.map(label => ({ label, codes: codes.filter(c => groupLabel(c) === label) })).filter(g => g.codes.length > 0);
  }, [codes]);

  const view = useMemo(() => {
    const l = ledger(s, code, from, to);
    // Opening vouchers inside the range are shown as the opening balance, the same split the trial balance uses.
    const openingRows = l.rows.filter(r => r.journal.kind === 'Opening');
    const entries = l.rows.filter(r => r.journal.kind !== 'Opening');
    return {
      opening: l.opening + sum(openingRows.map(r => r.debit - r.credit)),
      openingVoucher: openingRows.length === 1 ? openingRows[0].journal : null,
      entries,
      debit: sum(entries.map(r => r.debit)),
      credit: sum(entries.map(r => r.credit)),
      closing: l.closing,
    };
  }, [s, code, from, to]);

  const needle = q.trim().toLowerCase();
  const shown = needle ? view.entries.filter(r => `${r.journal.voucherNo} ${r.journal.narration}`.toLowerCase().includes(needle)) : view.entries;

  const presets: { label: string; from: string; to: string }[] = [
    { label: 'Financial year', from: yearStart, to: s.today },
    { label: 'This quarter', from: quarterStart(s.today), to: s.today },
    { label: 'This month', from: `${s.today.slice(0, 7)}-01`, to: s.today },
  ];
  // Early in a quarter two presets can cover the same dates; only the first one is shown as chosen.
  const activePreset = presets.find(p => p.from === from && p.to === to)?.label;
  const setRange = (f: string, t: string) => { setFromPick(f === yearStart ? '' : f); setToPick(t === s.today ? '' : t); };
  const choose = (c: string) => { setPicked(c); setQ(''); if (wanted) setParams({}, { replace: true }); };

  const exportCsv = () => {
    downloadCsv(`ledger-${code}-${from}-to-${to}.csv`, [
      ['Account', `${code} ${accountName(s, code)}`],
      ['Period', `${fmtDate(from)} to ${fmtDate(to)}`],
      [],
      ['Date', 'Voucher no', 'Narration', 'Debit', 'Credit', 'Balance', 'Dr / Cr'],
      [from, '', 'Opening balance', '', '', Math.abs(view.opening), view.opening > 0 ? 'Dr' : view.opening < 0 ? 'Cr' : ''],
      ...shown.map(r => [r.journal.date, r.journal.voucherNo, r.journal.narration, r.debit || '', r.credit || '', Math.abs(r.balance), r.balance > 0 ? 'Dr' : r.balance < 0 ? 'Cr' : '']),
      [to, '', 'Closing balance', view.debit, view.credit, Math.abs(view.closing), view.closing > 0 ? 'Dr' : view.closing < 0 ? 'Cr' : ''],
    ]);
  };

  if (!code) {
    return (
      <>
        <PageHeader title="General ledger" subtitle="Account-wise entries from posted vouchers." />
        <Card><Empty icon={<BookOpen />} title="No ledger entries yet" body="Accounts appear here as soon as a receipt or a payment is posted." /></Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title="General ledger" subtitle="Every account with its posted entries and running balance.">
        <Button variant="soft" icon={<Download />} onClick={exportCsv}>Export CSV</Button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat tone="sky" label="Opening balance" value={balanceText(view.opening)} sub={`As on ${fmtDate(from)}`} icon={<Wallet />} />
        <Stat tone="leaf" label="Total debits" value={inr(view.debit)} sub={`${view.entries.filter(r => r.debit > 0).length} debit entries in the period`} icon={<ArrowDownLeft />} />
        <Stat tone="amber" label="Total credits" value={inr(view.credit)} sub={`${view.entries.filter(r => r.credit > 0).length} credit entries in the period`} icon={<ArrowUpRight />} />
        <Stat tone="brand" solid label="Closing balance" value={balanceText(view.closing)} sub={`As on ${fmtDate(to)}`} icon={<BookOpen />} />
      </div>

      <div className="mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-[288px_minmax(0,1fr)]">
        <Card className="!p-4">
          <div className="px-2 pb-1 pt-2">
            <h3 className="text-[19px] font-semibold tracking-tight">Accounts</h3>
            <div className="mt-0.5 text-[13.5px] text-body">{codes.length} ledger accounts with their balance today</div>
          </div>
          <div ref={listRef} className="scroll-thin -mr-1 max-h-[340px] overflow-y-auto pr-1 xl:max-h-[640px]">
            {grouped.map(g => (
              <div key={g.label}>
                <div className="mx-2 mb-1.5 mt-4 text-[11px] font-bold uppercase tracking-[.1em] text-mute">{g.label}</div>
                <div className="grid grid-cols-1 gap-x-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-1">
                {g.codes.map(c => {
                  const active = c === code;
                  return (
                    <button key={c} type="button" onClick={() => choose(c)} aria-pressed={active}
                      className={cx('block w-full rounded-2xl px-3 py-2.5 text-left transition', active ? 'bg-brand text-white' : 'hover:bg-ground')}>
                      <span className="block truncate text-[14px] font-semibold" title={accountName(s, c)}>{accountName(s, c)}</span>
                      <span className="mt-0.5 flex items-baseline gap-2">
                        <span className={cx('num text-xs', active ? 'text-white/80' : 'text-mute')}>Code {c}</span>
                        <span className="ml-auto text-[13.5px] font-semibold"><Balance n={balances.get(c) ?? 0} onSolid={active} /></span>
                      </span>
                    </button>
                  );
                })}
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="min-w-0">
          <CardTitle title={accountName(s, code)} note={`Code ${code} · ${groupLabel(code)} · ${fmtDate(from)} to ${fmtDate(to)}`}>
            <div className="flex w-56 items-center gap-2 rounded-full bg-ground px-4 py-2.5 text-sm">
              <Search className="h-4 w-4 flex-none text-body" />
              <input aria-label="Search entries" className="w-full bg-transparent outline-none placeholder:text-mute" placeholder="Voucher or narration" value={q} onChange={e => setQ(e.target.value)} />
            </div>
          </CardTitle>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-[13px] font-semibold text-body">From
              <Input type="date" className="w-[152px] py-2.5" value={from} min={yearStart} max={to} onChange={e => setRange(e.target.value || yearStart, to)} />
            </label>
            <label className="flex items-center gap-2 text-[13px] font-semibold text-body">To
              <Input type="date" className="w-[152px] py-2.5" value={to} min={from} max={s.today} onChange={e => setRange(from, e.target.value || s.today)} />
            </label>
            <div className="ml-auto flex flex-wrap gap-1.5">
              {presets.map(p => {
                const on = p.label === activePreset;
                return (
                  <button key={p.label} type="button" onClick={() => setRange(p.from, p.to)} aria-pressed={on}
                    className={cx('rounded-full px-3.5 py-2 text-[13px] font-semibold transition', on ? 'bg-brand text-white' : 'bg-ground text-body hover:bg-brand-tint hover:text-brand')}>{p.label}</button>
                );
              })}
            </div>
          </div>

          <div className="scroll-thin max-h-[520px] overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-[13.5px]">
              <thead className="sticky top-0 z-10 bg-white">
                <tr>
                  <th className={cx(TH, 'text-left')}>Date</th>
                  <th className={cx(TH, 'text-left')}>Voucher no</th>
                  <th className={cx(TH, 'text-left')}>Narration</th>
                  <th className={cx(TH, 'text-right')}>Debit</th>
                  <th className={cx(TH, 'text-right')}>Credit</th>
                  <th className={cx(TH, 'text-right')}>Balance</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  onClick={view.openingVoucher ? () => setVoucher(view.openingVoucher) : undefined}
                  onKeyDown={view.openingVoucher ? e => { if (e.key === 'Enter') setVoucher(view.openingVoucher); } : undefined}
                  tabIndex={view.openingVoucher ? 0 : undefined}
                  className={cx(view.openingVoucher && 'cursor-pointer')}>
                  <td className="whitespace-nowrap rounded-l-xl bg-sky-tint px-3 py-3">{fmtDate(from)}</td>
                  <td className="num whitespace-nowrap bg-sky-tint px-3 py-3 text-body">{view.openingVoucher?.voucherNo ?? ''}</td>
                  <td className="bg-sky-tint px-3 py-3 font-semibold">Opening balance</td>
                  <td className="bg-sky-tint px-3 py-3" />
                  <td className="bg-sky-tint px-3 py-3" />
                  <td className="rounded-r-xl bg-sky-tint px-3 py-3 text-right font-semibold"><Balance n={view.opening} /></td>
                </tr>
                {shown.map((r, i) => (
                  <tr key={`${r.journal.id}-${i}`} tabIndex={0} onClick={() => setVoucher(r.journal)} onKeyDown={e => { if (e.key === 'Enter') setVoucher(r.journal); }} className="group cursor-pointer">
                    <td className="whitespace-nowrap px-3 py-3 transition first:rounded-l-xl group-hover:bg-[#FAF9FD]">{fmtDate(r.journal.date)}</td>
                    <td className="num whitespace-nowrap px-3 py-3 font-semibold text-brand transition group-hover:bg-[#FAF9FD]">{r.journal.voucherNo}</td>
                    <td className="w-full min-w-[120px] px-3 py-3 text-body transition group-hover:bg-[#FAF9FD]"><span className="line-clamp-2" title={r.journal.narration}>{r.journal.narration}</span></td>
                    <td className="num whitespace-nowrap px-3 py-3 text-right transition group-hover:bg-[#FAF9FD]">{r.debit ? inr(r.debit) : <span className="text-mute">—</span>}</td>
                    <td className="num whitespace-nowrap px-3 py-3 text-right transition group-hover:bg-[#FAF9FD]">{r.credit ? inr(r.credit) : <span className="text-mute">—</span>}</td>
                    <td className="px-3 py-3 text-right font-medium transition last:rounded-r-xl group-hover:bg-[#FAF9FD]"><Balance n={r.balance} /></td>
                  </tr>
                ))}
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={6}>
                      {view.entries.length === 0
                        ? <Empty icon={<BookOpen />} title="No entries in this period" body="Widen the date range, or pick another account from the list." />
                        : <Empty icon={<Search />} title="No entry matches your search" body="Search looks at the voucher number and the narration." />}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="sticky bottom-0 z-10 bg-white">
                <tr>
                  <td className="whitespace-nowrap rounded-l-xl bg-brand-tint px-3 py-3">{fmtDate(to)}</td>
                  <td className="bg-brand-tint px-3 py-3" />
                  <td className="bg-brand-tint px-3 py-3 font-display font-semibold">Closing balance</td>
                  <td className="num whitespace-nowrap bg-brand-tint px-3 py-3 text-right font-display font-semibold">{inr(view.debit)}</td>
                  <td className="num whitespace-nowrap bg-brand-tint px-3 py-3 text-right font-display font-semibold">{inr(view.credit)}</td>
                  <td className="rounded-r-xl bg-brand-tint px-3 py-3 text-right font-display font-semibold"><Balance n={view.closing} /></td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="mt-3 text-[13px] text-body">
            {needle ? `${shown.length} of ${view.entries.length} entries shown.` : `${view.entries.length} entries.`} Select an entry to see both sides of its voucher.
          </div>
        </Card>
      </div>

      <VoucherModal journal={voucher} onClose={() => setVoucher(null)} />
    </>
  );
}
