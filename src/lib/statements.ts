// The statements the office prepares by hand for the yearly internal audit, worked out from the books.
// Each statement has a function that returns its figures (used by the checks) and a "sheet": the same
// figures laid out as the office's own paper, which the page draws and the CSV export writes out.
// Everything here is read from posted journals and the imported pass book lines; nothing is typed in.
import type { BudgetHead, Data, Desk, Fund, HeadGroup, Journal } from './types';
import { ACC, BLOCK_GRANT, HEAD_GROUPS, expenseAccount } from './seed';
import { MONTHS } from './format';
import { accountLabel, bankAmount, bankOf, reconciliation } from './selectors';

export const COLLEGE_NAME = 'THANTHAI PERIYAR GOVERNMENT INSTITUTE OF TECHNOLOGY, VELLORE - 632 002';
export const CERTIFICATE = 'Certified that the above mentioned amount are verified with office records and tallied with Bank Statement.';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const zeros = (n: number): number[] => Array(n).fill(0);
const addInto = (into: number[], from: number[]) => from.forEach((v, i) => { into[i] += v; });
const MONTH_LONG = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March'];
const ORDINAL: Record<number, string> = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th' };
const instalmentName = (n: number) => (ORDINAL[n] ? `${ORDINAL[n]} Instalment` : 'Instalment');
const headLabel = (h: BudgetHead) => `${h.code} ${h.name}`;

/** 4,81,46,147.00 : Indian grouping with paise, no rupee sign, as on the office's papers. */
export const money2 = (n: number) => (n < 0 ? '− ' : '') + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 4,81,46,147 : whole rupees. */
export const rupees = (n: number) => (n < 0 ? '− ' : '') + Math.abs(Math.round(n)).toLocaleString('en-IN');
/** 2026-12-07 as 07-12-2026 (or 07.12.2026). */
export const dmy = (iso: string, sep = '-') => `${iso.slice(8, 10)}${sep}${iso.slice(5, 7)}${sep}${iso.slice(0, 4)}`;

// ───────── the period: April of the financial year to the month of today ─────────
export interface Period {
  /** '2026-27', '2026-2027' and the year before it, '2025-2026'. */
  fy: string; fyLong: string; prevFyLong: string;
  openingDate: string; asOn: string;
  /** April up to the month of today: 'Apr-26', 'April 2026', 'Apr 2026'. */
  months: { short: string; long: string; mid: string }[];
  from: string; to: string; toMid: string;
  /** "(For the period from April 2026 to December 2026)" */
  line: string;
  /** Column an entry of that date falls in. */
  monthOf: (iso: string) => number;
}
export function periodOf(fy: string, today: string): Period {
  const start = +fy.slice(0, 4);
  const position = (iso: string) => (+iso.slice(0, 4) - start) * 12 + (+iso.slice(5, 7) - 4);
  const last = Math.max(0, Math.min(11, position(today)));
  const months = MONTHS.slice(0, last + 1).map((m, i) => {
    const year = start + (i >= 9 ? 1 : 0);
    return { short: `${m}-${String(year % 100).padStart(2, '0')}`, long: `${MONTH_LONG[i]} ${year}`, mid: `${m} ${year}` };
  });
  return {
    fy, fyLong: `${start}-${start + 1}`, prevFyLong: `${start - 1}-${start}`, openingDate: `${start}-04-01`, asOn: today, months,
    from: months[0].long, to: months[last].long, toMid: months[last].mid,
    line: `(For the period from ${months[0].long} to ${months[last].long})`,
    monthOf: iso => Math.max(0, Math.min(last, position(iso))),
  };
}

