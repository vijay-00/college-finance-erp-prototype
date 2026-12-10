// Pure read-only calculations over the data. Every figure on screen comes from here,
// and money figures are always derived from posted journals, never copied from other screens.
import type { Bill, Budget, Data, Fund, HostelExpense, Journal, Purchase, Tender } from './types';
import { ACC, BANK_OF, GRANT_HEAD, HOSTEL_FEES_HEAD, expenseAccount } from './seed';
import { MONTHS, daysBetween, fyMonthIndex } from './format';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function accountName(d: Data, code: string): string {
  const fixed: Record<string, string> = {
    [ACC.COLLEGE_BANK]: 'College bank account',
    [ACC.HOSTEL_BANK]: 'Hostel bank account',
    [ACC.OPENING_COLLEGE]: 'College fund · opening balance',
    [ACC.OPENING_HOSTEL]: 'Hostel fund · opening balance',
    [ACC.BANK_INTEREST]: 'Bank interest received',
    [ACC.BANK_CHARGES]: 'Bank charges',
    [ACC.HOSTEL_EXPENSE]: 'Hostel payments',
  };
  if (fixed[code]) return fixed[code];
  const receiptHead = d.receiptHeads.find(h => h.account === code);
  if (receiptHead) return `${receiptHead.name} received`;
  const head = d.heads.find(h => expenseAccount(h.code) === code);
  return head ? `${head.name} expenses` : `Account ${code}`;
}

/** Debit-positive balance of one account. */
export function accountBalance(d: Data, code: string): number {
  let b = 0;
  for (const j of d.journals) for (const l of j.lines) if (l.account === code) b += l.debit - l.credit;
  return b;
}

export interface FundSummary {
  fund: Fund; opening: number; moneyIn: number; spent: number; balance: number;
  /** Hostel: expenses waiting for the Principal. College: bills submitted, verified or approved but not yet paid. */
  pending: number;
  /** balance − pending: what can still be committed without overspending. */
  available: number;
  spentPct: number;
}
export function fundSummary(d: Data, fund: Fund): FundSummary {
  const bank = BANK_OF[fund];
  let opening = 0, moneyIn = 0, spent = 0;
  for (const j of d.journals) {
    if (j.fund !== fund) continue;
    for (const l of j.lines) {
      if (l.account !== bank) continue;
      if (j.kind === 'Opening') opening += l.debit - l.credit;
      else { moneyIn += l.debit; spent += l.credit; }
    }
  }
  const balance = opening + moneyIn - spent;
  const pending = fund === 'HOSTEL'
    ? sum(d.expenses.filter(e => e.status === 'Pending Principal Approval').map(e => e.amount))
    : sum(d.bills.filter(isCommitted).map(b => b.amount));
  const total = opening + moneyIn;
  return { fund, opening, moneyIn, spent, balance, pending, available: balance - pending, spentPct: total > 0 ? (spent / total) * 100 : 0 };
}

/** A bill that has left the Accountant's desk but is not paid yet reserves budget. */
export const isCommitted = (b: Bill) => b.status === 'Pending Verification' || b.status === 'Pending Principal Approval' || b.status === 'Approved';

export interface HeadRow { headId: string; code: string; name: string; allocated: number; paid: number; committed: number; available: number; usedPct: number }
export function headRow(d: Data, headId: string, excludeBillId?: string): HeadRow {
  const head = d.heads.find(h => h.id === headId)!;
  const allocated = sum(d.budgets.filter(b => b.status === 'Approved').flatMap(b => b.lines.filter(l => l.headId === headId).map(l => l.amount)));
  const bills = d.bills.filter(b => b.headId === headId && b.id !== excludeBillId);
  const paid = sum(bills.filter(b => b.status === 'Paid').map(b => b.amount));
  const committed = sum(bills.filter(isCommitted).map(b => b.amount));
  return { headId, code: head?.code ?? '', name: head?.name ?? headId, allocated, paid, committed, available: allocated - paid - committed, usedPct: allocated > 0 ? ((paid + committed) / allocated) * 100 : 0 };
}
export const headRows = (d: Data): HeadRow[] => d.heads.map(h => headRow(d, h.id));
export const budgetTotal = (b: Budget) => sum(b.lines.map(l => l.amount));
export const approvedBudgetTotal = (d: Data) => sum(d.budgets.filter(b => b.status === 'Approved').map(budgetTotal));
export const sanctionTotal = (d: Data) => sum(d.sanctions.filter(s => s.status === 'Posted').map(s => s.amount));
export const collectionTotal = (d: Data) => sum(d.collections.map(c => c.amount));
export const purchaseTotal = (p: Purchase) => sum(p.items.map(i => i.qty * i.rate));
export const purchaseQuote = (p: Purchase) => p.quotations.find(q => q.vendorId === p.selectedVendorId)?.amount ?? purchaseTotal(p);
export const lowestBid = (t: Tender) => [...t.bids].filter(b => b.qualified).sort((a, b) => a.amount - b.amount)[0];
export const vendorName = (d: Data, id?: string) => d.vendors.find(v => v.id === id)?.name ?? '—';
export const headName = (d: Data, id: string) => d.heads.find(h => h.id === id)?.name ?? '—';
export const studentName = (d: Data, id: string) => d.students.find(s => s.id === id)?.name ?? '—';

