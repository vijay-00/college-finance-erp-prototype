// Bank reconciliation: the bank's statement against the books, line by line.
// One account at a time, chosen with the account picker (?account=<id>). The Assistant imports, matches and books
// for every account, college and hostel; the Principal sees the same screen without the actions.
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft, ArrowUpRight, BookOpen, Check, ClipboardCheck, Download, Eye, FileSpreadsheet, Landmark, Link2, Scale, Search, Sparkles, TriangleAlert, Unlink, Upload,
} from 'lucide-react';
import { useStore } from '../../lib/store';
import { ROLE_LABEL, type BankLine, type Fund, type Journal } from '../../lib/types';
import { accountLabel, accountNote, bankAmount, deskOf, reconciliation } from '../../lib/selectors';
import { BLOCK_GRANT, MAIN_HOSTEL } from '../../lib/seed';
import { addDays, daysBetween, downloadCsv, fmtDate, inr } from '../../lib/format';
import { Button, Card, CardTitle, DataTable, Empty, Modal, Pill, Select, Stat, StatusPill, Tabs, cx, report, toast, type Column } from '../../ui';
import { PageHeader } from '../../layout/PageHeader';
import { AccountPicker, booksDesks, homeAccount, keptDesk } from '../../components/AccountPicker';
import { VoucherModal } from './GeneralLedger';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** Both desks that open this page work with the accounts of both offices here. */
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'account';
type View = 'reconcile' | 'statement';
type LineFilter = 'all' | 'matched' | 'unmatched' | 'duplicates';

const INTEREST = /\b(int|intt|interest)\b/i;
const CHARGES = /\b(charge|charges|chg|chgs|fee|fees|commission|sms|folio|penalty)\b/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const dupKey = (l: { date: string; amount: number }) => `${l.date}|${l.amount}`;
const gapLabel = (a: string, b: string) => { const n = Math.abs(daysBetween(a, b)); return n === 0 ? 'Same day' : `${n} ${n === 1 ? 'day' : 'days'} apart`; };

/** Small CSV reader: commas, quoted cells, doubled quotes, any line ending. */
function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

/** A book entry's effect on the bank account: money received or money paid out. */
function Amount({ n, className }: { n: number; className?: string }) {
  return (
    <span className={cx('whitespace-nowrap text-right', className)}>
      <span className="num block">{inr(Math.abs(n))}</span>
      <span className={cx('block text-[11.5px] font-bold', n > 0 ? 'text-leaf' : 'text-mute')}>{n > 0 ? 'Received' : 'Paid out'}</span>
    </span>
  );
}