// ───────── the cash book of one account ─────────
export interface CashBook {
  opening: number;
  /** Month by month: money received other than interest, interest, and money paid out. */
  receipts: number[]; interest: number[]; payments: number[];
  instalments: { instalment: number; date: string; amount: number }[];
  interestRows: { date: string; amount: number }[];
  /** Receipts that are neither a Block Grant instalment nor interest (money moved in from other accounts included). */
  otherReceipts: number;
  /** Block Grant payments by budget head, month by month. */
  byHead: Map<string, number[]>;
  /** Money moved to other accounts, by receiving account. */
  transfersOut: Map<Fund, number>;
  charges: number; otherPayments: number;
  totalReceipts: number; totalPayments: number; balance: number;
}
/** Every entry on an account's bank ledger, sorted into the lines the audit statements need. */
export function cashBook(d: Data, id: Fund, p: Period): CashBook {
  const bank = bankOf(d, id);
  const n = p.months.length;
  const headOf = new Map(d.heads.map(h => [expenseAccount(h.code), h.id]));
  const bankOwner = new Map(d.accounts.map(a => [a.bank, a.id]));
  const cb: CashBook = {
    opening: 0, receipts: zeros(n), interest: zeros(n), payments: zeros(n), instalments: [], interestRows: [], otherReceipts: 0,
    byHead: new Map(), transfersOut: new Map(), charges: 0, otherPayments: 0, totalReceipts: 0, totalPayments: 0, balance: 0,
  };
  for (const j of d.journals) {
    const mine = j.lines.filter(l => l.account === bank);
    if (!mine.length) continue;
    if (j.kind === 'Opening') { cb.opening += sum(mine.map(l => l.debit - l.credit)); continue; }
    const m = p.monthOf(j.date);
    const moneyIn = sum(mine.map(l => l.debit)), moneyOut = sum(mine.map(l => l.credit));
    if (moneyIn > 0) {
      if (j.lines.some(l => l.account === ACC.BANK_INTEREST && l.credit > 0)) {
        cb.interest[m] += moneyIn;
        cb.interestRows.push({ date: j.date, amount: moneyIn });
      } else {
        cb.receipts[m] += moneyIn;
        if (j.refType === 'Sanction') cb.instalments.push({ instalment: d.sanctions.find(x => x.id === j.refId)?.quarter ?? 0, date: j.date, amount: moneyIn });
        else cb.otherReceipts += moneyIn;
      }
    }
    if (moneyOut > 0) {
      cb.payments[m] += moneyOut;
      let left = moneyOut;
      for (const l of j.lines) {
        if (l.account === bank || l.debit <= 0) continue;
        left -= l.debit;
        // an advance head (festival advance) posts to Advances to staff, but the audit still reads it under its budget head
        const head = headOf.get(l.account) ?? (l.account === ACC.ADVANCES && j.refType === 'Payment' ? d.bills.find(b => b.id === j.refId)?.headId || undefined : undefined);
        const other = bankOwner.get(l.account);
        if (head) {
          const months = cb.byHead.get(head) ?? zeros(n);
          months[m] += l.debit;
          cb.byHead.set(head, months);
        } else if (other) cb.transfersOut.set(other, (cb.transfersOut.get(other) ?? 0) + l.debit);
        else if (l.account === ACC.BANK_CHARGES) cb.charges += l.debit;
        else cb.otherPayments += l.debit;
      }
      // an entry whose other side does not add up to what left the bank: keep the total exact
      cb.otherPayments += left;
    }
  }
  cb.instalments.sort((a, b) => a.date.localeCompare(b.date) || a.instalment - b.instalment);
  cb.interestRows.sort((a, b) => a.date.localeCompare(b.date));
  cb.totalReceipts = sum(cb.receipts) + sum(cb.interest);
  cb.totalPayments = sum(cb.payments);
  cb.balance = cb.opening + cb.totalReceipts - cb.totalPayments;
  return cb;
}

// ───────── from the cash book balance to the pass book balance ─────────
export interface Bridge {
  bookBalance: number; passBook: number;
  /** Payments in the cash book that have not reached the pass book yet. */
  cheques: Journal[]; chequesNotRealized: number;
  receiptsNotInPassBook: number;
  /** Pass book lines nobody has booked yet: credits (interest) and debits (charges). */
  passBookCredits: number; passBookDebits: number;
  /** Anything the lines above do not explain. Always zero unless the books are wrong. */
  unexplained: number;
}
export function passBookBridge(d: Data, id: Fund): Bridge {
  const r = reconciliation(d, id);
  const open = r.unmatchedBookJournals.map(journal => ({ journal, amount: bankAmount(d, journal, id) }));
  const cheques = open.filter(x => x.amount < 0);
  const chequesNotRealized = -sum(cheques.map(x => x.amount));
  const receiptsNotInPassBook = sum(open.filter(x => x.amount > 0).map(x => x.amount));
  const loose = d.bankLines.filter(l => l.fund === id && !l.matchedJournalId);
  const passBookCredits = sum(loose.filter(l => l.amount > 0).map(l => l.amount));
  const passBookDebits = -sum(loose.filter(l => l.amount < 0).map(l => l.amount));
  const reached = r.bookBalance + chequesNotRealized - receiptsNotInPassBook + passBookCredits - passBookDebits;
  return { bookBalance: r.bookBalance, passBook: r.bankBalance, cheques: cheques.map(x => x.journal), chequesNotRealized, receiptsNotInPassBook, passBookCredits, passBookDebits, unexplained: r.bankBalance - reached };
}

