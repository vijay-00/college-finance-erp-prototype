// Pure read-only calculations over the data. Every figure on screen comes from here,
// and money figures are always derived from posted journals, never copied from other screens.
import type { Account, Bill, Bid, Budget, Data, Desk, Fund, HostelExpense, Journal, PaymentUse, Purchase, ReceiptHead } from './types';
import { ACC, BLOCK_GRANT, GRANT_HEAD, HOSTEL_FEES_HEAD, MAIN_HOSTEL, RECEIPT_HEAD_GROUPS, expenseAccount, heldCode } from './seed';
import { MONTHS, daysBetween, fyMonthIndex } from './format';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// ───────── bank accounts ─────────
export const accountOf = (d: Data, id: Fund): Account | undefined => d.accounts.find(a => a.id === id);
/** Ledger code of an account's bank balance. */
export const bankOf = (d: Data, id: Fund): string => accountOf(d, id)?.bank ?? '';
export const deskOf = (d: Data, id: Fund): Desk => accountOf(d, id)?.desk ?? 'COLLEGE';
/** The account's name as shown on screen, for example "Block Grant account". */
export const accountLabel = (d: Data, id: Fund): string => accountOf(d, id)?.name ?? 'Account';
export const accountNote = (d: Data, id: Fund): string => accountOf(d, id)?.note ?? '';
export const accountsOf = (d: Data, desk: Desk): Account[] => d.accounts.filter(a => a.desk === desk);
/** Only the Block Grant account is spent against budget heads. */
export const isBudgeted = (id: Fund) => id === BLOCK_GRANT;

/** Name of a ledger account. */
export function accountName(d: Data, code: string): string {
  const bank = d.accounts.find(a => a.bank === code);
  if (bank) return bank.name;
  const opening = d.accounts.find(a => a.openingCode === code);
  if (opening) return `${opening.name} · opening balance`;
  const held = d.accounts.find(a => heldCode(a.bank) === code);
  if (held) return `${held.name} · held for others`;
  const fixed: Record<string, string> = {
    [ACC.BANK_INTEREST]: 'Bank interest received',
    [ACC.BANK_CHARGES]: 'Bank charges',
    [ACC.HOSTEL_EXPENSE]: 'Hostel payments',
    [ACC.OTHER_PAYMENTS]: 'Payments from other accounts',
    [ACC.ADVANCES]: 'Advances to staff',
  };
  if (fixed[code]) return fixed[code];
  const receiptHead = d.receiptHeads.find(h => h.account === code);
  // "Fees collected", not "Fees collected received"
  if (receiptHead) return /\b(received|collected|recovered)$/i.test(receiptHead.name) ? receiptHead.name : `${receiptHead.name} received`;
  const head = d.heads.find(h => expenseAccount(h.code) === code);
  return head ? `${head.name} expenses` : `Account ${code}`;
}

/** Debit-positive balance of one account. */
export function accountBalance(d: Data, code: string): number {
  let b = 0;
  for (const j of d.journals) for (const l of j.lines) if (l.account === code) b += l.debit - l.credit;
  return b;
}

// ───────── which ledger account a head's money goes to (the golden rules) ─────────
// Income and expenses are nominal accounts. Money held for others is owed to them (a personal account: credit the giver,
// debit the receiver when it is refunded or passed on). An advance is owed by the staff member (debit the receiver,
// credit the giver when it is paid back). So neither is income or expense.

/** Ledger code of the money an account holds for others. */
export const heldOf = (d: Data, fund: Fund): string => { const bank = bankOf(d, fund); return bank ? heldCode(bank) : ''; };
export const isHeldCode = (d: Data, code: string) => d.accounts.some(a => heldCode(a.bank) === code);
/** Money the account holds for others today: deposits and amounts to pass on, less what was refunded or passed on. */
export const heldBalance = (d: Data, fund: Fund) => -accountBalance(d, heldOf(d, fund));
/** What a payment head is, when it is not an expense. */
export const paymentUse = (d: Data, desk: Desk, category?: string): PaymentUse | undefined =>
  category ? (d.paymentHeadUse ?? {})[`${desk}:${category}`] : undefined;
/** Ledger account a college payment is debited to. */
export function billDebit(d: Data, b: Pick<Bill, 'fund' | 'headId' | 'category'>): string {
  const head = d.heads.find(h => h.id === b.headId);
  if (head) return head.advance ? ACC.ADVANCES : expenseAccount(head.code);
  const use = paymentUse(d, 'COLLEGE', b.category);
  return use === 'release' ? heldOf(d, b.fund) : use === 'advance' ? ACC.ADVANCES : ACC.OTHER_PAYMENTS;
}
/** Ledger account a hostel payment is debited to. */
export function expenseDebit(d: Data, e: Pick<HostelExpense, 'fund' | 'category'>): string {
  const use = paymentUse(d, 'HOSTEL', e.category);
  return use === 'release' ? heldOf(d, e.fund) : use === 'advance' ? ACC.ADVANCES : ACC.HOSTEL_EXPENSE;
}
/** Ledger account a receipt is credited to. */
export const receiptCredit = (d: Data, fund: Fund, head: Pick<ReceiptHead, 'account' | 'use'>): string =>
  head.use === 'held' ? heldOf(d, fund) : head.use === 'recovery' ? ACC.ADVANCES : head.account;