/** Date an item last changed hands — used for "days waiting". */
export const lastEventAt = (x: { history: { at: string }[] }) => x.history[x.history.length - 1]?.at ?? '';

export type ApprovalKind = 'bills' | 'budgets' | 'purchases' | 'tenders' | 'hostel';
export interface ApprovalItem { kind: ApprovalKind; kindLabel: string; id: string; title: string; sub: string; amount: number; since: string; daysWaiting: number; stage: string }
/** Everything sitting on the Principal's desk, oldest first. */
export function principalQueue(d: Data, today: string): ApprovalItem[] {
  const mk = (kind: ApprovalKind, kindLabel: string, id: string, title: string, sub: string, amount: number, since: string, stage: string): ApprovalItem =>
    ({ kind, kindLabel, id, title, sub, amount, since, daysWaiting: Math.max(0, daysBetween(since, today)), stage });
  const out: ApprovalItem[] = [
    ...d.bills.filter(b => b.status === 'Pending Principal Approval').map(b => mk('bills', 'Payment', b.id, `Payment ${b.billNo.slice(-4)} · ${headName(d, b.headId)}`, b.vendor, b.amount, lastEventAt(b), 'Verified')),
    ...d.budgets.filter(b => b.status === 'Submitted').map(b => mk('budgets', 'Budget', b.id, b.title, `${b.lines.length} budget heads`, budgetTotal(b), lastEventAt(b), 'Submitted')),
    ...d.purchases.filter(p => p.status === 'Pending Principal Approval').map(p => mk('purchases', 'Purchase', p.id, p.title, `${p.reqNo} · ${p.quotations.length} quotations`, purchaseQuote(p), lastEventAt(p), 'Verified')),
    ...d.tenders.filter(t => t.status === 'Pending Principal Approval').map(t => mk('tenders', 'Tender', t.id, t.title, `${t.refNo} · ${t.bids.length} bids`, lowestBid(t)?.amount ?? t.estimate, lastEventAt(t), 'Verified')),
    ...d.expenses.filter(e => e.status === 'Pending Principal Approval').map(e => mk('hostel', 'Hostel', e.id, e.description, `Warden · ${e.category}`, e.amount, lastEventAt(e), 'Pending')),
  ];
  return out.sort((a, b) => a.since.localeCompare(b.since));
}
export function principalCounts(d: Data, today: string): Record<ApprovalKind, number> & { total: number } {
  const q = principalQueue(d, today);
  const c = { bills: 0, budgets: 0, purchases: 0, tenders: 0, hostel: 0, total: q.length };
  q.forEach(i => { c[i.kind]++; });
  return c;
}

export interface LedgerRow { journal: Journal; debit: number; credit: number; balance: number }
/** One account's entries with a running debit-positive balance. */
export function ledger(d: Data, code: string, from?: string, to?: string): { opening: number; rows: LedgerRow[]; closing: number } {
  let balance = 0, opening = 0;
  const rows: LedgerRow[] = [];
  for (const j of d.journals) {
    for (const l of j.lines) {
      if (l.account !== code) continue;
      if (from && j.date < from) { balance += l.debit - l.credit; opening = balance; continue; }
      if (to && j.date > to) continue;
      balance += l.debit - l.credit;
      rows.push({ journal: j, debit: l.debit, credit: l.credit, balance });
    }
  }
  return { opening, rows, closing: balance };
}
export const accountCodes = (d: Data): string[] => [...new Set(d.journals.flatMap(j => j.lines.map(l => l.account)))].sort();