// ───────── 1. Block Grant receipt and expenditure statement ─────────
export interface BlockGrantStatement {
  account: string; opening: number;
  instalments: { label: string; date: string; amount: number }[]; instalmentTotal: number;
  otherReceipts: number;
  interests: { date: string; amount: number }[]; interestTotal: number;
  grandTotal: number;
  nonSalary: Record<HeadGroup, number>;
  /** Every other kind of money going out that is not zero: transfers to other accounts, bank charges. */
  otherOut: { label: string; amount: number }[];
  totalExpenditure: number;
  /** Grand total less total expenditure. Must equal the cash book balance. */
  total: number; bookBalance: number; agrees: boolean;
  chequesNotRealized: number;
  /** Further lines between the cash book and the pass book, signed: added when positive, taken away when negative. */
  adjustments: { label: string; amount: number }[];
  passBook: number;
}
export function blockGrantStatement(d: Data, today: string): BlockGrantStatement {
  const p = periodOf(d.fy, today);
  const cb = cashBook(d, BLOCK_GRANT, p);
  const bridge = passBookBridge(d, BLOCK_GRANT);
  const groupOf = new Map(d.heads.map(h => [h.id, h.group]));
  const nonSalary: Record<HeadGroup, number> = { 'Non Salary I': 0, 'Non Salary II': 0 };
  for (const [headId, months] of cb.byHead) nonSalary[groupOf.get(headId) ?? 'Non Salary II'] += sum(months);
  const otherOut = [
    ...[...cb.transfersOut].map(([to, amount]) => ({ label: `Transfer to ${accountLabel(d, to)}`, amount })),
    { label: 'Bank charges', amount: cb.charges },
    { label: 'Other payments', amount: cb.otherPayments },
  ].filter(x => x.amount !== 0);
  const instalmentTotal = sum(cb.instalments.map(x => x.amount)), interestTotal = sum(cb.interestRows.map(x => x.amount));
  const grandTotal = cb.opening + instalmentTotal + cb.otherReceipts + interestTotal;
  const totalExpenditure = nonSalary['Non Salary I'] + nonSalary['Non Salary II'] + sum(otherOut.map(x => x.amount));
  const adjustments = [
    { label: 'Less: Receipts in the cash book not yet in the pass book', amount: -bridge.receiptsNotInPassBook },
    { label: 'Add: Credits in the pass book not yet in the cash book (interest)', amount: bridge.passBookCredits },
    { label: 'Less: Debits in the pass book not yet in the cash book (bank charges)', amount: -bridge.passBookDebits },
    { label: 'Other difference', amount: bridge.unexplained },
  ].filter(x => x.amount !== 0);
  return {
    account: accountLabel(d, BLOCK_GRANT), opening: cb.opening,
    instalments: cb.instalments.map(x => ({ label: `${instalmentName(x.instalment)} (${d.fy})`, date: x.date, amount: x.amount })), instalmentTotal,
    otherReceipts: cb.otherReceipts, interests: cb.interestRows, interestTotal, grandTotal, nonSalary, otherOut, totalExpenditure,
    total: grandTotal - totalExpenditure, bookBalance: bridge.bookBalance, agrees: grandTotal - totalExpenditure === bridge.bookBalance,
    chequesNotRealized: bridge.chequesNotRealized, adjustments, passBook: bridge.passBook,
  };
}

// ───────── 2. Non Salary I and Non Salary II details ─────────
export interface HeadMonths { headId: string; label: string; months: number[]; total: number }
export interface NonSalaryDetails {
  months: string[];
  groups: { group: HeadGroup; rows: HeadMonths[]; months: number[]; total: number }[];
  totalMonths: number[]; total: number;
}
export function nonSalaryDetails(d: Data, today: string): NonSalaryDetails {
  const p = periodOf(d.fy, today);
  const spent = cashBook(d, BLOCK_GRANT, p).byHead;
  const n = p.months.length;
  const groups = HEAD_GROUPS.map(group => {
    const rows = d.heads.filter(h => h.group === group).map(h => {
      const months = spent.get(h.id) ?? zeros(n);
      return { headId: h.id, label: headLabel(h), months, total: sum(months) };
    });
    const months = zeros(n);
    rows.forEach(r => addInto(months, r.months));
    return { group, rows, months, total: sum(months) };
  });
  const totalMonths = zeros(n);
  groups.forEach(g => addInto(totalMonths, g.months));
  return { months: p.months.map(m => m.short), groups, totalMonths, total: sum(totalMonths) };
}