/** Held money of an account not yet promised to a refund or pass-on payment in the workflow. */
export function heldLeft(d: Data, fund: Fund, exclude?: { billId?: string; expenseId?: string }): number {
  const code = heldOf(d, fund);
  const bills = d.bills.filter(b => b.fund === fund && b.id !== exclude?.billId && isCommitted(b) && billDebit(d, b) === code);
  const expenses = d.expenses.filter(e => e.fund === fund && e.id !== exclude?.expenseId && isExpenseCommitted(e) && expenseDebit(d, e) === code);
  return heldBalance(d, fund) - sum(bills.map(b => b.amount)) - sum(expenses.map(e => e.amount));
}
const personKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
export interface AdvanceDue { desk: Desk; name: string; paid: number; recovered: number; due: number }
/** Advances paid to each staff member of an office and what they have paid back. A person is matched by name. */
export function advancesDue(d: Data, desk: Desk): AdvanceDue[] {
  const rows = new Map<string, AdvanceDue>();
  const row = (name: string) => {
    const k = personKey(name);
    const r = rows.get(k) ?? { desk, name: name.trim(), paid: 0, recovered: 0, due: 0 };
    rows.set(k, r);
    return r;
  };
  if (desk === 'COLLEGE') d.bills.filter(b => b.status === 'Paid' && billDebit(d, b) === ACC.ADVANCES).forEach(b => { row(b.vendor).paid += b.amount; });
  else d.expenses.filter(e => e.status === 'Paid' && expenseDebit(d, e) === ACC.ADVANCES).forEach(e => { row(e.vendor).paid += e.amount; });
  d.receipts.filter(r => r.status === 'Posted' && deskOf(d, r.fund) === desk && d.receiptHeads.find(h => h.id === r.headId)?.use === 'recovery').forEach(r => { row(r.from).recovered += r.amount; });
  return [...rows.values()].map(r => ({ ...r, due: r.paid - r.recovered })).sort((a, b) => b.due - a.due);
}
/** Advance still owed by one person to an office. */
export const advanceDueFrom = (d: Data, desk: Desk, name: string) => advancesDue(d, desk).find(r => personKey(r.name) === personKey(name))?.due ?? 0;

export interface FundSummary {
  fund: Fund; opening: number;
  /** Money received from outside: receipts only. Money moved in from another account of the college is `transfersIn`. */
  moneyIn: number;
  /** Money paid to someone outside: payments only. Money moved out to another account of the college is `transfersOut`. */
  spent: number;
  /** Money moved between the college's own accounts. Not a receipt or a payment, so kept apart (as Zoho Books does). */
  transfersIn: number; transfersOut: number;
  /** opening + moneyIn − spent + transfersIn − transfersOut. */
  balance: number;
  /** Payments already promised from this account but not yet paid: with the Superintendent or the Principal, or approved. */
  pending: number;
  /** balance − pending: what can still be committed without overspending. */
  available: number;
  spentPct: number;
}
/** Net money moved into (+) or out of (−) the account from the college's other accounts. */
export const netTransfer = (f: { transfersIn: number; transfersOut: number }) => f.transfersIn - f.transfersOut;
/** What the account had to work with this year: opening + receipts + net transfers. Payments are a share of this. */
export const fundsOf = (f: { opening: number; moneyIn: number; transfersIn: number; transfersOut: number }) => f.opening + f.moneyIn + netTransfer(f);
export function fundSummary(d: Data, fund: Fund): FundSummary {
  const bank = bankOf(d, fund);
  let opening = 0, moneyIn = 0, spent = 0, transfersIn = 0, transfersOut = 0;
  for (const j of d.journals) {
    for (const l of j.lines) {
      if (l.account !== bank) continue;
      if (j.kind === 'Opening') opening += l.debit - l.credit;
      else if (j.kind === 'Contra') { transfersIn += l.debit; transfersOut += l.credit; }
      else { moneyIn += l.debit; spent += l.credit; }
    }
  }
  const balance = opening + moneyIn - spent + transfersIn - transfersOut;
  // money already promised from this account: hostel payments with the Principal, and college payments on their way to being paid
  const pending = sum(d.expenses.filter(e => e.fund === fund && isExpenseCommitted(e)).map(e => e.amount))
    + sum(d.bills.filter(b => b.fund === fund && isCommitted(b)).map(b => b.amount));
  const total = opening + moneyIn + transfersIn - transfersOut;
  return { fund, opening, moneyIn, spent, transfersIn, transfersOut, balance, pending, available: balance - pending, spentPct: total > 0 ? (spent / total) * 100 : 0 };
}
export interface AccountRow extends FundSummary { account: Account }
/** Every account of a desk (or of both) with its opening balance, receipts, payments and balance. */
export const accountRows = (d: Data, desk?: Desk): AccountRow[] => d.accounts.filter(a => !desk || a.desk === desk).map(account => ({ account, ...fundSummary(d, account.id) }));