export default function BankReconciliation() {
  const s = useStore();
  // each desk sees the accounts of the books it reads; only the desk that keeps an account matches its statement
  const desks = booksDesks(s.role);
  const [params, setParams] = useSearchParams();
  const view: View = params.get('tab') === 'statement' ? 'statement' : 'reconcile';
  const patchParams = (change: (p: URLSearchParams) => void) => { const next = new URLSearchParams(params); change(next); setParams(next, { replace: true }); };
  const setView = (v: View) => patchParams(p => { if (v === 'statement') p.set('tab', 'statement'); else p.delete('tab'); });
  // The account being reconciled: the one named in ?account=<id>, or the Block Grant account.
  const raw = params.get('account');
  const wanted = raw === 'hostel' ? MAIN_HOSTEL : raw === 'college' ? BLOCK_GRANT : raw;
  const mine = s.accounts.filter(a => desks.includes(a.desk));
  const fund: Fund = mine.find(a => a.id === wanted)?.id ?? mine.find(a => a.id === homeAccount(s.role))?.id ?? mine[0]?.id ?? BLOCK_GRANT;
  const canEdit = keptDesk(s.role) === deskOf(s, fund);
  const keeper = ROLE_LABEL[deskOf(s, fund) === 'HOSTEL' ? 'HOSTEL_ACCOUNTANT' : 'ACCOUNTANT'];
  const name = accountLabel(s, fund);
  const note = accountNote(s, fund);
  const hostel = deskOf(s, fund) === 'HOSTEL';
  const [voucher, setVoucher] = useState<Journal | null>(null);
  const [pickFor, setPickFor] = useState<BankLine | null>(null);
  const [pickQ, setPickQ] = useState('');
  const [showAllLines, setShowAllLines] = useState(false);
  const [showAllBook, setShowAllBook] = useState(false);
  const [filter, setFilter] = useState<LineFilter>('all');
  const [q, setQ] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const rec = useMemo(() => reconciliation(s, fund), [s, fund]);
  const lines = useMemo(() => s.bankLines.filter(l => l.fund === fund), [s.bankLines, fund]);
  const journalById = useMemo(() => new Map(s.journals.map(j => [j.id, j])), [s.journals]);
  const unmatchedLines = useMemo(() => lines.filter(l => !l.matchedJournalId), [lines]);
  const duplicates = useMemo(() => {
    const seen = new Map<string, number>();
    lines.forEach(l => seen.set(dupKey(l), (seen.get(dupKey(l)) ?? 0) + 1));
    return new Set([...seen.entries()].filter(([, n]) => n > 1).map(([k]) => k));
  }, [lines]);
  const isDuplicate = (l: BankLine) => duplicates.has(dupKey(l));
  /** Other accounts that still have statement lines to match, so they are one click away. */
  const waitingElsewhere = useMemo(() => s.accounts
    .map(a => ({ id: a.id, name: a.name, open: s.bankLines.filter(l => l.fund === a.id && !l.matchedJournalId).length }))
    .filter(a => a.open > 0 && a.id !== fund), [s.accounts, s.bankLines, fund]);
  /** What a book entry moved on this account's bank balance (a transfer is money in for one account and money out for the other). */
  const moved = (j: Journal) => bankAmount(s, j, fund);
  const setFund = (id: Fund) => {
    patchParams(p => { if (id === homeAccount(s.role)) p.delete('account'); else p.set('account', id); });
    setShowAllLines(false); setShowAllBook(false); setFilter('all'); setQ('');
  };

  /** Unmatched book entries of the same amount, nearest date first. */
  const suggestionsFor = (line: BankLine) => rec.unmatchedBookJournals
    .filter(j => moved(j) === line.amount)
    .sort((a, b) => Math.abs(daysBetween(a.date, line.date)) - Math.abs(daysBetween(b.date, line.date)));
  const bookableAs = (line: BankLine): 'interest' | 'charges' | null =>
    line.amount > 0 && INTEREST.test(line.description) ? 'interest' : line.amount < 0 && CHARGES.test(line.description) ? 'charges' : null;

  // ───────── reconciliation statement ─────────
  const bookOnly = rec.unmatchedBookJournals.map(moved);
  const bookReceipts = sum(bookOnly.filter(n => n > 0));
  const bookPayments = -sum(bookOnly.filter(n => n < 0));
  const bankCredits = sum(unmatchedLines.filter(l => l.amount > 0).map(l => l.amount));
  const bankDebits = -sum(unmatchedLines.filter(l => l.amount < 0).map(l => l.amount));
  const worked = rec.bankBalance + bookReceipts - bookPayments - bankCredits + bankDebits;
  const unexplained = worked - rec.bookBalance;
  const openItems = rec.unmatchedBank + rec.unmatchedBook;

  // ───────── actions (Assistant only) ─────────
  const match = (line: BankLine, j: Journal) => report(useStore.getState().matchBankLine(line.id, j.id), `Statement line matched to voucher ${j.voucherNo}`);
  const book = (line: BankLine) => report(useStore.getState().postBankLine(line.id), line.amount > 0 ? 'Booked as bank interest and matched' : 'Booked as bank charges and matched');
  const unmatch = (line: BankLine) => report(useStore.getState().unmatchBankLine(line.id), 'Match removed. The line is back in the list to reconcile');

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    let rows: string[][];
    try { rows = parseCsv(await file.text()); } catch { toast('This file could not be read. Choose a CSV file.', 'error'); return; }
    const good: { date: string; description: string; amount: number }[] = [];
    let bad = 0;
    rows.forEach((r, i) => {
      const date = (r[0] ?? '').trim();
      const description = (r[1] ?? '').trim();
      const amount = Math.round(Number((r[2] ?? '').replace(/[₹,\s]/g, '')) * 100) / 100;
      if (i === 0 && !ISO_DATE.test(date)) return; // heading row
      const valid = ISO_DATE.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && date <= s.today && description !== '' && Number.isFinite(amount) && amount !== 0;
      if (valid) good.push({ date, description, amount }); else bad++;
    });
    if (good.length === 0) { toast('No statement lines could be read. Each row needs a date (YYYY-MM-DD), a description and an amount.', 'error'); return; }
    const before = useStore.getState().bankLines.length;
    const res = useStore.getState().importBankLines(fund, good);
    const added = useStore.getState().bankLines.length - before;
    const skipped = good.length - added;
    const parts = [`${name}: ${added} statement ${added === 1 ? 'line' : 'lines'} added`];
    if (skipped > 0) parts.push(`${skipped} already imported`);
    if (bad > 0) parts.push(`${bad} ${bad === 1 ? 'row' : 'rows'} could not be read`);
    if (report(res, parts.join(' · '))) { setView('reconcile'); setShowAllLines(false); }
  };

  const downloadSample = () => {
    const cleared = rec.unmatchedBookJournals.slice(0, 3).map(j => {
      const n = moved(j);
      const date = addDays(j.date, 1) <= s.today ? addDays(j.date, 1) : j.date;
      return [date, `${n > 0 ? 'CR' : 'DR'} ${j.narration.slice(0, 46).toUpperCase()}`, n];
    });
    downloadCsv(`sample-statement-${slug(name)}.csv`, [
      ['date', 'description', 'amount'],
      ...cleared,
      [s.today, 'CR SB INTEREST FOR THE QUARTER', hostel ? 1860 : 4260],
      [s.today, 'DR CHEQUE BOOK ISSUE CHARGES', hostel ? -177 : -354],
    ]);
  };

  // ───────── statement tab ─────────
  const statementRows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...lines].reverse().filter(l => {
      if (filter === 'matched' && !l.matchedJournalId) return false;
      if (filter === 'unmatched' && l.matchedJournalId) return false;
      if (filter === 'duplicates' && !duplicates.has(dupKey(l))) return false;
      if (!needle) return true;
      const v = l.matchedJournalId ? journalById.get(l.matchedJournalId)?.voucherNo ?? '' : '';
      return `${l.description} ${l.date} ${fmtDate(l.date)} ${Math.abs(l.amount)} ${v}`.toLowerCase().includes(needle);
    });
  }, [lines, filter, q, duplicates, journalById]);

  const statementColumns: Column<BankLine>[] = [
    { key: 'date', header: 'Date', render: l => <span className="whitespace-nowrap">{fmtDate(l.date)}</span>, sort: l => l.date },
    { key: 'description', header: 'Description', sort: l => l.description, render: l => (
      <div className="min-w-[240px]">
        <div className="font-medium">{l.description}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
          {l.matchedJournalId && l.note && <span className="text-xs text-body">{l.note}</span>}
          {isDuplicate(l) && <span className="inline-flex items-center gap-1 rounded-full bg-amber-tint px-2.5 py-[3px] text-[11.5px] font-bold text-amber-deep"><TriangleAlert className="h-3 w-3" />Possible duplicate</span>}
        </div>
      </div>
    ) },
    { key: 'credit', header: 'Credit', align: 'right', sort: l => (l.amount > 0 ? l.amount : 0), render: l => (l.amount > 0 ? <span className="whitespace-nowrap font-semibold">{inr(l.amount)}</span> : <span className="text-mute">—</span>) },
    { key: 'debit', header: 'Debit', align: 'right', sort: l => (l.amount < 0 ? -l.amount : 0), render: l => (l.amount < 0 ? <span className="whitespace-nowrap font-semibold">{inr(-l.amount)}</span> : <span className="text-mute">—</span>) },
    { key: 'status', header: 'Status', sort: l => (l.matchedJournalId ? 'Matched' : 'Unmatched'), render: l => <StatusPill status={l.matchedJournalId ? 'Matched' : 'Unmatched'} /> },
    { key: 'voucher', header: 'Matched voucher', render: l => {
      const j = l.matchedJournalId ? journalById.get(l.matchedJournalId) : undefined;
      return j
        ? <button type="button" className="num whitespace-nowrap rounded-full font-semibold text-brand hover:underline" onClick={() => setVoucher(j)}>{j.voucherNo}</button>
        : <span className="text-mute">—</span>;
    } },
    ...(canEdit ? [{
      key: 'action', header: '', align: 'right', render: l => (l.matchedJournalId
        ? <Button variant="soft" size="sm" icon={<Unlink />} onClick={() => unmatch(l)}>Unmatch</Button>
        : <Button variant="ghost" size="sm" onClick={() => { setView('reconcile'); setShowAllLines(true); }}>Reconcile</Button>),
    } satisfies Column<BankLine>] : []),
  ];

  const exportStatement = () => {
    downloadCsv(`bank-statement-${slug(name)}-${s.today}.csv`, [
      ['Bank statement', name, `As on ${fmtDate(s.today)}`],
      [],
      ['Date', 'Description', 'Credit', 'Debit', 'Status', 'Matched voucher', 'Remark'],
      ...statementRows.map(l => [
        l.date, l.description, l.amount > 0 ? l.amount : '', l.amount < 0 ? -l.amount : '', l.matchedJournalId ? 'Matched' : 'Unmatched',
        l.matchedJournalId ? journalById.get(l.matchedJournalId)?.voucherNo ?? '' : '', isDuplicate(l) ? 'Possible duplicate' : '',
      ]),
    ]);
  };

  // ───────── manual match picker ─────────
  const pickList = useMemo(() => {
    if (!pickFor) return [];
    const needle = pickQ.trim().toLowerCase();
    return rec.unmatchedBookJournals
      .filter(j => !needle || `${j.voucherNo} ${j.narration} ${fmtDate(j.date)} ${Math.abs(moved(j))}`.toLowerCase().includes(needle))
      .sort((a, b) => {
        const sa = moved(a) === pickFor.amount ? 0 : 1, sb = moved(b) === pickFor.amount ? 0 : 1;
        return sa - sb || Math.abs(daysBetween(a.date, pickFor.date)) - Math.abs(daysBetween(b.date, pickFor.date));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickFor, pickQ, rec, fund]);

  const visibleLines = showAllLines ? unmatchedLines : unmatchedLines.slice(0, 5);
  const visibleBook = showAllBook ? rec.unmatchedBookJournals : rec.unmatchedBookJournals.slice(0, 5);
  const uploadButton = <Button icon={<Upload />} onClick={() => fileRef.current?.click()}>Upload statement (CSV)</Button>;
  const solid = hostel ? 'bg-leaf' : 'bg-brand';

  const statementLine = (label: string, amount: number, sign: 'add' | 'less' | 'none') => (
    <div className="flex items-baseline gap-3 py-2">
      <span className={cx('w-11 flex-none text-[11.5px] font-bold uppercase tracking-wider', sign === 'add' ? 'text-leaf' : 'text-rose-deep')}>{sign === 'none' ? '' : sign}</span>
      <span className="min-w-0 flex-1 text-[14px] text-body">{label}</span>
      <span className="num whitespace-nowrap text-[14.5px] font-semibold">{inr(amount)}</span>
    </div>
  );

  return (
    <>
      <PageHeader title="Bank reconciliation" subtitle={canEdit ? 'Match the bank statement of each account with the books.' : `The bank statement against the books. The ${keeper} does the matching.`}>
        {canEdit ? (
          <>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={onFile} />
            <Button variant="soft" icon={<Download />} onClick={downloadSample}>Download sample CSV</Button>
            {uploadButton}
          </>
        ) : (
          <span className="inline-flex items-center gap-2 rounded-full bg-sky-tint px-4 py-3 text-sm font-semibold text-sky"><Eye className="h-4 w-4" />View only</span>
        )}
      </PageHeader>

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2.5 rounded-full bg-white py-1.5 pl-4 pr-1.5 text-[13px] font-semibold text-body">
          Account
          <AccountPicker className="!w-auto min-w-[280px] !rounded-full !py-2 text-sm" value={fund} onChange={setFund} desks={desks} />
        </div>
        {note && <span className="min-w-0 text-[13.5px] text-body">{note}</span>}
        <div className="ml-auto">
          <Tabs<View> value={view} onChange={setView} tabs={[{ id: 'reconcile', label: 'To reconcile', count: openItems }, { id: 'statement', label: 'Statement' }]} />
        </div>
      </div>

      {waitingElsewhere.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px] text-body">
          <span className="font-semibold">Statement lines also waiting in</span>
          {waitingElsewhere.slice(0, 6).map(a => (
            <button key={a.id} type="button" onClick={() => setFund(a.id)} className="flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 font-semibold text-ink transition hover:bg-brand-tint hover:text-brand">
              {a.name}<span className="rounded-full bg-amber-tint px-1.5 text-[11.5px] font-bold text-amber-deep">{a.open}</span>
            </button>
          ))}
          {waitingElsewhere.length > 6 && <span>and {waitingElsewhere.length - 6} more</span>}
        </div>
      )}

      <div className="five-up">
        <Stat tone="sky" label="Bank statement balance" value={inr(rec.bankBalance)} sub={`${lines.length} statement lines imported`} icon={<Landmark />} />
        <Stat tone={hostel ? 'leaf' : 'brand'} label="Book balance" value={inr(rec.bookBalance)} sub="From the ledger" icon={<BookOpen />} />
        <Stat tone="leaf" label="Matched" value={rec.matched} sub={`of ${lines.length} statement lines`} icon={<Link2 />} />
        <Stat tone="amber" label="Unmatched" value={openItems} sub={`${rec.unmatchedBank} on the statement · ${rec.unmatchedBook} in the books`} icon={<ClipboardCheck />} />
        <div className="grid sm:col-span-2 min-[1380px]:col-span-1">
          <Stat tone={rec.difference === 0 ? 'leaf' : 'amber'} solid label="Difference" value={inr(rec.difference)} sub={rec.difference === 0 ? 'Statement and books agree' : 'Statement balance less book balance'} icon={<Scale />} />
        </div>
      </div>

      {view === 'reconcile' ? (
        <div className="mt-4 grid grid-cols-12 items-start gap-4">
          <Card className="col-span-12 xl:col-span-7">
            <CardTitle title="Statement lines not in the books" note="The bank shows these, the ledger does not yet.">
              {unmatchedLines.length > 0 && <Pill tone="amber">{unmatchedLines.length} to clear</Pill>}
            </CardTitle>
            {lines.length === 0 ? (
              <Empty icon={<FileSpreadsheet />} title="No statement imported yet" body={canEdit ? 'Upload the bank statement as a CSV file to start reconciling this account.' : `The ${keeper} has not imported a statement for this account yet.`}>
                {canEdit && uploadButton}
              </Empty>
            ) : unmatchedLines.length === 0 ? (
              <Empty icon={<Check />} title="Every statement line is in the books" body={canEdit ? 'Upload the next statement when the bank sends it.' : 'Nothing on the statement is waiting to be matched.'}>
                {canEdit && uploadButton}
              </Empty>
            ) : (
              <div className="space-y-3">
                {visibleLines.map(line => {
                  const suggestions = suggestionsFor(line);
                  const kind = bookableAs(line);
                  return (
                    <div key={line.id} className="rounded-tile bg-ground p-4">
                      <div className="flex flex-wrap items-start gap-3">
                        <span className={cx('grid h-10 w-10 flex-none place-items-center rounded-2xl text-white', line.amount > 0 ? 'bg-leaf' : 'bg-coral')}>{line.amount > 0 ? <ArrowDownLeft className="h-[18px] w-[18px]" /> : <ArrowUpRight className="h-[18px] w-[18px]" />}</span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[14.5px] font-semibold">{line.description}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-body">
                            <span>{fmtDate(line.date)} · {line.amount > 0 ? 'Credit on the statement' : 'Debit on the statement'}</span>
                            {isDuplicate(line) && <span className="inline-flex items-center gap-1 rounded-full bg-amber-tint px-2.5 py-[3px] text-[11.5px] font-bold text-amber-deep"><TriangleAlert className="h-3 w-3" />Possible duplicate</span>}
                          </div>
                        </div>
                        <div className="num font-display text-[19px] font-semibold tracking-tight">{inr(Math.abs(line.amount))}</div>
                      </div>

                      {suggestions.length > 0 ? (
                        <div className="mt-3 rounded-2xl bg-white p-3">
                          <div className="mb-1 flex items-center gap-1.5 px-1 text-[11.5px] font-bold uppercase tracking-wider text-mute"><Sparkles className="h-3.5 w-3.5 text-brand" />{suggestions.length === 1 ? 'Suggested match' : 'Suggested matches'} · same amount in the books</div>
                          {suggestions.slice(0, 3).map(j => (
                            <div key={j.id} className="flex flex-wrap items-center gap-3 rounded-xl px-1 py-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button type="button" className="num text-[14px] font-semibold text-brand hover:underline" onClick={() => setVoucher(j)}>{j.voucherNo}</button>
                                  <span className="text-[13px] text-body">{fmtDate(j.date)}</span>
                                  <Pill tone={j.date === line.date ? 'leaf' : 'neutral'}>{gapLabel(j.date, line.date)}</Pill>
                                </div>
                                <div className="mt-0.5 truncate text-[13px] text-body">{j.narration}</div>
                              </div>
                              {canEdit && <Button size="sm" variant="success" icon={<Link2 />} onClick={() => match(line, j)}>Match</Button>}
                            </div>
                          ))}
                          {suggestions.length > 3 && <div className="px-1 pt-1 text-xs text-mute">{suggestions.length - 3} more with the same amount.{canEdit ? ' Use Match to… to see them all.' : ''}</div>}
                        </div>
                      ) : (
                        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3">
                          <div className="min-w-0 flex-1 text-[13.5px] text-body">
                            {kind === 'interest' ? 'No book entry of this amount. This looks like interest credited by the bank.'
                              : kind === 'charges' ? 'No book entry of this amount. This looks like charges debited by the bank.'
                              : 'No book entry of this amount. Record it in the books first, then match it here.'}
                          </div>
                          {canEdit && kind && (
                            <Button size="sm" icon={<BookOpen />} onClick={() => book(line)}>{kind === 'interest' ? 'Book as bank interest' : 'Book as bank charges'}</Button>
                          )}
                        </div>
                      )}

                      {canEdit && (
                        <div className="mt-2 flex justify-end">
                          <Button size="sm" variant="ghost" icon={<Search />} onClick={() => { setPickQ(''); setPickFor(line); }}>Match to…</Button>
                        </div>
                      )}
                    </div>
                  );
                })}
                {unmatchedLines.length > 5 && (
                  <div className="flex justify-center pt-1">
                    <Button size="sm" variant="soft" onClick={() => setShowAllLines(v => !v)}>{showAllLines ? 'Show fewer' : `Show all ${unmatchedLines.length} lines`}</Button>
                  </div>
                )}
              </div>
            )}
          </Card>

          <div className="col-span-12 space-y-4 xl:col-span-5">
            <Card>
              <CardTitle title="Reconciliation statement" note={`${name} as on ${fmtDate(s.today)}`}>
                <Pill tone={openItems === 0 ? 'leaf' : 'amber'}>{openItems === 0 ? 'Reconciled' : `${openItems} open`}</Pill>
              </CardTitle>
              <div className={cx('flex items-center gap-3 rounded-2xl px-4 py-3', hostel ? 'bg-leaf-tint' : 'bg-brand-tint')}>
                <span className="min-w-0 flex-1 text-[14px] font-semibold">Balance as per bank statement</span>
                <span className="num whitespace-nowrap font-display text-[17px] font-semibold">{inr(rec.bankBalance)}</span>
              </div>
              <div className="px-4 py-1">
                {statementLine('Receipts in the books, not yet on the statement', bookReceipts, 'add')}
                {statementLine('Payments in the books, not yet cleared by the bank', bookPayments, 'less')}
                {statementLine('Credits on the statement, not yet in the books', bankCredits, 'less')}
                {statementLine('Debits on the statement, not yet in the books', bankDebits, 'add')}
              </div>
              <div className={cx('flex items-center gap-3 rounded-2xl px-4 py-3 text-white', solid)}>
                <span className="min-w-0 flex-1 text-[14px] font-semibold">Equals balance as per books</span>
                <span className="num whitespace-nowrap font-display text-[17px] font-semibold">{inr(worked)}</span>
              </div>
              <div className="px-4 pt-1">
                {statementLine('Book balance in the ledger', rec.bookBalance, 'none')}
              </div>
              <div className={cx('mt-1 flex items-center gap-3 rounded-2xl px-4 py-3', unexplained === 0 ? 'bg-leaf-tint' : 'bg-rose-tint')}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold">Remaining difference</span>
                  <span className="block text-[12.5px] text-body">{unexplained === 0 ? 'The open items above explain the whole gap between bank and books.' : 'Not explained by the open items. Look for a matched pair whose amounts differ.'}</span>
                </span>
                <span className={cx('num whitespace-nowrap font-display text-[17px] font-semibold', unexplained === 0 ? 'text-leaf' : 'text-rose-deep')}>{inr(unexplained)}</span>
              </div>
            </Card>

            <Card>
              <CardTitle title="Book entries not on the statement" note="Posted in the ledger, not yet seen by the bank.">
                {rec.unmatchedBook > 0 && <Pill tone="amber">{rec.unmatchedBook}</Pill>}
              </CardTitle>
              {rec.unmatchedBook === 0 ? (
                <div className="rounded-2xl bg-leaf-tint px-4 py-3.5 text-[14px] font-medium text-leaf">Every book entry of this account is on the statement.</div>
              ) : (
                <div className="space-y-1">
                  {visibleBook.map(j => (
                    <button key={j.id} type="button" onClick={() => setVoucher(j)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-ground">
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2"><span className="num text-[14px] font-semibold text-brand">{j.voucherNo}</span><span className="text-[13px] text-body">{fmtDate(j.date)}</span></span>
                        <span className="mt-0.5 block truncate text-[13px] text-body">{j.narration}</span>
                      </span>
                      <Amount n={moved(j)} className="text-[14px] font-semibold" />
                    </button>
                  ))}
                  {rec.unmatchedBook > 5 && (
                    <div className="flex justify-center pt-2">
                      <Button size="sm" variant="soft" onClick={() => setShowAllBook(v => !v)}>{showAllBook ? 'Show fewer' : `Show all ${rec.unmatchedBook} entries`}</Button>
                    </div>
                  )}
                </div>
              )}
              <div className="mt-3 rounded-2xl bg-ground px-4 py-3 text-[13px] text-body">These are usually payments the bank has not cleared yet. They leave this list once they appear on a statement and are matched.</div>
            </Card>
          </div>
        </div>
      ) : (
        <Card className="mt-4">
          <CardTitle title="Statement" note={`${name} · all lines imported, newest first.`}>
            <Button variant="soft" size="sm" icon={<Download />} disabled={statementRows.length === 0} onClick={exportStatement}>Export CSV</Button>
          </CardTitle>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="flex w-72 items-center gap-2 rounded-full bg-ground px-4 py-2.5 text-sm">
              <Search className="h-4 w-4 flex-none text-body" />
              <input aria-label="Search statement lines" className="w-full bg-transparent outline-none placeholder:text-mute" placeholder="Description, amount or voucher" value={q} onChange={e => setQ(e.target.value)} />
            </div>
            <Select aria-label="Show" className="w-[220px] py-2.5" value={filter} onChange={e => setFilter(e.target.value as LineFilter)}>
              <option value="all">All lines ({lines.length})</option>
              <option value="matched">Matched ({rec.matched})</option>
              <option value="unmatched">Unmatched ({rec.unmatchedBank})</option>
              <option value="duplicates">Possible duplicates ({lines.filter(isDuplicate).length})</option>
            </Select>
            <span className="ml-auto text-[13px] text-body">{statementRows.length} of {lines.length} lines</span>
          </div>
          <DataTable
            rows={statementRows}
            columns={statementColumns}
            rowKey={l => l.id}
            pageSize={10}
            empty={lines.length === 0
              ? <Empty icon={<FileSpreadsheet />} title="No statement imported yet" body={canEdit ? 'Upload the bank statement as a CSV file with date, description and amount.' : `The ${keeper} has not imported a statement for this account yet.`}>{canEdit && uploadButton}</Empty>
              : <Empty icon={<Search />} title="No statement line matches" body="Clear the search or choose another filter to see more lines." />}
          />
          <div className="mt-3 flex items-start gap-3 rounded-2xl bg-amber-tint px-4 py-3 text-[13.5px] text-body">
            <TriangleAlert className="mt-0.5 h-4 w-4 flex-none text-amber-deep" />
            <span>Two lines on the same date for the same amount are flagged as possible duplicates. They can be genuine, so check them against the bank's own statement before matching.</span>
          </div>
        </Card>
      )}

      <Modal open={!!pickFor} onClose={() => setPickFor(null)} wide title="Match to a book entry"
        note={pickFor ? `${pickFor.description} · ${fmtDate(pickFor.date)} · ${inr(Math.abs(pickFor.amount))} ${pickFor.amount > 0 ? 'credit' : 'debit'}` : undefined}
        footer={<Button variant="soft" onClick={() => setPickFor(null)}>Cancel</Button>}>
        {pickFor && (
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <div className="flex w-80 items-center gap-2 rounded-full bg-ground px-4 py-2.5 text-sm">
                <Search className="h-4 w-4 flex-none text-body" />
                <input aria-label="Search book entries" className="w-full bg-transparent outline-none placeholder:text-mute" placeholder="Voucher, narration or amount" value={pickQ} onChange={e => setPickQ(e.target.value)} />
              </div>
              <span className="text-[13px] text-body">Only an entry of the same amount can be matched.</span>
            </div>
            {pickList.length === 0 ? (
              <Empty icon={<BookOpen />} title={rec.unmatchedBook === 0 ? 'No unmatched book entries' : 'No book entry matches your search'}
                body={rec.unmatchedBook === 0 ? 'Every book entry of this account is already matched to a statement line.' : 'Search looks at the voucher number, narration, date and amount.'} />
            ) : (
              <div className="space-y-1.5">
                {pickList.map(j => {
                  const same = moved(j) === pickFor.amount;
                  return (
                    <div key={j.id} className={cx('flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3', same ? 'bg-leaf-tint' : 'bg-ground')}>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="num text-[14px] font-semibold">{j.voucherNo}</span>
                          <span className="text-[13px] text-body">{fmtDate(j.date)} · {gapLabel(j.date, pickFor.date).toLowerCase()}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[13px] text-body">{j.narration}</div>
                      </div>
                      <Amount n={moved(j)} className="text-[14.5px] font-semibold" />
                      {same
                        ? <Button size="sm" variant="success" icon={<Link2 />} onClick={() => { if (match(pickFor, j)) setPickFor(null); }}>Match</Button>
                        : <Pill tone="neutral">Amount differs</Pill>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>

      <VoucherModal journal={voucher} onClose={() => setVoucher(null)} />
    </>
  );
}