// ───────── 3. Details of cheques not encashed ─────────
export interface ChequeRow { date: string; ref: string; paidTo: string; amount: number }
export interface ChequesNotEncashed { account: string; rows: ChequeRow[]; total: number }
export function chequesNotEncashed(d: Data, id: Fund): ChequesNotEncashed {
  const rows = passBookBridge(d, id).cheques.map((j): ChequeRow => {
    const amount = -bankAmount(d, j, id);
    const bill = j.refType === 'Payment' ? d.bills.find(b => b.id === j.refId) : undefined;
    if (bill) return { date: j.date, ref: bill.payment?.ref || j.voucherNo, paidTo: bill.vendor, amount };
    const expense = j.refType === 'Expense' ? d.expenses.find(e => e.id === j.refId) : undefined;
    if (expense) return { date: j.date, ref: expense.expNo || j.voucherNo, paidTo: expense.vendor || expense.description, amount };
    const moved = j.refType === 'Transfer' ? d.transfers.find(t => t.id === j.refId) : undefined;
    if (moved) return { date: j.date, ref: moved.refNo || moved.transferNo, paidTo: accountLabel(d, moved.to), amount };
    return { date: j.date, ref: j.voucherNo, paidTo: j.narration, amount };
  }).sort((a, b) => a.date.localeCompare(b.date));
  return { account: accountLabel(d, id), rows, total: sum(rows.map(r => r.amount)) };
}

// ───────── 4. Bank account details ─────────
export interface BankMonth { month: string; receipt: number; interest: number; total: number; expenditure: number }
export interface BankAccountDetails {
  account: string; opening: number; rows: BankMonth[]; totals: BankMonth;
  /** Receipts including interest, opening + receipts, payments, and what is left. */
  receipts: number; total: number; payments: number; closing: number;
  passBook: number; difference: number;
}
export function bankAccountDetails(d: Data, id: Fund, today: string): BankAccountDetails {
  const p = periodOf(d.fy, today);
  const cb = cashBook(d, id, p);
  const rows = p.months.map((m, i): BankMonth => ({ month: m.short, receipt: cb.receipts[i], interest: cb.interest[i], total: cb.receipts[i] + cb.interest[i], expenditure: cb.payments[i] }));
  const totals: BankMonth = { month: 'Total', receipt: sum(cb.receipts), interest: sum(cb.interest), total: cb.totalReceipts, expenditure: cb.totalPayments };
  const passBook = reconciliation(d, id).bankBalance;
  return {
    account: accountLabel(d, id), opening: cb.opening, rows, totals, receipts: cb.totalReceipts, total: cb.opening + cb.totalReceipts,
    payments: cb.totalPayments, closing: cb.balance, passBook, difference: passBook - cb.balance,
  };
}

// ───────── 5. Bank accounts maintained ─────────
const KEPT_BY: Record<Desk, string> = { COLLEGE: 'College office', HOSTEL: 'Hostel' };
export interface AccountsMaintained {
  offices: { desk: Desk; keptBy: string; rows: { sl: number; id: Fund; name: string; balance: number }[]; total: number }[];
  total: number;
}
export function accountsMaintained(d: Data, today: string): AccountsMaintained {
  const p = periodOf(d.fy, today);
  let sl = 0;
  const offices = (['COLLEGE', 'HOSTEL'] as Desk[]).map(desk => {
    const mine = d.accounts.filter(a => a.desk === desk);
    const ordered = [...mine.filter(a => a.id === BLOCK_GRANT), ...mine.filter(a => a.id !== BLOCK_GRANT)];
    const rows = ordered.map(a => ({ sl: ++sl, id: a.id, name: a.name, balance: cashBook(d, a.id, p).balance }));
    return { desk, keptBy: KEPT_BY[desk], rows, total: sum(rows.map(r => r.balance)) };
  }).filter(o => o.rows.length > 0); // an office whose books are not shown (the hostel, for the Superintendent) is left out
  return { offices, total: sum(offices.map(o => o.total)) };
}