/** A bill that has left the Accountant's desk but is not paid yet reserves budget. */
export const isCommitted = (b: Bill) => b.status === 'Pending Verification' || b.status === 'Pending Principal Approval' || b.status === 'Approved';
/** A hostel payment on its way: with the Warden, with the Principal, or approved and waiting to be paid. Its amount is set aside. */
export const isExpenseCommitted = (e: HostelExpense) => e.status === 'Pending Verification' || e.status === 'Pending Principal Approval' || e.status === 'Approved';

/**
 * One budget head. `allocated` is what approved budgets gave it plus budget moved in by the Principal's note orders,
 * less budget moved out. `reservedOut` is budget in a note waiting for the Principal, which cannot be spent meanwhile.
 * `committed` is payments in the workflow plus `held`: what awarded purchase orders hold on the head until they are paid.
 * `excludePurchaseId` leaves one order's hold out, so a payment against that order is checked once, not twice.
 */
export interface HeadRow { headId: string; code: string; name: string; budgeted: number; movedIn: number; movedOut: number; reservedOut: number; allocated: number; paid: number; committed: number; held: number; available: number; usedPct: number }
export function headRow(d: Data, headId: string, excludeBillId?: string, excludeMoveId?: string, excludePurchaseId?: string): HeadRow {
  const head = d.heads.find(h => h.id === headId)!;
  const budgeted = sum(d.budgets.filter(b => b.status === 'Approved').flatMap(b => b.lines.filter(l => l.headId === headId).map(l => l.amount)));
  const moves = d.reappropriations ?? [];
  const movedIn = sum(moves.filter(m => m.status === 'Approved' && m.toHeadId === headId).map(m => m.amount));
  const movedOut = sum(moves.filter(m => m.status === 'Approved' && m.fromHeadId === headId).map(m => m.amount));
  const reservedOut = sum(moves.filter(m => m.status === 'Submitted' && m.fromHeadId === headId && m.id !== excludeMoveId).map(m => m.amount));
  const allocated = budgeted + movedIn - movedOut;
  const bills = d.bills.filter(b => b.headId === headId && b.id !== excludeBillId);
  const paid = sum(bills.filter(b => b.status === 'Paid').map(b => b.amount));
  const skip = excludePurchaseId ?? d.bills.find(b => b.id === excludeBillId)?.purchaseId;
  const held = sum((d.purchases ?? []).filter(p => p.headId === headId && p.id !== skip).map(p => purchaseHeld(d, p)));
  const committed = sum(bills.filter(isCommitted).map(b => b.amount)) + held;
  return { headId, code: head?.code ?? '', name: head?.name ?? headId, budgeted, movedIn, movedOut, reservedOut, allocated, paid, committed, held, available: allocated - paid - committed - reservedOut, usedPct: allocated > 0 ? ((paid + committed + reservedOut) / allocated) * 100 : 0 };
}
export const headRows = (d: Data): HeadRow[] => d.heads.map(h => headRow(d, h.id));
export const budgetTotal = (b: Budget) => sum(b.lines.map(l => l.amount));
export const approvedBudgetTotal = (d: Data) => sum(d.budgets.filter(b => b.status === 'Approved').map(budgetTotal));
export const sanctionTotal = (d: Data) => sum(d.sanctions.filter(s => s.status === 'Posted').map(s => s.amount));
export const collectionTotal = (d: Data) => sum(d.collections.map(c => c.amount));
/** The requisition's estimate: items at their estimated rates. */
export const purchaseTotal = (p: Purchase) => sum(p.items.map(i => i.qty * i.rate));
/** Technically qualified bids, lowest first. */
export const qualifiedBids = (p: Purchase): Bid[] => [...(p.tender?.bids ?? [])].filter(b => b.qualified).sort((a, b) => a.amount - b.amount);
export const lowestBid = (p: Purchase): Bid | undefined => qualifiedBids(p)[0];
export const recommendedBid = (p: Purchase): Bid | undefined => p.tender?.bids.find(b => b.vendorId === p.tender?.recommendedVendorId);
/** What the purchase is worth where it stands: the awarded amount, else the recommended bid, else the estimate. */
export const purchaseValue = (p: Purchase) => p.award?.amount ?? recommendedBid(p)?.amount ?? purchaseTotal(p);
/** The two places a purchase waits for the Superintendent and the Principal: its need, then its award. */
export const purchaseStage = (p: Purchase): 'need' | 'award' | undefined =>
  p.status === 'Need Verification' || p.status === 'Need Approval' ? 'need' : p.status === 'Award Verification' || p.status === 'Award Approval' ? 'award' : undefined;