export interface TrialRow { code: string; name: string; openingDebit: number; openingCredit: number; periodDebit: number; periodCredit: number; closingDebit: number; closingCredit: number }
export function trialBalance(d: Data): { rows: TrialRow[]; totals: Omit<TrialRow, 'code' | 'name'> } {
  const rows = accountCodes(d).map(code => {
    let od = 0, oc = 0, pd = 0, pc = 0;
    for (const j of d.journals) for (const l of j.lines) {
      if (l.account !== code) continue;
      if (j.kind === 'Opening') { od += l.debit; oc += l.credit; } else { pd += l.debit; pc += l.credit; }
    }
    const net = od + pd - oc - pc;
    return { code, name: accountName(d, code), openingDebit: od, openingCredit: oc, periodDebit: pd, periodCredit: pc, closingDebit: net > 0 ? net : 0, closingCredit: net < 0 ? -net : 0 };
  });
  const t = (k: keyof Omit<TrialRow, 'code' | 'name'>) => sum(rows.map(r => r[k]));
  return { rows, totals: { openingDebit: t('openingDebit'), openingCredit: t('openingCredit'), periodDebit: t('periodDebit'), periodCredit: t('periodCredit'), closingDebit: t('closingDebit'), closingCredit: t('closingCredit') } };
}

/** Cumulative money received and spent on a fund's bank account, month by month up to `today`. */
export function monthlyFlow(d: Data, fund: Fund, today: string): { month: string; received: number; spent: number; inMonth: number; outMonth: number }[] {
  const bank = BANK_OF[fund];
  const inn = Array(12).fill(0), out = Array(12).fill(0);
  for (const j of d.journals) {
    if (j.fund !== fund || j.kind === 'Opening') continue;
    for (const l of j.lines) if (l.account === bank) { inn[fyMonthIndex(j.date)] += l.debit; out[fyMonthIndex(j.date)] += l.credit; }
  }
  const last = fyMonthIndex(today);
  let r = 0, s = 0;
  return MONTHS.slice(0, last + 1).map((month, i) => { r += inn[i]; s += out[i]; return { month, received: r, spent: s, inMonth: inn[i], outMonth: out[i] }; });
}

export function hostelByCategory(d: Data): { category: string; amount: number }[] {
  const m = new Map<string, number>();
  d.expenses.filter(e => e.status === 'Approved').forEach(e => m.set(e.category, (m.get(e.category) ?? 0) + e.amount));
  return [...m.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}
// ───────── receipts ─────────
/** One line of the Receipts page, whatever it is kept as underneath (sanction, student collection or other receipt). */
export interface ReceiptRow {
  key: string; source: 'sanction' | 'collection' | 'receipt'; id: string; fund: Fund; receiptNo: string; date: string;
  headId: string; headName: string; from: string; amount: number; mode: string; refNo: string; description: string;
  document?: string; status: 'Draft' | 'Posted';
}
export const receiptHeadName = (d: Data, id: string) => d.receiptHeads.find(h => h.id === id)?.name ?? '—';
export function receiptRows(d: Data, fund: Fund): ReceiptRow[] {
  const voucher = (refType: string, refId: string) => d.journals.find(j => j.refType === refType && j.refId === refId)?.voucherNo ?? '';
  const rows: ReceiptRow[] = [];
  if (fund === 'COLLEGE') {
    for (const x of d.sanctions) rows.push({
      key: 'S' + x.id, source: 'sanction', id: x.id, fund, receiptNo: voucher('Sanction', x.id) || 'Not posted yet', date: x.date, headId: GRANT_HEAD, headName: receiptHeadName(d, GRANT_HEAD),
      from: x.department, amount: x.amount, mode: 'Treasury transfer', refNo: x.refNo, description: x.remarks || `Quarter ${x.quarter} release`, document: x.document, status: x.status,
    });
  } else {
    for (const c of d.collections) rows.push({
      key: 'C' + c.id, source: 'collection', id: c.id, fund, receiptNo: c.receiptNo, date: c.date, headId: c.headId ?? HOSTEL_FEES_HEAD, headName: receiptHeadName(d, c.headId ?? HOSTEL_FEES_HEAD),
      from: d.students.find(s => s.id === c.studentId)?.name ?? 'Student', amount: c.amount, mode: c.mode, refNo: '', description: c.description, document: c.document, status: 'Posted',
    });
  }
  for (const r of d.receipts) if (r.fund === fund) rows.push({
    key: 'R' + r.id, source: 'receipt', id: r.id, fund, receiptNo: r.receiptNo, date: r.date, headId: r.headId, headName: receiptHeadName(d, r.headId),
    from: r.from, amount: r.amount, mode: r.mode, refNo: r.refNo, description: r.description, document: r.document, status: r.status,
  });
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.receiptNo.localeCompare(a.receiptNo));
}
/** Posted receipts of one account, totalled by receipt head (heads with nothing received are included, at zero). */
export function receiptsByHead(d: Data, fund: Fund): { headId: string; name: string; kind: string; amount: number; count: number }[] {
  const rows = receiptRows(d, fund).filter(r => r.status === 'Posted');
  return d.receiptHeads.filter(h => h.fund === fund).map(h => {
    const mine = rows.filter(r => r.headId === h.id);
    return { headId: h.id, name: h.name, kind: h.kind, amount: sum(mine.map(r => r.amount)), count: mine.length };
  });
}