// ───────── 6. Budget allocation statement ─────────
/** `moved` is budget moved in (+) or out (−) by the Principal's note orders. */
export interface BudgetRow { label: string; allot: number[]; moved: number; total: number; spent: number; balance: number }
export interface BudgetAllocation {
  funds: { label: string; amount: number }[]; fundsTotal: number;
  /** Instalments that have an approved budget, in order. */
  instalments: number[];
  groups: (BudgetRow & { group: HeadGroup; rows: BudgetRow[] })[];
  totals: BudgetRow;
  /** The Principal's note orders that moved budget between heads, oldest first, as the office writes them under the statement. */
  orders: { text: string }[];
  /** True when at least one note order has moved budget, so the statement shows a re-appropriation column. */
  anyMoved: boolean;
}
export function budgetAllocation(d: Data, today: string): BudgetAllocation {
  const p = periodOf(d.fy, today);
  const cb = cashBook(d, BLOCK_GRANT, p);
  const approved = d.budgets.filter(b => b.status === 'Approved');
  // note orders made up to the date of the statement
  const orders = (d.reappropriations ?? []).filter(m => m.status === 'Approved' && (m.orderDate ?? m.date) <= p.asOn).sort((a, b) => (a.orderDate ?? '').localeCompare(b.orderDate ?? ''));
  const headText = (id: string) => { const h = d.heads.find(x => x.id === id); return h ? `${h.code} ${h.name}` : 'a head'; };
  const instalments = [...new Set(approved.map(b => b.quarter as number))].sort((a, b) => a - b);
  const funds = [
    { label: `${p.prevFyLong} Closing Balance`, amount: cb.opening },
    ...cb.instalments.map(x => ({ label: `${d.fy} Allotment for ${instalmentName(x.instalment)}`, amount: x.amount })),
  ];
  const add = (label: string, rows: BudgetRow[]): BudgetRow => ({
    label, allot: instalments.map((_, i) => sum(rows.map(r => r.allot[i]))), moved: sum(rows.map(r => r.moved)), total: sum(rows.map(r => r.total)), spent: sum(rows.map(r => r.spent)), balance: sum(rows.map(r => r.balance)),
  });
  const groups = HEAD_GROUPS.map(group => {
    const rows = d.heads.filter(h => h.group === group).map((h): BudgetRow => {
      const allot = instalments.map(q => sum(approved.filter(b => b.quarter === q).flatMap(b => b.lines.filter(l => l.headId === h.id).map(l => l.amount))));
      const moved = sum(orders.filter(m => m.toHeadId === h.id).map(m => m.amount)) - sum(orders.filter(m => m.fromHeadId === h.id).map(m => m.amount));
      const total = sum(allot) + moved, spent = sum(cb.byHead.get(h.id) ?? []);
      return { label: headLabel(h), allot, moved, total, spent, balance: total - spent };
    });
    return { ...add(`${group} Total`, rows), group, rows };
  });
  const orderLines = orders.map(m => ({ text: `Based on the Principal's note order No. ${m.noteOrderNo} dated ${dmy(m.orderDate ?? m.date).replace(/-/g, '.')}, the balance amount of Rs. ${money2(m.amount).replace(/\.00$/, '')}/- under head ${headText(m.fromHeadId)} is transferred to ${headText(m.toHeadId)}.` }));
  return { funds, fundsTotal: sum(funds.map(f => f.amount)), instalments, groups, totals: add('TOTAL', groups), orders: orderLines, anyMoved: orders.length > 0 };
}

// ───────── 7. Hostel accounts ─────────
export interface HostelRow { sl: number; fy: string; id: Fund; name: string; previous: number; receipts: number; expenditure: number; total: number }
export interface HostelAccounts { rows: HostelRow[]; totals: { previous: number; receipts: number; expenditure: number; total: number } }
export function hostelAccounts(d: Data, today: string): HostelAccounts {
  const p = periodOf(d.fy, today);
  const rows = d.accounts.filter(a => a.desk === 'HOSTEL').map((a, i): HostelRow => {
    const cb = cashBook(d, a.id, p);
    return { sl: i + 1, fy: p.fyLong, id: a.id, name: a.name, previous: cb.opening, receipts: cb.totalReceipts, expenditure: cb.totalPayments, total: cb.balance };
  });
  const t = (k: 'previous' | 'receipts' | 'expenditure' | 'total') => sum(rows.map(r => r[k]));
  return { rows, totals: { previous: t('previous'), receipts: t('receipts'), expenditure: t('expenditure'), total: t('total') } };
}

// ───────── the papers ─────────
export type StatementId = 'block-grant' | 'non-salary' | 'cheques' | 'bank' | 'accounts' | 'budget' | 'hostel';
export interface StatementInfo {
  id: StatementId; title: string; note: string;
  /** Prepared for one chosen account (the others are fixed: the Block Grant account, or every account). */
  perAccount: boolean;
  /** The hostel desks prepare it too, for the hostel accounts. */
  hostel: boolean;
}
export const STATEMENTS: StatementInfo[] = [
  { id: 'block-grant', title: 'Block Grant receipt and expenditure', note: 'From the opening balance to the pass book balance', perAccount: false, hostel: false },
  { id: 'non-salary', title: 'Non Salary I and II details', note: 'Expenditure under each head, month by month', perAccount: false, hostel: false },
  { id: 'cheques', title: 'Cheques not encashed', note: 'Payments that have not reached the pass book', perAccount: true, hostel: true },
  { id: 'bank', title: 'Bank account details', note: 'Receipts and expenditure of one account, month by month', perAccount: true, hostel: true },
  { id: 'accounts', title: 'Bank accounts maintained', note: 'Every account with its balance', perAccount: false, hostel: false },
  { id: 'budget', title: 'Budget allocation', note: 'Allotment, expenditure and balance under each head', perAccount: false, hostel: false },
  { id: 'hostel', title: 'Hostel accounts', note: 'Receipts and expenditure of every hostel account', perAccount: false, hostel: true },
];