export const isOnOrder = (p: Purchase) => p.status === 'Ordered' || p.status === 'Received';
/** Payments raised against the purchase order. */
export const purchaseBills = (d: Data, p: Purchase) => d.bills.filter(b => b.purchaseId === p.id);
export const purchasePaid = (d: Data, p: Purchase) => sum(purchaseBills(d, p).filter(b => b.status === 'Paid').map(b => b.amount));
/** Order value not yet in any payment (a rejected one gives its share back). `excludeBillId` leaves out the payment being edited. */
export const orderLeft = (d: Data, p: Purchase, excludeBillId?: string) =>
  p.award ? p.award.amount - sum(purchaseBills(d, p).filter(b => b.status !== 'Rejected' && b.id !== excludeBillId).map(b => b.amount)) : 0;
/** Budget the order holds on its head: the awarded amount not yet covered by a payment that is submitted, approved or paid. */
export const purchaseHeld = (d: Data, p: Purchase) =>
  p.award && isOnOrder(p) ? Math.max(0, p.award.amount - sum(purchaseBills(d, p).filter(b => isCommitted(b) || b.status === 'Paid').map(b => b.amount))) : 0;
export const vendorName = (d: Data, id?: string) => d.vendors.find(v => v.id === id)?.name ?? '—';
export const headName = (d: Data, id: string) => d.heads.find(h => h.id === id)?.name ?? '—';
export const studentName = (d: Data, id: string) => d.students.find(s => s.id === id)?.name ?? '—';

/** Date an item last changed hands — used for "days waiting". */
export const lastEventAt = (x: { history: { at: string }[] }) => x.history[x.history.length - 1]?.at ?? '';