/**
 * The Receipts and Payments account of one fund for the year so far, straight from the ledger:
 * opening balance + everything received (by head) − everything paid (by head) = closing balance.
 */
export interface RpLine { account: string; label: string; amount: number; count: number }
export function receiptsPaymentsAccount(d: Data, fund: Fund, upTo?: string): { opening: number; receipts: RpLine[]; totalReceipts: number; payments: RpLine[]; totalPayments: number; closing: number } {
  const bank = BANK_OF[fund];
  let opening = 0;
  const rec = new Map<string, RpLine>(), pay = new Map<string, RpLine>();
  const add = (m: Map<string, RpLine>, account: string, amount: number, label?: string) => {
    const line = m.get(account) ?? { account, label: label ?? accountName(d, account).replace(/ received$| expenses$/, ''), amount: 0, count: 0 };
    line.amount += amount; line.count += 1; m.set(account, line);
  };
  for (const j of d.journals) {
    if (j.fund !== fund || (upTo && j.date > upTo)) continue;
    if (j.kind === 'Opening') { opening += sum(j.lines.filter(l => l.account === bank).map(l => l.debit - l.credit)); continue; }
    if (!j.lines.some(l => l.account === bank)) continue;
    for (const l of j.lines) {
      if (l.account === bank) continue;
      if (l.credit > 0) add(rec, l.account, l.credit);
      // every hostel payment goes to one ledger account, so the payment head (its category) is what the line is named after
      const category = l.account === ACC.HOSTEL_EXPENSE && j.refType === 'Expense' ? d.expenses.find(e => e.id === j.refId)?.category : undefined;
      if (l.debit > 0) add(pay, category ? `${l.account}:${category}` : l.account, l.debit, category);
    }
  }
  const receipts = [...rec.values()].sort((a, b) => a.account.localeCompare(b.account));
  const payments = [...pay.values()].sort((a, b) => b.amount - a.amount);
  const totalReceipts = sum(receipts.map(r => r.amount)), totalPayments = sum(payments.map(p => p.amount));
  return { opening, receipts, totalReceipts, payments, totalPayments, closing: opening + totalReceipts - totalPayments };
}

export const studentPaid = (d: Data, studentId: string) => sum(d.collections.filter(c => c.studentId === studentId).map(c => c.amount));
export const isPendingExpense = (e: HostelExpense) => e.status === 'Pending Principal Approval';

export interface ReconSummary { bankBalance: number; bookBalance: number; matched: number; unmatchedBank: number; unmatchedBook: number; difference: number }
/** Statement balance = opening + every statement line. Book balance comes from the ledger. */
export function reconciliation(d: Data, fund: Fund): ReconSummary & { unmatchedBookJournals: Journal[] } {
  const bank = BANK_OF[fund];
  const lines = d.bankLines.filter(l => l.fund === fund);
  const opening = sum(d.journals.filter(j => j.fund === fund && j.kind === 'Opening').flatMap(j => j.lines.filter(l => l.account === bank).map(l => l.debit - l.credit)));
  const matchedIds = new Set(lines.map(l => l.matchedJournalId).filter(Boolean));
  const unmatchedBookJournals = d.journals.filter(j => j.fund === fund && j.kind !== 'Opening' && j.lines.some(l => l.account === bank) && !matchedIds.has(j.id));
  const bankBalance = opening + sum(lines.map(l => l.amount));
  const bookBalance = accountBalance(d, bank);
  return { bankBalance, bookBalance, matched: lines.filter(l => l.matchedJournalId).length, unmatchedBank: lines.filter(l => !l.matchedJournalId).length, unmatchedBook: unmatchedBookJournals.length, difference: bankBalance - bookBalance, unmatchedBookJournals };
}
/** Amount a journal moved on its fund's bank account (positive = money in). */
export const bankAmount = (j: Journal) => sum(j.lines.filter(l => l.account === BANK_OF[j.fund]).map(l => l.debit - l.credit));