export type Cell = string | number | null;
/** 'money' prints with paise, 'whole' in whole rupees; both are right-aligned. */
export interface Col { label: string; kind: 'text' | 'money' | 'whole'; nowrap?: boolean }
export interface Row { cells: Cell[]; style?: 'section' | 'total'; indent?: boolean }
export type Block =
  | { kind: 'table'; caption?: string; columns: Col[]; rows: Row[]; noHeader?: boolean; narrow?: boolean; empty?: string }
  | { kind: 'note'; text: string; tone?: 'rose' };
export interface Sheet {
  id: StatementId; heading: string[]; blocks: Block[]; certificate: string; signature: string;
  /** Too wide for an upright page: printed sideways. */
  landscape: boolean;
  file: string;
}

const text = (label: string, nowrap = false): Col => ({ label, kind: 'text', nowrap });
const money = (label: string): Col => ({ label, kind: 'money' });
const whole = (label: string): Col => ({ label, kind: 'whole' });
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'account';

function blockGrantSheet(d: Data, today: string): Block[] {
  const p = periodOf(d.fy, today);
  const b = blockGrantStatement(d, today);
  const rows: Row[] = [];
  rows.push({ cells: [`Opening Balance as on ${dmy(p.openingDate)}`, '', null, b.opening] });
  rows.push({ cells: ['Block Grant', '', null, b.instalments.length ? null : 0], style: 'section' });
  b.instalments.forEach((x, i) => rows.push({ cells: [x.label, dmy(x.date), x.amount, i === b.instalments.length - 1 ? b.instalmentTotal : null], indent: true }));
  rows.push({ cells: [`Other Receipt ${p.from} to ${p.to}`, '', b.otherReceipts, b.otherReceipts] });
  rows.push({ cells: ['Interests', '', null, b.interests.length ? null : 0], style: 'section' });
  b.interests.forEach((x, i) => rows.push({ cells: ['Interest', dmy(x.date), x.amount, i === b.interests.length - 1 ? b.interestTotal : null], indent: true }));
  rows.push({ cells: ['Grand Total', '', null, b.grandTotal], style: 'total' });
  rows.push({ cells: ['Non Salary I', '', b.nonSalary['Non Salary I'], null] });
  rows.push({ cells: ['Non Salary II', '', b.nonSalary['Non Salary II'], null] });
  b.otherOut.forEach(x => rows.push({ cells: [x.label, '', x.amount, null] }));
  rows.push({ cells: ['Total Expenditure', '', null, b.totalExpenditure], style: 'total' });
  rows.push({ cells: ['Total', '', null, b.total], style: 'total' });
  rows.push({ cells: [`As per C/B Cash Book as on ${dmy(p.asOn)}`, '', null, b.bookBalance] });
  rows.push({ cells: ['Difference Amount Cheque not realized', '', null, b.chequesNotRealized] });
  b.adjustments.forEach(x => rows.push({ cells: [x.label, '', null, x.amount] }));
  rows.push({ cells: [`As per Bank Pass Book as on ${dmy(p.asOn)}`, '', null, b.passBook], style: 'total' });
  const blocks: Block[] = [{ kind: 'table', columns: [text('Particulars'), text('Date', true), money('Rs.'), money('Rs.')], rows }];
  if (!b.agrees) blocks.push({ kind: 'note', tone: 'rose', text: `The Total above (${money2(b.total)}) does not equal the cash book balance (${money2(b.bookBalance)}). This should never happen: check the day book for an entry that is out of balance.` });
  return blocks;
}

function nonSalarySheet(d: Data, today: string): Block[] {
  const x = nonSalaryDetails(d, today);
  const columns = [text('Sl.No', true), text('Head'), ...x.months.map(whole), whole('Total')];
  const blocks: Block[] = x.groups.map((g, gi): Block => ({
    kind: 'table', caption: g.group, columns,
    rows: [
      ...g.rows.map((r, i): Row => ({ cells: [i + 1, r.label, ...r.months, r.total] })),
      { cells: ['', `${g.group} Total`, ...g.months, g.total], style: 'total' },
      ...(gi === x.groups.length - 1 ? [{ cells: ['', 'Non Salary Total (I & II)', ...x.totalMonths, x.total], style: 'total' } as Row] : []),
    ],
  }));
  return blocks;
}