export type ApprovalKind = 'bills' | 'budgets' | 'reapp' | 'purchases' | 'hostel';
export interface ApprovalItem { kind: ApprovalKind; kindLabel: string; id: string; title: string; sub: string; amount: number; since: string; daysWaiting: number; stage: string }
/** Everything sitting on the Principal's desk, oldest first. */
export function principalQueue(d: Data, today: string): ApprovalItem[] {
  const mk = (kind: ApprovalKind, kindLabel: string, id: string, title: string, sub: string, amount: number, since: string, stage: string): ApprovalItem =>
    ({ kind, kindLabel, id, title, sub, amount, since, daysWaiting: Math.max(0, daysBetween(since, today)), stage });
  const out: ApprovalItem[] = [
    ...d.bills.filter(b => b.status === 'Pending Principal Approval').map(b => mk('bills', 'Payment', b.id, `Payment ${b.billNo.slice(-4)} · ${b.headId ? headName(d, b.headId) : b.category ?? accountLabel(d, b.fund)}`, b.vendor, b.amount, lastEventAt(b), 'Verified')),
    ...d.budgets.filter(b => b.status === 'Submitted').map(b => mk('budgets', 'Budget', b.id, b.title, `${b.lines.length} budget heads`, budgetTotal(b), lastEventAt(b), 'Submitted')),
    ...(d.reappropriations ?? []).filter(m => m.status === 'Submitted').map(m => mk('reapp', 'Re-appropriation', m.id, `${headName(d, m.fromHeadId)} to ${headName(d, m.toHeadId)}`, 'Budget moved between heads', m.amount, lastEventAt(m), 'Submitted')),
    ...d.purchases.filter(p => p.status === 'Need Approval').map(p => mk('purchases', 'Purchase need', p.id, p.title, `${p.reqNo} · estimate before tender`, purchaseTotal(p), lastEventAt(p), 'Verified')),
    ...d.purchases.filter(p => p.status === 'Award Approval').map(p => mk('purchases', 'Tender award', p.id, p.title, `${p.tender?.refNo ?? p.reqNo} · ${p.tender?.bids.length ?? 0} bids`, purchaseValue(p), lastEventAt(p), 'Verified')),
    ...d.expenses.filter(e => e.status === 'Pending Principal Approval').map(e => mk('hostel', 'Hostel', e.id, e.description, `Verified by the Warden · ${e.category}`, e.amount, lastEventAt(e), 'Verified')),
  ];
  return out.sort((a, b) => a.since.localeCompare(b.since));
}
export function principalCounts(d: Data, today: string): Record<ApprovalKind, number> & { total: number } {
  const q = principalQueue(d, today);
  const c = { bills: 0, budgets: 0, reapp: 0, purchases: 0, hostel: 0, total: q.length };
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
/**
 * The books of some offices only: their accounts, the journals posted to them and their bank statement lines.
 * Every journal belongs to one office (money is moved only within an office), so the result still balances.
 */
export function booksOf<T extends Data>(d: T, desks: Desk[]): T {
  if (desks.includes('COLLEGE') && desks.includes('HOSTEL')) return d;
  const keep = new Set(d.accounts.filter(a => desks.includes(a.desk)).map(a => a.id));
  return { ...d, accounts: d.accounts.filter(a => keep.has(a.id)), journals: d.journals.filter(j => keep.has(j.fund)), bankLines: d.bankLines.filter(l => keep.has(l.fund)) };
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

/** Cumulative money received and spent on a fund's bank account, month by month up to `today`. Transfers between the college's own accounts are kept apart in `moved` (net, cumulative). */
export function monthlyFlow(d: Data, fund: Fund, today: string): { month: string; received: number; spent: number; moved: number; inMonth: number; outMonth: number }[] {
  const bank = bankOf(d, fund);
  const inn = Array(12).fill(0), out = Array(12).fill(0), mv = Array(12).fill(0);
  for (const j of d.journals) {
    if (j.kind === 'Opening') continue;
    for (const l of j.lines) if (l.account === bank) {
      const m = fyMonthIndex(j.date);
      if (j.kind === 'Contra') mv[m] += l.debit - l.credit;
      else { inn[m] += l.debit; out[m] += l.credit; }
    }
  }
  const last = fyMonthIndex(today);
  let r = 0, s = 0, t = 0;
return MONTHS.slice(0, last + 1).map((month, i) => { r += inn[i]; s += out[i]; t += mv[i]; return { month, received: r, spent: s, moved: t, inMonth: inn[i], outMonth: out[i] }; });
}

export function hostelByCategory(d: Data): { category: string; amount: number }[] {
  const m = new Map<string, number>();
  d.expenses.filter(e => e.status === 'Paid').forEach(e => m.set(e.category, (m.get(e.category) ?? 0) + e.amount));
  return [...m.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}
// ───────── receipts ─────────
/** One line of the Receipts page, whatever it is kept as underneath (sanction, student collection or other receipt). */
export interface ReceiptRow {
  key: string; source: 'sanction' | 'collection' | 'receipt' | 'transfer'; id: string; fund: Fund; receiptNo: string; date: string;
  headId: string; headName: string; from: string; amount: number; mode: string; refNo: string; description: string;
  document?: string; status: 'Draft' | 'Posted';
}
/** Pseudo receipt head for money moved in from another account. */
export const TRANSFER_HEAD = 'TRANSFER';
export const receiptHeadName = (d: Data, id: string) => (id === TRANSFER_HEAD ? 'Transfer from another account' : d.receiptHeads.find(h => h.id === id)?.name ?? '—');
/** Everything received into one account: Block Grant instalments, student receipts, other receipts and transfers in. */
export function receiptRows(d: Data, fund: Fund): ReceiptRow[] {
  const voucher = (refType: string, refId: string) => d.journals.find(j => j.refType === refType && j.refId === refId)?.voucherNo ?? '';
  const rows: ReceiptRow[] = [];
  if (fund === BLOCK_GRANT) {
    for (const x of d.sanctions) rows.push({
      key: 'S' + x.id, source: 'sanction', id: x.id, fund, receiptNo: voucher('Sanction', x.id) || 'Not posted yet', date: x.date, headId: GRANT_HEAD, headName: receiptHeadName(d, GRANT_HEAD),
      from: x.department, amount: x.amount, mode: 'Treasury transfer', refNo: x.refNo, description: x.remarks || `Instalment ${x.quarter} of the Block Grant`, document: x.document, status: x.status,
    });
  }
  for (const c of d.collections) if ((c.fund ?? MAIN_HOSTEL) === fund) rows.push({
    key: 'C' + c.id, source: 'collection', id: c.id, fund, receiptNo: c.receiptNo, date: c.date, headId: c.headId ?? HOSTEL_FEES_HEAD, headName: receiptHeadName(d, c.headId ?? HOSTEL_FEES_HEAD),
    from: d.students.find(s => s.id === c.studentId)?.name ?? 'Student', amount: c.amount, mode: c.mode, refNo: '', description: c.description, document: c.document, status: 'Posted',
  });
  for (const r of d.receipts) if (r.fund === fund) rows.push({
    key: 'R' + r.id, source: 'receipt', id: r.id, fund, receiptNo: r.receiptNo, date: r.date, headId: r.headId, headName: receiptHeadName(d, r.headId),
    from: r.from, amount: r.amount, mode: r.mode, refNo: r.refNo, description: r.description, document: r.document, status: r.status,
  });
  for (const x of d.transfers) if (x.to === fund) rows.push({
    key: 'T' + x.id, source: 'transfer', id: x.id, fund, receiptNo: x.transferNo, date: x.date, headId: TRANSFER_HEAD, headName: receiptHeadName(d, TRANSFER_HEAD),
    from: accountLabel(d, x.from), amount: x.amount, mode: 'Account transfer', refNo: x.refNo, description: x.description, document: x.document, status: 'Posted',
  });
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.receiptNo.localeCompare(a.receiptNo));
}
/** Receipt heads that can be used on an account: the heads of its desk; the government grant only on the Block Grant account. */
export const receiptHeadsFor = (d: Data, fund: Fund) => d.receiptHeads.filter(h => h.desk === deskOf(d, fund) && (h.kind !== 'grant' || fund === BLOCK_GRANT));
/**
 * The heads the receipt form offers for an account: the heads of its office that fit the account's group
 * (see RECEIPT_HEAD_GROUPS). Reports still use receiptHeadsFor, so a receipt already under any head is never left out.
 */
export function receiptHeadsToRecord(d: Data, fund: Fund) {
  const group = accountOf(d, fund)?.group ?? '';
  const known = Object.values(RECEIPT_HEAD_GROUPS).some(gs => gs.includes(group));
  return receiptHeadsFor(d, fund).filter(h => !known || !RECEIPT_HEAD_GROUPS[h.id] || RECEIPT_HEAD_GROUPS[h.id].includes(group))
    // the Block Grant account receives the grant and its bank interest; a fee, deposit or scheme head does not belong there
    .filter(h => fund !== BLOCK_GRANT || !RECEIPT_HEAD_GROUPS[h.id])
    // the head made for this kind of account first: the grant, then the account's own heads, then the general ones
    .map((h, i) => ({ h, i, rank: h.kind === 'grant' ? 0 : RECEIPT_HEAD_GROUPS[h.id] ? 1 : 2 }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i).map(x => x.h);
}
/** Posted receipts of one account, totalled by receipt head (heads with nothing received are included, at zero). Transfers in are a line of their own when there are any. */
export function receiptsByHead(d: Data, fund: Fund): { headId: string; name: string; kind: string; amount: number; count: number }[] {
  const rows = receiptRows(d, fund).filter(r => r.status === 'Posted');
  const out = receiptHeadsFor(d, fund).map(h => {
    const mine = rows.filter(r => r.headId === h.id);
    return { headId: h.id, name: h.name, kind: h.kind as string, amount: sum(mine.map(r => r.amount)), count: mine.length };
  });
  const moved = rows.filter(r => r.source === 'transfer');
  if (moved.length) out.push({ headId: TRANSFER_HEAD, name: 'Transfers from other accounts', kind: 'transfer', amount: sum(moved.map(r => r.amount)), count: moved.length });
  return out;
}

/**
 * The Receipts and Payments account of one fund for the year so far, straight from the ledger:
 * opening balance + everything received (by head) − everything paid (by head) = closing balance.
 */
export interface RpLine { account: string; label: string; amount: number; count: number }
export function receiptsPaymentsAccount(d: Data, fund: Fund, upTo?: string): { opening: number; receipts: RpLine[]; totalReceipts: number; payments: RpLine[]; totalPayments: number; closing: number } {
  const bank = bankOf(d, fund);
  let opening = 0;
  const rec = new Map<string, RpLine>(), pay = new Map<string, RpLine>();
  const add = (m: Map<string, RpLine>, account: string, amount: number, label?: string) => {
    const line = m.get(account) ?? { account, label: label ?? accountName(d, account).replace(/ received$| expenses$/, ''), amount: 0, count: 0 };
    line.amount += amount; line.count += 1; m.set(account, line);
  };
  // Ledger accounts shared by several heads (held for others, advances, hostel payments, payments from the other
  // college accounts) are split into one line per head, named after the head.
  const shared = (code: string) => code === ACC.ADVANCES || isHeldCode(d, code);
  const receiptHeadOf = (j: Journal) => j.refType === 'Receipt' ? d.receipts.find(r => r.id === j.refId)?.headId
    : j.refType === 'Collection' ? (d.collections.find(c => c.id === j.refId)?.headId ?? HOSTEL_FEES_HEAD) : undefined;
  const paymentHeadOf = (j: Journal): string | undefined => {
    if (j.refType === 'Expense') return d.expenses.find(e => e.id === j.refId)?.category;
    if (j.refType !== 'Payment') return undefined;
    const b = d.bills.find(x => x.id === j.refId);
    const head = d.heads.find(h => h.id === b?.headId);
    return head ? (head.advance ? head.name : undefined) : b?.category;
  };
  for (const j of d.journals) {
    if (upTo && j.date > upTo) continue;
    if (!j.lines.some(l => l.account === bank)) continue;
    if (j.kind === 'Opening') { opening += sum(j.lines.filter(l => l.account === bank).map(l => l.debit - l.credit)); continue; }
    for (const l of j.lines) {
      if (l.account === bank) continue;
      // money moved between two accounts: the other side is another bank account
      const other = d.accounts.find(a => a.bank === l.account);
      if (l.credit > 0) {
        const head = shared(l.account) ? receiptHeadOf(j) : undefined;
        const label = head ? receiptHeadName(d, head) : undefined;
        add(rec, label ? `${l.account}:${label}` : l.account, l.credit, label ?? (other ? `Transfer from ${other.name}` : undefined));
      }
      const category = paymentHeadOf(j);
      if (l.debit > 0) add(pay, category ? `${l.account}:${category}` : l.account, l.debit, category ?? (other ? `Transfer to ${other.name}` : undefined));
    }
  }
  const receipts = [...rec.values()].sort((a, b) => a.account.localeCompare(b.account));
  const payments = [...pay.values()].sort((a, b) => b.amount - a.amount);
  const totalReceipts = sum(receipts.map(r => r.amount)), totalPayments = sum(payments.map(p => p.amount));
  return { opening, receipts, totalReceipts, payments, totalPayments, closing: opening + totalReceipts - totalPayments };
}

export const studentPaid = (d: Data, studentId: string) => sum(d.collections.filter(c => c.studentId === studentId).map(c => c.amount));
/** A hostel payment with the Principal. */
export const isPendingExpense = (e: HostelExpense) => e.status === 'Pending Principal Approval';

export interface ReconSummary { bankBalance: number; bookBalance: number; matched: number; unmatchedBank: number; unmatchedBook: number; difference: number }
/** Statement balance = opening + every statement line. Book balance comes from the ledger. */
export function reconciliation(d: Data, fund: Fund): ReconSummary & { unmatchedBookJournals: Journal[] } {
  const bank = bankOf(d, fund);
  const lines = d.bankLines.filter(l => l.fund === fund);
  const opening = sum(d.journals.filter(j => j.kind === 'Opening').flatMap(j => j.lines.filter(l => l.account === bank).map(l => l.debit - l.credit)));
  const matchedIds = new Set(lines.map(l => l.matchedJournalId).filter(Boolean));
  const unmatchedBookJournals = d.journals.filter(j => j.kind !== 'Opening' && j.lines.some(l => l.account === bank) && !matchedIds.has(j.id));
  const bankBalance = opening + sum(lines.map(l => l.amount));
  const bookBalance = accountBalance(d, bank);
  return { bankBalance, bookBalance, matched: lines.filter(l => l.matchedJournalId).length, unmatchedBank: lines.filter(l => !l.matchedJournalId).length, unmatchedBook: unmatchedBookJournals.length, difference: bankBalance - bookBalance, unmatchedBookJournals };
}
/** Amount a journal moved on one account's bank balance (positive = money in). Without `fund` it is the journal's own account. */
export const bankAmount = (d: Data, j: Journal, fund: Fund = j.fund) => sum(j.lines.filter(l => l.account === bankOf(d, fund)).map(l => l.debit - l.credit));

export interface Check { label: string; ok: boolean; detail: string }
/** The books are checked after every change. A failed check is a bug, not a warning. */
export function checks(d: Data): Check[] {
  const c: Check[] = [];
  const add = (label: string, ok: boolean, detail = '') => c.push({ label, ok, detail });
  add('Every journal entry balances', d.journals.every(j => sum(j.lines.map(l => l.debit)) === sum(j.lines.map(l => l.credit))));
  const tb = trialBalance(d).totals;
  add('Trial balance: total debits equal total credits', tb.closingDebit === tb.closingCredit && tb.periodDebit === tb.periodCredit, `${tb.closingDebit} / ${tb.closingCredit}`);
  const all = accountRows(d);
  const bad = (xs: AccountRow[]) => xs.map(x => x.account.name).join(', ');
  add('Every account: opening + receipts − payments ± transfers = bank book balance', all.every(x => x.balance === accountBalance(d, x.account.bank)), bad(all.filter(x => x.balance !== accountBalance(d, x.account.bank))));
  add('Each account has its own ledger code', new Set(d.accounts.flatMap(a => [a.bank, a.openingCode])).size === d.accounts.length * 2);
  add('No bank account is overdrawn', all.every(x => x.balance >= 0), bad(all.filter(x => x.balance < 0)));
  add('Block Grant ledger equals posted instalments', -accountBalance(d, ACC.SANCTION) === sanctionTotal(d));
  const feeHeads = d.receiptHeads.filter(h => h.kind === 'fees' && !h.use);
  add('Hostel fee ledger equals receipts issued', -sum(feeHeads.map(h => accountBalance(d, h.account))) === sum(d.collections.filter(c => feeHeads.some(h => h.id === (c.headId ?? HOSTEL_FEES_HEAD))).map(c => c.amount)));
  const rows = headRows(d);
  add('Budget moved between heads leaves the Block Grant budget total unchanged', sum(rows.map(r => r.movedIn)) === sum(rows.map(r => r.movedOut)));
  add('No budget head is overspent (paid + committed ≤ approved)', rows.every(r => r.paid + r.committed <= r.allocated), rows.filter(r => r.paid + r.committed > r.allocated).map(r => r.name).join(', '));
  add('Payments against each purchase order add up to no more than the order, and go to the awarded vendor', d.purchases.every(p => orderLeft(d, p) >= 0 && purchaseBills(d, p).every(b => !!p.award && b.headId === p.headId && b.vendor === vendorName(d, p.award.vendorId))), d.purchases.filter(p => orderLeft(d, p) < 0).map(p => p.reqNo).join(', '));
  add('Every Block Grant payment in the workflow sits on an approved budget head', d.bills.filter(b => b.fund === BLOCK_GRANT && b.status !== 'Draft' && b.status !== 'Rejected' && b.status !== 'Returned').every(b => headRow(d, b.headId).allocated > 0));
  const posted = (refType: string, id: string) => d.journals.filter(j => j.refType === refType && j.refId === id).length;
  add('Paid payments are posted exactly once; unpaid payments are not posted', d.bills.every(b => posted('Payment', b.id) === (b.status === 'Paid' ? 1 : 0)));
  // an advance head is not an expense: what it paid sits in Advances to staff, next to advances from the other accounts
  const headPosted = (headId: string) => sum(d.journals.filter(j => j.refType === 'Payment' && d.bills.find(b => b.id === j.refId)?.headId === headId).flatMap(j => j.lines.map(l => l.debit)));
  add('Head expenditure in the ledger equals paid payments', d.heads.every(h => (h.advance ? headPosted(h.id) : accountBalance(d, expenseAccount(h.code))) === headRow(d, h.id).paid));
  const debitOf = (j: Journal | undefined, bank: string) => j?.lines.find(l => l.debit > 0 && l.account !== bank)?.account;
  const creditOf = (j: Journal | undefined, bank: string) => j?.lines.find(l => l.credit > 0 && l.account !== bank)?.account;
  const entry = (refType: string, id: string) => d.journals.find(j => j.refType === refType && j.refId === id);
  add('Every receipt and payment is posted to the ledger its head points to: income, expense, held for others or advances',
    d.bills.filter(b => b.status === 'Paid').every(b => debitOf(entry('Payment', b.id), bankOf(d, b.fund)) === billDebit(d, b))
    && d.expenses.filter(e => e.status === 'Paid').every(e => debitOf(entry('Expense', e.id), bankOf(d, e.fund)) === expenseDebit(d, e))
    && d.receipts.filter(r => r.status === 'Posted' && !r.bankLineId).every(r => { const h = d.receiptHeads.find(x => x.id === r.headId); return !!h && creditOf(entry('Receipt', r.id), bankOf(d, r.fund)) === receiptCredit(d, r.fund, h); })
    && d.collections.every(c => { const h = d.receiptHeads.find(x => x.id === (c.headId ?? HOSTEL_FEES_HEAD)); const f = c.fund ?? MAIN_HOSTEL; return !!h && creditOf(entry('Collection', c.id), bankOf(d, f)) === receiptCredit(d, f, h); }));
  add('No account refunds or passes on more than it holds for others', all.every(x => heldBalance(d, x.account.id) >= 0 && heldLeft(d, x.account.id) >= 0), bad(all.filter(x => heldBalance(d, x.account.id) < 0 || heldLeft(d, x.account.id) < 0)));
  const dues = [...advancesDue(d, 'COLLEGE'), ...advancesDue(d, 'HOSTEL')];
  add('Nobody pays back more advance than they were paid, and Advances to staff equals what is still due', dues.every(r => r.due >= 0) && accountBalance(d, ACC.ADVANCES) === sum(dues.map(r => r.due)), dues.filter(r => r.due < 0).map(r => r.name).join(', '));
  add('Posted instalments are in the ledger exactly once; drafts are not', d.sanctions.every(s => posted('Sanction', s.id) === (s.status === 'Posted' ? 1 : 0)));
  add('Paid hostel payments are posted exactly once; unpaid hostel payments are not posted', d.expenses.every(e => posted('Expense', e.id) === (e.status === 'Paid' ? 1 : 0)));
  add('Payments waiting to be paid do not exceed the balance of their account', all.every(x => x.pending <= x.balance), bad(all.filter(x => x.pending > x.balance)));
  add('Every transfer is in the ledger exactly once, between two different accounts', d.transfers.every(x => posted('Transfer', x.id) === 1 && x.from !== x.to));
  add('Transfers between accounts add up to zero in each office, so they are never counted as receipts or payments', (['COLLEGE', 'HOSTEL'] as const).every(k => { const xs = all.filter(x => x.account.desk === k); return sum(xs.map(x => x.transfersIn)) === sum(xs.map(x => x.transfersOut)); }));
  add('Every hostel receipt is in the ledger exactly once', d.collections.every(x => posted('Collection', x.id) === 1) && d.receipts.every(x => posted('Receipt', x.id) + (x.bankLineId ? posted('BankLine', x.bankLineId) : 0) === (x.status === 'Posted' ? 1 : 0)));
  const uniq = (xs: string[]) => new Set(xs).size === xs.length;
  add('Payment, receipt and voucher numbers are unique', uniq(d.bills.map(b => b.billNo)) && uniq([...d.collections.map(x => x.receiptNo), ...d.receipts.map(x => x.receiptNo)]) && uniq(d.journals.map(j => j.voucherNo)));
  add('Only approved budgets count towards allocations', d.budgets.filter(b => b.status !== 'Approved').every(b => b.history.every(h => h.action !== 'Approved') || b.status === 'Approved'));
  add('A bank statement line is matched to at most one book entry', uniq(d.bankLines.filter(l => l.matchedJournalId).map(l => `${l.fund}:${l.matchedJournalId}`)));
  return c;
}