export interface Check { label: string; ok: boolean; detail: string }
/** The books are checked after every change. A failed check is a bug, not a warning. */
export function checks(d: Data): Check[] {
  const c: Check[] = [];
  const add = (label: string, ok: boolean, detail = '') => c.push({ label, ok, detail });
  add('Every journal entry balances', d.journals.every(j => sum(j.lines.map(l => l.debit)) === sum(j.lines.map(l => l.credit))));
  const tb = trialBalance(d).totals;
  add('Trial balance: total debits equal total credits', tb.closingDebit === tb.closingCredit && tb.periodDebit === tb.periodCredit, `${tb.closingDebit} / ${tb.closingCredit}`);
  const col = fundSummary(d, 'COLLEGE'), hos = fundSummary(d, 'HOSTEL');
  add('College: opening + sanctioned − spent = bank book balance', col.balance === accountBalance(d, ACC.COLLEGE_BANK));
  add('Hostel: opening + collection − spent = bank book balance', hos.balance === accountBalance(d, ACC.HOSTEL_BANK));
  add('No bank account is overdrawn', col.balance >= 0 && hos.balance >= 0);
  add('Sanction ledger equals posted sanctions', -accountBalance(d, ACC.SANCTION) === sanctionTotal(d));
  add('Hostel fee ledger equals receipts issued', -sum(d.receiptHeads.filter(h => h.kind === 'fees').map(h => accountBalance(d, h.account))) === collectionTotal(d));
  const rows = headRows(d);
  add('No budget head is overspent (paid + committed ≤ approved)', rows.every(r => r.paid + r.committed <= r.allocated), rows.filter(r => r.paid + r.committed > r.allocated).map(r => r.name).join(', '));
  add('Every payment in the workflow sits on an approved budget head', d.bills.filter(b => b.status !== 'Draft' && b.status !== 'Rejected' && b.status !== 'Returned').every(b => headRow(d, b.headId).allocated > 0));
  const posted = (refType: string, id: string) => d.journals.filter(j => j.refType === refType && j.refId === id).length;
  add('Paid payments are posted exactly once; unpaid payments are not posted', d.bills.every(b => posted('Payment', b.id) === (b.status === 'Paid' ? 1 : 0)));
  add('Head expenditure in the ledger equals paid payments', d.heads.every(h => accountBalance(d, expenseAccount(h.code)) === headRow(d, h.id).paid));
  add('Posted sanctions are in the ledger exactly once; drafts are not', d.sanctions.every(s => posted('Sanction', s.id) === (s.status === 'Posted' ? 1 : 0)));
  add('Approved hostel expenses are posted once; pending, returned and rejected are not', d.expenses.every(e => posted('Expense', e.id) === (e.status === 'Approved' ? 1 : 0)));
  add('Hostel expenses waiting for approval do not exceed the hostel balance', hos.pending <= hos.balance);
  add('Every hostel receipt is in the ledger exactly once', d.collections.every(x => posted('Collection', x.id) === 1) && d.receipts.every(x => posted('Receipt', x.id) + (x.bankLineId ? posted('BankLine', x.bankLineId) : 0) === (x.status === 'Posted' ? 1 : 0)));
  const uniq = (xs: string[]) => new Set(xs).size === xs.length;
  add('Payment, receipt and voucher numbers are unique', uniq(d.bills.map(b => b.billNo)) && uniq([...d.collections.map(x => x.receiptNo), ...d.receipts.map(x => x.receiptNo)]) && uniq(d.journals.map(j => j.voucherNo)));
  add('Only approved budgets count towards allocations', d.budgets.filter(b => b.status !== 'Approved').every(b => b.history.every(h => h.action !== 'Approved') || b.status === 'Approved'));
  add('A bank statement line is matched to at most one book entry', uniq(d.bankLines.map(l => l.matchedJournalId).filter((x): x is string => !!x)));
  return c;
}