function chequesSheet(d: Data, id: Fund): Block[] {
  const x = chequesNotEncashed(d, id);
  const rows: Row[] = x.rows.map((r, i) => ({ cells: [i + 1, dmy(r.date), r.ref, r.paidTo, r.amount, ''] }));
  if (rows.length) rows.push({ cells: ['', '', '', 'Total', x.total, ''], style: 'total' });
  return [{
    kind: 'table', rows, empty: 'Every payment from this account has reached the pass book.',
    columns: [text('Sl.No', true), text('Date', true), text('Cheque / reference no.'), text('Paid to'), money('Amount Rs.'), text('Date encashed')],
  }];
}

function bankSheet(d: Data, id: Fund, today: string): Block[] {
  const p = periodOf(d.fy, today);
  const x = bankAccountDetails(d, id, today);
  const line = (r: BankMonth): Cell[] => [r.month, r.receipt, r.interest, r.total, r.expenditure];
  const blocks: Block[] = [
    { kind: 'table', columns: [text('Month', true), money('Receipt'), money('Interest'), money('Total'), money('Expenditure')], rows: [...x.rows.map((r): Row => ({ cells: line(r) })), { cells: line(x.totals), style: 'total' }] },
    {
      kind: 'table', noHeader: true, narrow: true, columns: [text('Particulars'), money('Rs.')],
      rows: [
        { cells: [`O/B as per Pass Book as on ${dmy(p.openingDate, '.')}`, x.opening] },
        { cells: ['Receipt', x.receipts] },
        { cells: ['Total', x.total], style: 'total' },
        { cells: ['Payments', x.payments] },
        { cells: ['Closing Balance', x.closing], style: 'total' },
        { cells: [`Closing Balance as per pass Book as on ${dmy(p.asOn, '.')}`, x.passBook] },
      ],
    },
  ];
  if (x.difference !== 0) blocks.push({ kind: 'note', text: `Difference ${money2(Math.abs(x.difference))}: entries not yet in the pass book or not yet in the cash book. See Bank reconciliation.` });
  return blocks;
}

function accountsSheet(d: Data, today: string): Block[] {
  const x = accountsMaintained(d, today);
  const rows: Row[] = [];
  x.offices.forEach(o => {
    if (!o.rows.length) return;
    o.rows.forEach(r => rows.push({ cells: [r.sl, r.name, o.keptBy, r.balance] }));
    rows.push({ cells: ['', `Total: ${o.keptBy}`, '', o.total], style: 'total' });
  });
  rows.push({ cells: ['', 'Grand Total', '', x.total], style: 'total' });
  return [{ kind: 'table', columns: [text('Sl.No', true), text('Account'), text('Kept by', true), money('Balance Rs.')], rows }];
}

function budgetSheet(d: Data, today: string): Block[] {
  const p = periodOf(d.fy, today);
  const x = budgetAllocation(d, today);
  const line = (sl: Cell, r: BudgetRow): Cell[] => [sl, r.label, ...r.allot, ...(x.anyMoved ? [r.moved] : []), r.total, r.spent, r.balance];
  const rows: Row[] = [];
  let sl = 0;
  x.groups.forEach(g => {
    rows.push({ cells: ['', g.group, ...x.instalments.map(() => null), ...(x.anyMoved ? [null] : []), null, null, null], style: 'section' });
    g.rows.forEach(r => rows.push({ cells: line(++sl, r) }));
    rows.push({ cells: line('', g), style: 'total' });
  });
  rows.push({ cells: line('', x.totals), style: 'total' });
  return [
    {
      kind: 'table', caption: 'Funds available', noHeader: true, narrow: true, columns: [text('Particulars'), money('Rs.')],
      rows: [...x.funds.map((f): Row => ({ cells: [f.label, f.amount] })), { cells: ['Total', x.fundsTotal], style: 'total' }],
    },
    {
      kind: 'table', rows,
      columns: [text('S.No', true), text('Detailed / Sub-detailed head'), ...x.instalments.map(q => money(`Allotment against ${instalmentName(q)}`)), ...(x.anyMoved ? [money('Re-appropriation (+/-)')] : []), money('Total'), money(`Expenditure up to ${p.toMid}`), money('Balance')],
    },
    ...x.orders.map((o, i): Block => ({ kind: 'note', text: `${i + 1}. ${o.text}` })),
  ];
}

function hostelSheet(d: Data, today: string): Block[] {
  const x = hostelAccounts(d, today);
  return [{
    kind: 'table', empty: 'There is no hostel account yet.',
    columns: [text('S.No', true), text('Financial year', true), text('Account'), money('Previous balance'), money('Receipts'), money('Expenditure'), money('Total')],
    rows: x.rows.length ? [
      ...x.rows.map((r): Row => ({ cells: [r.sl, r.fy, r.name, r.previous, r.receipts, r.expenditure, r.total] })),
      { cells: ['', '', 'Total', x.totals.previous, x.totals.receipts, x.totals.expenditure, x.totals.total], style: 'total' },
    ] : [],
  }];
}

/** One statement laid out as the office's paper. `account` is used only by the statements prepared for one chosen account. */
export function sheetOf(d: Data, today: string, id: StatementId, account: Fund): Sheet {
  const p = periodOf(d.fy, today);
  const name = accountLabel(d, account);
  const base = { id, certificate: CERTIFICATE, signature: 'PRINCIPAL', landscape: false };
  switch (id) {
    case 'block-grant':
      return {
        ...base, file: `block-grant-statement-${today}.csv`, blocks: blockGrantSheet(d, today),
        heading: [COLLEGE_NAME, `BLOCK GRANT RECEIPT & EXPENDITURE STATEMENT FOR THE FINANCIAL YEAR ${p.fy}`, p.line, `Account: ${accountLabel(d, BLOCK_GRANT)}`],
      };
    case 'non-salary':
      return {
        ...base, landscape: true, file: `non-salary-details-${today}.csv`, blocks: nonSalarySheet(d, today),
        heading: [COLLEGE_NAME, `NON SALARY I AND NON SALARY II DETAILS FOR THE FINANCIAL YEAR ${p.fy}`, p.line],
      };
    case 'cheques':
      return {
        ...base, file: `cheques-not-encashed-${slug(name)}-${today}.csv`, blocks: chequesSheet(d, account),
        heading: [COLLEGE_NAME, 'DETAILS OF CHEQUES NOT ENCASHED', `Account: ${name} · as on ${dmy(p.asOn)}`],
      };
    case 'bank':
      return {
        ...base, file: `bank-account-details-${slug(name)}-${today}.csv`, blocks: bankSheet(d, account, today),
        heading: [
          COLLEGE_NAME, `RECEIPT AND EXPENDITURE STATEMENTS OF FINANCIAL YEAR ${p.fyLong}`, 'Bank Account details', `Account: ${name}`,
          `O/B as per pass book as on date ${dmy(p.openingDate, '.')}: ${money2(bankAccountDetails(d, account, today).opening)}`,
        ],
      };
    case 'accounts':
      return {
        ...base, file: `bank-accounts-maintained-${today}.csv`, blocks: accountsSheet(d, today),
        heading: [COLLEGE_NAME, 'DETAILS OF BANK ACCOUNTS MAINTAINED BY THE INSTITUTION', `Balance as on ${dmy(p.asOn)}`],
      };
    case 'budget':
      return {
        ...base, landscape: true, file: `budget-allocation-${today}.csv`, blocks: budgetSheet(d, today),
        heading: [COLLEGE_NAME, `BUDGET ALLOCATION FOR FY ${p.fy}`, p.line],
      };
    case 'hostel':
      return {
        ...base, signature: 'PRINCIPAL AND WARDEN', file: `hostel-accounts-${today}.csv`, blocks: hostelSheet(d, today),
        heading: [COLLEGE_NAME, 'HOSTEL ACCOUNTS: RECEIPT AND EXPENDITURE DETAILS', `Financial year ${p.fyLong} · as on ${dmy(p.asOn)}`],
      };
  }
}

/** The paper as rows for a CSV file: the same lines in the same order, amounts as plain numbers. */
export function sheetCsv(sheet: Sheet): (string | number)[][] {
  const out: (string | number)[][] = sheet.heading.map(h => [h]);
  for (const b of sheet.blocks) {
    out.push([]);
    if (b.kind === 'note') { out.push([b.text]); continue; }
    if (b.caption) out.push([b.caption]);
    if (!b.noHeader) out.push(b.columns.map(c => c.label));
    if (!b.rows.length && b.empty) out.push([b.empty]);
    b.rows.forEach(r => out.push(r.cells.map(c => c ?? '')));
  }
  out.push([], [sheet.certificate], [], [sheet.signature]);
  return out;
}
