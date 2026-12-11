// The single source of truth. Every action checks who is acting, validates, then changes data,
// writes history + audit trail, posts to the ledger where money moves, and notifies the next desk.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import type {
  Bid, BudgetLine, Data, Desk, Fund, HeadGroup, HistoryEvent, JournalKind, JournalLine, PaymentUse, PurchaseItem, ReceiptUse, Res, Role, ScenarioId,
} from './types';
import { ROLE_LABEL, isHostelRole } from './types';
import { ACC, BLOCK_GRANT, HOSTEL_FEES_HEAD, MAIN_HOSTEL, SCENARIOS, buildScenario, heldCode } from './seed';
import {
  accountBalance, accountLabel, accountOf, advanceDueFrom, bankOf, billDebit, budgetTotal, deskOf, expenseDebit, fundSummary, headRow, heldLeft, heldOf,
  orderLeft, purchaseTotal, receiptCredit, recommendedBid, vendorName,
} from './selectors';
import { addDays, fmtDate, inr, nextQuarterStart, quarterOf } from './format';

export type Decision = 'approve' | 'return' | 'reject';

/**
 * Double entry. Every receipt and payment has two sides. `amount` is the head side, as the desk entered it (the
 * credit of a receipt, the debit of a payment) and `contra` is the bank side that the form enters to match it (the
 * debit of a receipt, the credit of a payment). Nothing is saved unless both sides are there and agree.
 */
export interface SanctionInput { quarter: 1 | 2 | 3 | 4; refNo: string; date: string; department: string; amount: number; contra: number; document?: string; remarks: string }
export interface BudgetInput { title: string; quarter: 1 | 2 | 3 | 4; kind: 'Original' | 'Revised'; sanctionRef: string; lines: BudgetLine[]; remarks: string }
/** `fund` is the account paid from (the Block Grant account when left out). A Block Grant payment needs a budget head; a payment from any other account needs a payment head in `category`. */
export interface BillInput { fund?: Fund; category?: string; /** The purchase order the payment is made against, if any. */ purchaseId?: string; date: string; headId: string; subhead: string; vendor: string; invoiceNo: string; description: string; amount: number; contra: number; tax: number; document?: string; remarks: string }
export interface PurchaseInput { headId: string; title: string; justification: string; items: PurchaseItem[] }
export interface VendorInput { name: string; category: string; gstin: string; phone: string; city: string }
/** What the Assistant adds when publishing the tender for an approved need: the scope, who may bid, and the last date for bids. */
export interface TenderInput { scope: string; deadline: string; eligibility: string }
export interface StudentInput { roll: string; name: string; dept: string; year: 1 | 2 | 3 | 4; hostel: string; room: string; phone: string; joined: string; active: boolean }
export interface CollectionInput { fund?: Fund; studentId: string; amount: number; contra: number; mode: string; description: string; headId?: string; document?: string }
export interface ReceiptInput { fund: Fund; headId: string; date: string; from: string; amount: number; contra: number; mode: string; refNo: string; description: string; document?: string }
export interface ExpenseInput { fund?: Fund; category: string; description: string; amount: number; contra: number; vendor: string; document?: string; remarks: string }
export interface ReappropriationInput { fromHeadId: string; toHeadId: string; amount: number; reason: string; document?: string }
/** `holds`: the account keeps money that belongs to others (deposits, amounts to pass on), so its opening balance is owed to them. */
export interface AccountInput { desk: Desk; name: string; group: string; note: string; opening: number; holds?: boolean }
export interface TransferInput { from: Fund; to: Fund; amount: number; date: string; refNo: string; description: string; document?: string }

interface Session { role: Role | null; today: string; scenario: ScenarioId }
export interface Actions {
  // session and demo controls
  login(role: Role): void;
  logout(): void;
  switchRole(role: Role): void;
  advanceDays(n: number): void;
  nextQuarter(): void;
  loadScenario(id: ScenarioId): void;
  markRead(id: string): void;
  markAllRead(): void;
  uploadDocument(name: string, category: string, linkedTo: string): Res;
  // Accounts: the Assistant for the college accounts, the Hostel accountant for the hostel accounts
  /** Opens a new bank account in the books, with its opening balance. */
  addAccount(input: AccountInput): Res;
  /** Renames an account or changes the line saying what it is for. */
  updateAccount(id: Fund, name: string, note: string): Res;
  /** Moves money from one account to another account of the same office. Posted at once. */
  recordTransfer(input: TransferInput): Res;
  // Receipts: the Assistant for the college accounts, the Hostel accountant for the hostel accounts
  /**
   * Adds a receipt head. `fromStudents` (hostel only) means each receipt under it is collected from a student.
   * `use`: income when left out; 'held' for money received for others; 'recovery' for an advance paid back.
   */
  addReceiptHead(desk: Desk, name: string, fromStudents?: boolean, use?: ReceiptUse): Res;
  saveReceipt(input: ReceiptInput, id?: string): Res;
  postReceipt(id: string): Res;
  // Accountant
  saveSanction(input: SanctionInput, id?: string): Res;
  postSanction(id: string): Res;
  saveBill(input: BillInput, id?: string): Res;
  submitBill(id: string): Res;
  payBill(id: string, payment: { mode: string; ref: string }): Res;
  // Purchases: one record from the need to the payment, always through an open tender
  savePurchase(input: PurchaseInput, id?: string): Res;
  saveVendor(input: VendorInput): Res;
  /** Sends the requisition (the need) to the Superintendent. */
  submitPurchase(id: string): Res;
  /** Publishes the tender for a purchase whose need the Principal approved. */
  publishTender(id: string, input: TenderInput): Res;
  addBid(id: string, bid: Bid): Res;
  /** Sends the comparative statement with the recommended bidder to the Superintendent. */
  sendTenderForReview(id: string, recommendedVendorId: string): Res;
  receiveGoods(id: string): Res;
  importBankLines(fund: Fund, lines: { date: string; description: string; amount: number }[]): Res;
  matchBankLine(lineId: string, journalId: string): Res;
  unmatchBankLine(lineId: string): Res;
  /** Books a bank-only line (interest or charges) into the ledger and matches it. */
  postBankLine(lineId: string): Res;
  // Superintendent
  addHead(name: string, subheads?: string[], group?: HeadGroup): Res;
  updateHead(id: string, name: string, subheads: string[]): Res;
  saveBudget(input: BudgetInput, id?: string): Res;
  submitBudget(id: string): Res;
  /** Puts up a note to move budget from one head to another. It takes effect when the Principal orders it. */
  saveReappropriation(input: ReappropriationInput, id?: string): Res;
  verifyBill(id: string, decision: Decision, remarks: string): Res;
  /** Verifies a purchase at either stage: its need, or its award. */
  verifyPurchase(id: string, decision: Decision, remarks: string): Res;
  // Principal
  decideBudget(id: string, decision: Decision, remarks: string): Res;
  /** The Principal's note order on a re-appropriation: approve moves the budget at once. */
  decideReappropriation(id: string, decision: Decision, remarks: string): Res;
  decideBill(id: string, decision: Decision, remarks: string): Res;
  /** Approves a purchase need (the tender may be published) or its award (the order is issued and its amount held). */
  decidePurchase(id: string, decision: Decision, remarks: string): Res;
  decideExpense(id: string, decision: Decision, remarks: string): Res;
  // Warden: the student register, and verifying hostel payments (the hostel's Superintendent)
  saveStudent(input: StudentInput, id?: string): Res;
  verifyExpense(id: string, decision: Decision, remarks: string): Res;
  // Hostel accountant: receipts from students, hostel payments, and paying them once approved
  recordCollection(input: CollectionInput): Res;
  /** Sends a hostel payment (new, or a returned one corrected) to the Warden for verification. */
  submitExpense(input: ExpenseInput, id?: string): Res;
  payExpense(id: string, payment: { mode: string; ref: string }): Res;
  /**
   * Adds a payment head: for the hostel accounts (Hostel accountant) or for the college accounts other than the Block Grant (Assistant).
   * `use`: an expense when left out; 'release' to refund or pass on money held for others; 'advance' to lend to staff.
   */
  addPaymentHead(name: string, desk?: Desk, use?: PaymentUse): Res;
}
export type State = Data & Session & Actions;

const ok = (id?: string): Res => ({ ok: true, id });
const fail = (error: string): Res => ({ ok: false, error });
const DEFAULT: ScenarioId = 'fresh';

function nextNo(prefix: string, used: string[], width = 4) {
  let max = 0;
  for (const u of used) if (u.startsWith(prefix)) { const n = parseInt(u.slice(prefix.length), 10); if (n > max) max = n; }
  return prefix + String(max + 1).padStart(width, '0');
}

/** Payment numbers run TPG/P/26-27/0001, 0002, … */
const PAYMENT_PREFIX = 'TPG/P/26-27/';
/** The number the next payment saved will get, so the form can show it before saving. */
export const nextPaymentNo = (d: Data) => nextNo(PAYMENT_PREFIX, d.bills.map(b => b.billNo));

export const useStore = create<State>()(persist(immer((set) => {
  /** Runs `fn` on a draft. `role` is the only role allowed to act; null means any signed-in role. */
  const act = (role: Role | null, fn: (s: State) => Res): Res => {
    let res: Res = ok();
    set(s => {
      const st = s as State;
      if (!st.role) { res = fail('Sign in first.'); return; }
      if (role && st.role !== role) { res = fail(`Only the ${ROLE_LABEL[role]} can do this.`); return; }
      res = fn(st);
    });
    return res;
  };
  const uid = (s: State, p: string) => `${p}-${++s.seq}`;
  const ev = (s: State, entity: string, entityId: string, list: HistoryEvent[], action: string, remarks?: string) => {
    list.push({ at: s.today, by: s.role!, action, remarks: remarks || undefined });
    s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action, entity, entityId, detail: remarks ?? '' });
  };
  const notify = (s: State, to: Role, title: string, body: string, link: string) => {
    s.notifications.push({ id: uid(s, 'N'), at: s.today, to, title, body, link, read: false });
  };
  const post = (s: State, kind: JournalKind, fund: Fund, narration: string, refType: string, refId: string, lines: JournalLine[]) => {
    const hostel = deskOf(s, fund) === 'HOSTEL';
    const prefix = kind === 'Opening' ? 'OB-' : kind === 'Contra' ? 'CV-' : kind === 'Receipt' ? (hostel ? 'HR-' : 'RV-') : kind === 'Payment' ? (hostel ? 'HPV-' : 'PV-') : 'JV-';
    const j = { id: uid(s, 'J'), voucherNo: nextNo(prefix, s.journals.map(x => x.voucherNo)), date: s.today, narration, kind, fund, refType, refId, lines };
    s.journals.push(j);
    return j;
  };
  /** The desk that keeps an office's accounts. */
  const keeper = (desk: Desk): Role => (desk === 'COLLEGE' ? 'ACCOUNTANT' : 'HOSTEL_ACCOUNTANT');
  /** Only the desk that keeps an account works on its bank statement. */
  const notKeeper = (s: State, fund: Fund): string | null => (s.role === keeper(deskOf(s, fund)) ? null : `Only the ${ROLE_LABEL[keeper(deskOf(s, fund))]} can do this.`);
  const office = (desk: Desk) => (desk === 'COLLEGE' ? 'college' : 'hostel');
  /** Trimmed, non-empty, unique subheads; or an error sentence. */
  const cleanSubheads = (list?: string[]): string[] | string => {
    const out: string[] = [];
    for (const raw of list ?? []) {
      const v = raw.trim();
      if (!v) continue;
      if (out.some(x => x.toLowerCase() === v.toLowerCase())) return `"${v}" is listed twice under subheads.`;
      out.push(v);
    }
    return out;
  };
  /** Double entry: refuses an entry whose other side is missing or does not agree with the bank side. */
  const twoSides = (what: 'receipt' | 'payment', amount: number, contra: number): string | null => {
    const other = what === 'receipt' ? 'debit' : 'credit';
    if (!(contra > 0)) return `The ${other} side is missing. A ${what} is entered on both sides.`;
    const debit = what === 'receipt' ? contra : amount, credit = what === 'receipt' ? amount : contra;
    if (contra !== amount) return `The two sides do not agree: debit ${inr(debit)}, credit ${inr(credit)}. Both sides must be equal.`;
    return null;
  };
  /** The stored record keeps one amount; the second side has done its job once the entry is accepted. */
  const oneAmount = <T extends { contra: number }>(input: T): Omit<T, 'contra'> => { const { contra: _c, ...rest } = input; return rest; };
  const needRemarks = (decision: Decision, remarks: string) => decision !== 'approve' && !remarks.trim() ? 'Add remarks so the other desk knows what to correct.' : null;
  /** A refund or pass-on payment cannot pay out more than the account holds for others. */
  const overHeld = (s: State, fund: Fund, debit: string, amount: number, exclude: { billId?: string; expenseId?: string }): string | null => {
    if (debit !== heldOf(s, fund)) return null;
    const left = heldLeft(s, fund, exclude);
    if (amount <= left) return null;
    return left > 0
      ? `Only ${inr(left)} is held for others in ${accountLabel(s, fund)}. This payment is for ${inr(amount)}.`
      : `${accountLabel(s, fund)} holds no money for others, so nothing can be refunded or passed on from it under this head.`;
  };
  /** An advance paid back cannot be more than the person still owes. */
  const overRecovered = (s: State, desk: Desk, from: string, amount: number): string | null => {
    const due = advanceDueFrom(s, desk, from);
    if (amount <= due) return null;
    return due > 0 ? `${from.trim()} owes only ${inr(due)} in advances. This receipt is for ${inr(amount)}.` : `No advance is due from ${from.trim()}. Enter the name exactly as it was on the advance payment.`;
  };

  return {
    ...buildScenario(DEFAULT),
    role: null,
    today: SCENARIOS.find(x => x.id === DEFAULT)!.today,
    scenario: DEFAULT,

    // ───────── session and demo controls ─────────
    login: role => set(s => { s.role = role; }),
    logout: () => set(s => { s.role = null; }),
    switchRole: role => set(s => { s.role = role; }),
    advanceDays: n => set(s => { s.today = addDays(s.today, n); }),
    nextQuarter: () => set(s => { s.today = nextQuarterStart(s.today); }),
    loadScenario: id => set(s => {
      Object.assign(s, buildScenario(id));
      s.scenario = id;
      s.today = SCENARIOS.find(x => x.id === id)!.today;
    }),
    markRead: id => set(s => { const n = s.notifications.find(x => x.id === id); if (n) n.read = true; }),
    markAllRead: () => set(s => { s.notifications.forEach(n => { if (n.to === s.role) n.read = true; }); }),
    uploadDocument: (name, category, linkedTo) => act(null, s => {
      if (!name.trim()) return fail('Choose a file first.');
      const everyone: Role[] = ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL'];
      const id = uid(s, 'D');
      s.documents.push({ id, name: name.trim(), category, fy: s.fy, date: s.today, linkedTo, uploadedBy: s.role!, roles: isHostelRole(s.role) ? ['HOSTEL_ACCOUNTANT', 'WARDEN', 'PRINCIPAL'] : everyone });
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Document uploaded', entity: 'Document', entityId: id, detail: name.trim() });
      return ok(id);
    }),

    // ───────── Bank accounts and transfers between them ─────────
    addAccount: input => act(keeper(input.desk), s => {
      const name = input.name.trim();
      if (!name) return fail('Enter a name for the account.');
      if (s.accounts.some(a => a.name.toLowerCase() === name.toLowerCase())) return fail(`"${name}" is already an account.`);
      if (!(input.opening >= 0) || !Number.isFinite(input.opening)) return fail('The opening balance cannot be negative.');
      const used = s.accounts.map(a => +a.bank);
      const bank = String(Math.max(1199, ...used) + 1);
      const id = uid(s, input.desk === 'COLLEGE' ? 'A' : 'H');
      s.accounts.push({ id, desk: input.desk, name, group: input.group.trim() || (input.desk === 'COLLEGE' ? 'Office' : 'Hostel'), bank, openingCode: '3' + bank.slice(1), note: input.note.trim(), ...(input.holds ? { holds: true } : {}) });
      if (input.opening > 0) {
        // money that belongs to others is owed to them, so it is brought forward as held for others, not as the college's own
        post(s, 'Opening', id, `${name}: balance when the account was added`, 'Opening', id, [{ account: bank, debit: input.opening, credit: 0 }, { account: input.holds ? heldCode(bank) : '3' + bank.slice(1), debit: 0, credit: input.opening }]);
      }
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Account added', entity: 'Account', entityId: id, detail: `${name} · opening ${inr(input.opening)}` });
      notify(s, 'PRINCIPAL', 'New account added', `${name} was added to the ${office(input.desk)} accounts with an opening balance of ${inr(input.opening)}.`, '/principal/accounts');
      return ok(id);
    }),
    updateAccount: (id, name, note) => act(null, s => {
      const a = accountOf(s, id);
      if (!a) return fail('Account not found.');
      if (s.role !== keeper(a.desk)) return fail(`Only the ${ROLE_LABEL[keeper(a.desk)]} can do this.`);
      const n = name.trim();
      if (!n) return fail('Enter a name for the account.');
      if (s.accounts.some(x => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) return fail(`"${n}" is already an account.`);
      const was = a.name;
      a.name = n;
      a.note = note.trim();
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Account updated', entity: 'Account', entityId: id, detail: was === n ? n : `${was} renamed to ${n}` });
      return ok(id);
    }),
    recordTransfer: input => act(null, s => {
      const from = accountOf(s, input.from), to = accountOf(s, input.to);
      if (!from) return fail('Choose the account the money is moved from.');
      if (!to) return fail('Choose the account the money is moved to.');
      if (from.id === to.id) return fail('Choose two different accounts.');
      if (from.desk !== to.desk) return fail('Money can be moved only between accounts of the same office.');
      if (s.role !== keeper(from.desk)) return fail(`Only the ${ROLE_LABEL[keeper(from.desk)]} can do this.`);
      if (!(input.amount > 0)) return fail('Amount must be more than zero.');
      if (!input.description.trim()) return fail('Say why the money is being moved.');
      const free = fundSummary(s, from.id).available;
      if (input.amount > free) return fail(`Only ${inr(free)} is free in ${from.name}.`);
      const id = uid(s, 'TR');
      const transferNo = nextNo('TR/26-27/', s.transfers.map(x => x.transferNo));
      s.transfers.push({ id, transferNo, date: input.date || s.today, from: from.id, to: to.id, amount: input.amount, refNo: input.refNo.trim(), description: input.description.trim(), document: input.document, history: [] });
      // one entry with two sides: the account that receives is debited, the account that gives is credited
      post(s, 'Contra', from.id, `${transferNo} · ${input.description.trim()}`, 'Transfer', id, [{ account: to.bank, debit: input.amount, credit: 0 }, { account: from.bank, debit: 0, credit: input.amount }]);
      ev(s, 'Transfer', id, s.transfers[s.transfers.length - 1].history, 'Transfer recorded and posted', `${inr(input.amount)} from ${from.name} to ${to.name}`);
      notify(s, 'PRINCIPAL', 'Money moved between accounts', `${inr(input.amount)} was moved from ${from.name} to ${to.name}.`, '/principal/accounts');
      return ok(id);
    }),

    // ───────── Receipts other than the government grant and student fees ─────────
    addReceiptHead: (fund, name, fromStudents, use) => act(keeper(fund), s => {
      const n = name.trim();
      if (!n) return fail('Enter a name for the receipt head.');
      if (s.receiptHeads.some(h => h.desk === fund && h.name.toLowerCase() === n.toLowerCase())) return fail(`"${n}" is already a receipt head.`);
      if (use === 'recovery' && fromStudents) return fail('An advance is paid back by a staff member, not collected from a student.');
      const id = uid(s, 'RH');
      const used = s.receiptHeads.map(h => +h.account).filter(c => c >= 4300 && c < 4400);
      // income gets a ledger account of its own; held money goes to the receiving account's held-for-others ledger, recoveries to Advances to staff
      const account = use === 'held' ? '' : use === 'recovery' ? ACC.ADVANCES : String(Math.max(4300, ...used) + 1);
      s.receiptHeads.push({ id, desk: fund, name: n, kind: fund === 'HOSTEL' && fromStudents ? 'fees' : 'other', account, ...(use ? { use } : {}) });
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Receipt head added', entity: 'Receipt head', entityId: id, detail: n });
      return ok(id);
    }),
    saveReceipt: (input, id) => act(null, s => {
      const acct = accountOf(s, input.fund);
      if (!acct) return fail('Choose the account the money was received into.');
      if (s.role !== keeper(acct.desk)) return fail(`Only the ${ROLE_LABEL[keeper(acct.desk)]} can do this.`);
      const head = s.receiptHeads.find(h => h.id === input.headId && h.desk === acct.desk);
      if (!head) return fail('Choose a receipt head.');
      if (head.kind !== 'other') return fail(head.kind === 'grant' ? 'Record a government grant with its sanction order details.' : 'Choose the student who is paying.');
      if (!input.from.trim()) return fail('Say who the money was received from.');
      if (!(input.amount > 0)) return fail('Amount must be more than zero.');
      const sides = twoSides('receipt', input.amount, input.contra);
      if (sides) return fail(sides);
      if (head.use === 'recovery') { const over = overRecovered(s, acct.desk, input.from, input.amount); if (over) return fail(over); }
      const rec = oneAmount(input);
      if (id) {
        const r = s.receipts.find(y => y.id === id);
        if (!r) return fail('Receipt not found.');
        if (r.status !== 'Draft') return fail('A recorded receipt cannot be edited.');
        Object.assign(r, rec);
        ev(s, 'Receipt', id, r.history, 'Draft updated');
        return ok(id);
      }
      const nid = uid(s, 'RC');
      const prefix = acct.desk === 'COLLEGE' ? 'RC/26-27/' : 'HR/26-27/';
      const receiptNo = nextNo(prefix, [...s.receipts.map(r => r.receiptNo), ...s.collections.map(c => c.receiptNo)]);
      s.receipts.push({ id: nid, receiptNo, status: 'Draft', history: [], ...rec, date: input.date || s.today });
      ev(s, 'Receipt', nid, s.receipts[s.receipts.length - 1].history, 'Draft saved');
      return ok(nid);
    }),
    postReceipt: id => act(null, s => {
      const r = s.receipts.find(y => y.id === id);
      if (!r) return fail('Receipt not found.');
      const owner: Role = keeper(deskOf(s, r.fund));
      if (s.role !== owner) return fail(`Only the ${ROLE_LABEL[owner]} can do this.`);
      if (r.status !== 'Draft') return fail('This receipt is already recorded.');
      const head = s.receiptHeads.find(h => h.id === r.headId);
      if (!head) return fail('The receipt head was not found.');
      if (head.use === 'recovery') { const over = overRecovered(s, deskOf(s, r.fund), r.from, r.amount); if (over) return fail(over); }
      r.status = 'Posted';
      post(s, 'Receipt', r.fund, `${r.receiptNo} · ${head.name} · ${r.from}`, 'Receipt', id, [
        { account: bankOf(s, r.fund), debit: r.amount, credit: 0 }, { account: receiptCredit(s, r.fund, head), debit: 0, credit: r.amount },
      ]);
      ev(s, 'Receipt', id, r.history, 'Receipt recorded and posted', inr(r.amount));
      notify(s, 'PRINCIPAL', 'New receipt recorded', `${head.name} · ${inr(r.amount)} from ${r.from} was posted to ${accountLabel(s, r.fund)}.`, `/principal/receipts-payments?account=${r.fund}`);
      notify(s, owner, 'Receipt recorded', `${r.receiptNo} · ${inr(r.amount)} is in the ledger.`, owner === 'ACCOUNTANT' ? '/accountant/receipts' : '/hostel-accountant/receipts');
      return ok(id);
    }),

    // ───────── Accountant: government sanctions ─────────
    saveSanction: (input, id) => act('ACCOUNTANT', s => {
      if (!input.refNo.trim()) return fail('Enter the sanction order number.');
      if (!(input.amount > 0)) return fail('Sanctioned amount must be more than zero.');
      const sides = twoSides('receipt', input.amount, input.contra);
      if (sides) return fail(sides);
      const rec = oneAmount(input);
      if (s.sanctions.some(x => x.id !== id && x.refNo.trim().toLowerCase() === input.refNo.trim().toLowerCase())) return fail('An instalment with this sanction order number is already recorded.');
      if (id) {
        const x = s.sanctions.find(y => y.id === id);
        if (!x) return fail('Sanction not found.');
        if (x.status !== 'Draft') return fail('A posted sanction cannot be edited.');
        Object.assign(x, rec);
        ev(s, 'Sanction', id, x.history, 'Draft updated');
        return ok(id);
      }
      const nid = uid(s, 'S');
      const history: HistoryEvent[] = [];
      s.sanctions.push({ id: nid, fy: s.fy, bankAccount: 'Block Grant account', status: 'Draft', history, ...rec });
      ev(s, 'Sanction', nid, s.sanctions[s.sanctions.length - 1].history, 'Draft saved');
      return ok(nid);
    }),
    postSanction: id => act('ACCOUNTANT', s => {
      const x = s.sanctions.find(y => y.id === id);
      if (!x) return fail('Sanction not found.');
      if (x.status !== 'Draft') return fail('This sanction is already posted.');
      x.status = 'Posted';
      post(s, 'Receipt', BLOCK_GRANT, `Block Grant instalment ${x.quarter} · ${x.refNo}`, 'Sanction', id, [
        { account: ACC.COLLEGE_BANK, debit: x.amount, credit: 0 }, { account: ACC.SANCTION, debit: 0, credit: x.amount },
      ]);
      ev(s, 'Sanction', id, x.history, 'Government grant recorded and posted', inr(x.amount));
      notify(s, 'PRINCIPAL', 'Block Grant instalment recorded', `Instalment ${x.quarter} of ${inr(x.amount)} was posted to the Block Grant account.`, '/principal/receipts-payments');
      notify(s, 'ACCOUNTANT', 'Block Grant instalment recorded', `${x.refNo} · ${inr(x.amount)} is in the Block Grant account ledger.`, '/accountant/receipts');
      return ok(id);
    }),

    // ───────── Accountant: bills and payments ─────────
    saveBill: (input, id) => act('ACCOUNTANT', s => {
      const fund = input.fund ?? BLOCK_GRANT;
      const budgeted = fund === BLOCK_GRANT;
      const acct = accountOf(s, fund);
      if (!acct || acct.desk !== 'COLLEGE') return fail('Choose the account the payment is made from.');
      if (budgeted) { if (!input.headId) return fail('Choose a budget head.'); }
      else if (!input.category || !s.paymentHeads.includes(input.category)) return fail('Choose a payment head.');
      if (!input.vendor.trim()) return fail(budgeted ? 'Enter the vendor name.' : 'Enter who is being paid.');
      if (!input.description.trim()) return fail('Describe what the payment is for.');
      if (!(input.amount > 0)) return fail('Payment amount must be more than zero.');
      const sides = twoSides('payment', input.amount, input.contra);
      if (sides) return fail(sides);
      // A payment against a purchase order takes its head and vendor from the order, and cannot pay more than is left of it.
      if (input.purchaseId) {
        const order = s.purchases.find(p => p.id === input.purchaseId);
        if (!order?.award) return fail('Purchase order not found.');
        if (order.status !== 'Ordered' && order.status !== 'Received') return fail('Payments can be made only against an issued purchase order.');
        if (!budgeted) return fail('A purchase order is paid from the Block Grant account.');
        input = { ...input, headId: order.headId, vendor: vendorName(s, order.award.vendorId) };
        const left = orderLeft(s, order, id);
        if (input.amount > left) return fail(`Only ${inr(left)} of purchase order ${order.award.poNo} is left to pay. This payment is for ${inr(input.amount)}.`);
      }
      if (budgeted) {
        const row = headRow(s, input.headId, id, undefined, input.purchaseId);
        if (row.allocated <= 0) return fail(`${row.name} has no approved budget yet. The Principal must approve a budget for this head first.`);
        if (input.amount > row.available) return fail(`Only ${inr(row.available)} is available under ${row.name}. This payment is for ${inr(input.amount)}.`);
      } else {
        // a payment from any other account is limited by what is free in that account
        const free = fundSummary(s, fund).available;
        if (input.amount > free) return fail(`Only ${inr(free)} is free in ${acct.name}. This payment is for ${inr(input.amount)}.`);
        const over = overHeld(s, fund, billDebit(s, { fund, headId: '', category: input.category }), input.amount, { billId: id });
        if (over) return fail(over);
      }
      if (input.invoiceNo.trim() && s.bills.some(b => b.id !== id && b.status !== 'Rejected' && b.vendor.trim().toLowerCase() === input.vendor.trim().toLowerCase() && b.invoiceNo.trim().toLowerCase() === input.invoiceNo.trim().toLowerCase())) return fail('This vendor invoice number is already on another payment.');
      const rec = { ...oneAmount(input), fund, headId: budgeted ? input.headId : '', subhead: budgeted ? input.subhead : '', category: budgeted ? undefined : input.category, purchaseId: input.purchaseId || undefined };
      if (id) {
        const b = s.bills.find(y => y.id === id);
        if (!b) return fail('Payment not found.');
        if (b.status !== 'Draft' && b.status !== 'Returned') return fail('Only a draft or returned payment can be edited.');
        Object.assign(b, rec);
        ev(s, 'Payment', id, b.history, 'Payment updated');
        return ok(id);
      }
      const nid = uid(s, 'B');
      s.bills.push({ id: nid, billNo: nextPaymentNo(s), fy: s.fy, status: 'Draft', history: [], ...rec });
      ev(s, 'Payment', nid, s.bills[s.bills.length - 1].history, 'Draft saved');
      return ok(nid);
    }),
    submitBill: id => act('ACCOUNTANT', s => {
      const b = s.bills.find(y => y.id === id);
      if (!b) return fail('Payment not found.');
      if (b.status !== 'Draft' && b.status !== 'Returned') return fail('This payment has already been submitted.');
      const order = b.purchaseId ? s.purchases.find(p => p.id === b.purchaseId) : undefined;
      if (order?.award && b.amount > orderLeft(s, order, id)) return fail(`Only ${inr(orderLeft(s, order, id))} of purchase order ${order.award.poNo} is left to pay.`);
      if (b.fund === BLOCK_GRANT) {
        const row = headRow(s, b.headId, id, undefined, b.purchaseId);
        if (row.allocated <= 0) return fail(`${row.name} has no approved budget.`);
        if (b.amount > row.available) return fail(`Only ${inr(row.available)} is available under ${row.name}.`);
      } else {
        const free = fundSummary(s, b.fund).available;
        if (b.amount > free) return fail(`Only ${inr(free)} is free in ${accountLabel(s, b.fund)}.`);
        const over = overHeld(s, b.fund, billDebit(s, b), b.amount, { billId: id });
        if (over) return fail(over);
      }
      const again = b.status === 'Returned';
      b.status = 'Pending Verification';
      ev(s, 'Payment', id, b.history, again ? 'Corrected and resubmitted for verification' : 'Submitted for verification');
      notify(s, 'SUPERINTENDENT', 'New payment awaiting verification', `${b.billNo} · ${b.vendor} · ${inr(b.amount)}`, '/superintendent/payments');
      return ok(id);
    }),
    payBill: (id, payment) => act('ACCOUNTANT', s => {
      const b = s.bills.find(y => y.id === id);
      if (!b) return fail('Payment not found.');
      if (b.status !== 'Approved') return fail('Only a payment approved by the Principal can be paid.');
      if (!payment.ref.trim()) return fail('Enter the bank transaction reference.');
      const bank = bankOf(s, b.fund);
      if (accountBalance(s, bank) < b.amount) return fail(`${accountLabel(s, b.fund)} does not have enough balance for this payment.`);
      // the golden rules decide the debit: an expense, money held for others going back out, or an advance to staff
      const debit = billDebit(s, b);
      const over = overHeld(s, b.fund, debit, b.amount, { billId: id });
      if (over) return fail(over);
      const j = post(s, 'Payment', b.fund, `${b.billNo} · ${b.vendor} · ${b.description}`, 'Payment', id, [
        { account: debit, debit: b.amount, credit: 0 }, { account: bank, debit: 0, credit: b.amount },
      ]);
      b.status = 'Paid';
      b.payment = { date: s.today, mode: payment.mode, ref: payment.ref.trim(), voucherNo: j.voucherNo };
      ev(s, 'Payment', id, b.history, 'Payment processed and posted', `Voucher ${j.voucherNo} · ${payment.mode} · ${payment.ref.trim()}`);
      const order = b.purchaseId ? s.purchases.find(p => p.id === b.purchaseId) : undefined;
      if (order) ev(s, 'Purchase', order.id, order.history, `Payment ${b.billNo} paid`, `${inr(b.amount)} · voucher ${j.voucherNo}`);
      notify(s, 'ACCOUNTANT', 'Payment completed', `${b.billNo} · ${inr(b.amount)} paid to ${b.vendor}. Voucher ${j.voucherNo}.`, '/accountant/payments');
      notify(s, 'PRINCIPAL', 'Payment completed', `${b.billNo} · ${inr(b.amount)} was paid and posted to the ledger.`, '/principal/ledger');
      return ok(id);
    }),

    // ───────── Accountant: vendor directory ─────────
    saveVendor: input => act('ACCOUNTANT', s => {
      const name = input.name.trim(), category = input.category.trim();
      if (!name) return fail('Enter the vendor name.');
      if (!category) return fail('Say what the vendor supplies, for example IT equipment.');
      if (s.vendors.some(v => v.name.toLowerCase() === name.toLowerCase())) return fail('A vendor with this name is already in the directory.');
      const id = 'V' + (Math.max(0, ...s.vendors.map(v => +v.id.slice(1) || 0)) + 1);
      s.vendors.push({ id, name, category, gstin: input.gstin.trim() || '-', phone: input.phone.trim() || '-', city: input.city.trim() || '-' });
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Vendor added', entity: 'Vendor', entityId: id, detail: `${name} · ${category}` });
      return ok(id);
    }),

    // ───────── Accountant: purchases (need → tender → award → order) ─────────
    savePurchase: (input, id) => act('ACCOUNTANT', s => {
      if (!input.title.trim()) return fail('Give the requisition a title.');
      if (!input.headId) return fail('Choose a budget head.');
      if (!input.items.length || input.items.some(i => !i.name.trim() || !(i.qty > 0) || !(i.rate > 0))) return fail('Add at least one item with a quantity and an estimated rate.');
      if (id) {
        const p = s.purchases.find(y => y.id === id);
        if (!p) return fail('Requisition not found.');
        if (p.status !== 'Draft' && p.status !== 'Returned') return fail('Only a draft or returned requisition can be edited.');
        Object.assign(p, input);
        ev(s, 'Purchase', id, p.history, 'Requisition updated');
        return ok(id);
      }
      const nid = uid(s, 'PR');
      s.purchases.push({ id: nid, reqNo: nextNo('PR-', s.purchases.map(p => p.reqNo)), date: s.today, status: 'Draft', history: [], ...input });
      ev(s, 'Purchase', nid, s.purchases[s.purchases.length - 1].history, 'Requisition drafted');
      return ok(nid);
    }),
    submitPurchase: id => act('ACCOUNTANT', s => {
      const p = s.purchases.find(y => y.id === id);
      if (!p) return fail('Requisition not found.');
      if (p.status !== 'Draft' && p.status !== 'Returned') return fail('This requisition has already been submitted.');
      if (!(purchaseTotal(p) > 0)) return fail('Add the items with their estimated rates before submitting.');
      const again = p.status === 'Returned';
      p.status = 'Need Verification';
      ev(s, 'Purchase', id, p.history, again ? 'Requisition corrected and sent for verification' : 'Requisition submitted for verification');
      notify(s, 'SUPERINTENDENT', 'Purchase need to verify', `${p.reqNo} · ${p.title} · estimate ${inr(purchaseTotal(p))}`, '/superintendent/purchases');
      return ok(id);
    }),
    publishTender: (id, input) => act('ACCOUNTANT', s => {
      const p = s.purchases.find(y => y.id === id);
      if (!p) return fail('Purchase not found.');
      if (p.status !== 'Ready to Tender') return fail('A tender can be published only after the Principal approves the need.');
      if (!input.scope.trim()) return fail('Describe the scope of supply or work.');
      if (!input.deadline || input.deadline <= s.today) return fail('The last date for bids must be after today.');
      const refNo = nextNo('TPG/TN/26-27/', s.purchases.map(x => x.tender?.refNo ?? ''), 2);
      p.tender = { refNo, published: s.today, deadline: input.deadline, scope: input.scope.trim(), eligibility: input.eligibility.trim(), bids: [] };
      p.status = 'Tender Open';
      ev(s, 'Purchase', id, p.history, `Tender ${refNo} published`, `Bids due by ${fmtDate(input.deadline)}`);
      return ok(id);
    }),
    addBid: (id, bid) => act('ACCOUNTANT', s => {
      const p = s.purchases.find(y => y.id === id);
      if (!p || !p.tender) return fail('Tender not found.');
      if (p.status !== 'Tender Open' && p.status !== 'Evaluation Returned') return fail('Bids can be recorded only while the tender is open or its evaluation is returned.');
      if (!bid.vendorId) return fail('Choose the bidder.');
      if (!(bid.amount > 0)) return fail('Bid amount must be more than zero.');
      if (p.tender.bids.some(b => b.vendorId === bid.vendorId)) return fail('This vendor has already submitted a bid.');
      p.tender.bids.push(bid);
      ev(s, 'Purchase', id, p.history, 'Bid recorded', `${vendorName(s, bid.vendorId)} · ${inr(bid.amount)}`);
      return ok(id);
    }),
    sendTenderForReview: (id, recommendedVendorId) => act('ACCOUNTANT', s => {
      const p = s.purchases.find(y => y.id === id);
      if (!p || !p.tender) return fail('Tender not found.');
      if (p.status !== 'Tender Open' && p.status !== 'Evaluation Returned') return fail('This evaluation has already been sent for review.');
      if (p.tender.bids.filter(b => b.qualified).length < 2) return fail('At least two technically qualified bids are needed for a comparative statement.');
      const rec = p.tender.bids.find(b => b.vendorId === recommendedVendorId);
      if (!rec || !rec.qualified) return fail('Recommend one of the technically qualified bidders.');
      p.tender.recommendedVendorId = recommendedVendorId;
      const again = p.status === 'Evaluation Returned';
      p.status = 'Award Verification';
      ev(s, 'Purchase', id, p.history, again ? 'Evaluation corrected and sent for review' : 'Bid evaluation sent for review', `${vendorName(s, rec.vendorId)} recommended at ${inr(rec.amount)}`);
      notify(s, 'SUPERINTENDENT', 'Tender award to verify', `${p.tender.refNo} · ${p.title} · ${inr(rec.amount)}`, '/superintendent/purchases');
      return ok(id);
    }),
    receiveGoods: id => act('ACCOUNTANT', s => {
      const p = s.purchases.find(y => y.id === id);
      if (!p) return fail('Purchase not found.');
      if (p.status !== 'Ordered') return fail('Goods can be received only against an issued purchase order.');
      p.status = 'Received';
      p.grnDate = s.today;
      ev(s, 'Purchase', id, p.history, 'Goods received and recorded');
      return ok(id);
    }),

    // ───────── Bank reconciliation: the Assistant for the college accounts, the Hostel accountant for the hostel's ─────────
    importBankLines: (fund, lines) => act(null, s => {
      const who = notKeeper(s, fund);
      if (who) return fail(who);
      const fresh = lines.filter(l => l.date && l.amount && !s.bankLines.some(b => b.fund === fund && b.date === l.date && b.amount === l.amount && b.description === l.description));
      if (!fresh.length) return fail('No new statement lines found. Lines already imported are skipped.');
      fresh.forEach(l => s.bankLines.push({ id: uid(s, 'BL'), fund, date: l.date, description: l.description, amount: l.amount }));
      s.bankLines.sort((a, b) => a.date.localeCompare(b.date));
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Bank statement imported', entity: 'Bank statement', entityId: fund, detail: `${fresh.length} lines` });
      return ok();
    }),
    matchBankLine: (lineId, journalId) => act(null, s => {
      const line = s.bankLines.find(l => l.id === lineId);
      const j = s.journals.find(x => x.id === journalId);
      if (!line || !j) return fail('Line or entry not found.');
      const who = notKeeper(s, line.fund);
      if (who) return fail(who);
      if (line.matchedJournalId) return fail('This statement line is already matched.');
      if (s.bankLines.some(l => l.fund === line.fund && l.matchedJournalId === journalId)) return fail('That book entry is already matched to another statement line.');
      const bank = bankOf(s, line.fund);
      const amount = j.lines.filter(l => l.account === bank).reduce((a, l) => a + l.debit - l.credit, 0);
      if (!j.lines.some(l => l.account === bank) || amount !== line.amount) return fail('The amounts do not agree, so these cannot be matched.');
      line.matchedJournalId = journalId;
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Bank line matched', entity: 'Bank statement', entityId: lineId, detail: `${j.voucherNo} · ${inr(line.amount)}` });
      return ok();
    }),
    unmatchBankLine: lineId => act(null, s => {
      const line = s.bankLines.find(l => l.id === lineId);
      if (!line || !line.matchedJournalId) return fail('This line is not matched.');
      const who = notKeeper(s, line.fund);
      if (who) return fail(who);
      // A line booked from the statement (interest or charges) created its own ledger entry, so the two stay together.
      if (s.journals.some(j => j.id === line.matchedJournalId && j.refType === 'BankLine')) return fail('This line was booked into the ledger from the statement, so it stays matched.');
      line.matchedJournalId = undefined;
      line.note = undefined;
      return ok();
    }),
    postBankLine: lineId => act(null, s => {
      const line = s.bankLines.find(l => l.id === lineId);
      if (!line) return fail('Statement line not found.');
      const who = notKeeper(s, line.fund);
      if (who) return fail(who);
      if (line.matchedJournalId) return fail('This statement line is already matched.');
      const bank = bankOf(s, line.fund);
      const amt = Math.abs(line.amount);
      const j = line.amount > 0
        ? post(s, 'Receipt', line.fund, `Bank interest · ${line.description}`, 'BankLine', lineId, [{ account: bank, debit: amt, credit: 0 }, { account: ACC.BANK_INTEREST, debit: 0, credit: amt }])
        : post(s, 'Payment', line.fund, `Bank charges · ${line.description}`, 'BankLine', lineId, [{ account: ACC.BANK_CHARGES, debit: amt, credit: 0 }, { account: bank, debit: 0, credit: amt }]);
      line.matchedJournalId = j.id;
      line.note = line.amount > 0 ? 'Booked as bank interest' : 'Booked as bank charges';
      // Interest is money received, so it also appears on the Receipts page under the account's "Bank interest" head.
      const interestHead = line.amount > 0 ? s.receiptHeads.find(h => h.desk === deskOf(s, line.fund) && h.account === ACC.BANK_INTEREST) : undefined;
      if (interestHead) {
        const prefix = deskOf(s, line.fund) === 'COLLEGE' ? 'RC/26-27/' : 'HR/26-27/';
        s.receipts.push({
          id: uid(s, 'RC'), receiptNo: nextNo(prefix, [...s.receipts.map(r => r.receiptNo), ...s.collections.map(c => c.receiptNo)]), fund: line.fund, headId: interestHead.id, date: s.today,
          from: 'Bank', amount: amt, mode: 'Bank credit', refNo: j.voucherNo, description: line.description, status: 'Posted', bankLineId: lineId,
          history: [{ at: s.today, by: s.role!, action: 'Booked from the bank statement', remarks: inr(amt) }],
        });
      }
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: line.note, entity: 'Bank statement', entityId: lineId, detail: `${j.voucherNo} · ${inr(amt)}` });
      return ok();
    }),

    // ───────── Superintendent: budget and verification ─────────
    addHead: (name, subheads, group) => act('SUPERINTENDENT', s => {
      const n = name.trim();
      if (!n) return fail('Enter a name for the financial head.');
      if (s.heads.some(h => h.name.toLowerCase() === n.toLowerCase())) return fail('A financial head with this name already exists.');
      const subs = cleanSubheads(subheads);
      if (typeof subs === 'string') return fail(subs);
      // heads added by the college are numbered from 80, clear of the government codes
      const code = String(Math.max(79, ...s.heads.map(h => (/^\d+$/.test(h.code) ? +h.code : 0))) + 1);
      s.heads.push({ id: 'H' + code, code, name: n, group: group ?? 'Non Salary II', subheads: subs.length ? subs : ['General'] });
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Financial head created', entity: 'Budget head', entityId: 'H' + code, detail: n });
      return ok('H' + code);
    }),
    updateHead: (id, name, subheads) => act('SUPERINTENDENT', s => {
      const h = s.heads.find(x => x.id === id);
      if (!h) return fail('Financial head not found.');
      const n = name.trim();
      if (!n) return fail('Enter a name for the financial head.');
      if (s.heads.some(x => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) return fail('A financial head with this name already exists.');
      const subs = cleanSubheads(subheads);
      if (typeof subs === 'string') return fail(subs);
      if (!subs.length) return fail('Keep at least one subhead.');
      const was = h.name;
      h.name = n;
      h.subheads = subs;
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Financial head updated', entity: 'Budget head', entityId: id, detail: was === n ? n : `${was} renamed to ${n}` });
      return ok(id);
    }),
    saveBudget: (input, id) => act('SUPERINTENDENT', s => {
      if (!input.title.trim()) return fail('Give the budget a title.');
      const lines = input.lines.filter(l => l.amount > 0);
      if (!lines.length) return fail('Allocate an amount to at least one financial head.');
      if (input.lines.some(l => l.amount < 0)) return fail('Allocations cannot be negative.');
      if (id) {
        const b = s.budgets.find(y => y.id === id);
        if (!b) return fail('Budget not found.');
        if (b.status !== 'Draft' && b.status !== 'Returned') return fail('Only a draft or returned budget can be edited.');
        Object.assign(b, input, { lines });
        ev(s, 'Budget', id, b.history, 'Budget updated');
        return ok(id);
      }
      const nid = uid(s, 'BG');
      s.budgets.push({ id: nid, refNo: nextNo('TPG/BUD/26-27/', s.budgets.map(b => b.refNo), 2), fy: s.fy, status: 'Draft', history: [], ...input, lines });
      ev(s, 'Budget', nid, s.budgets[s.budgets.length - 1].history, 'Draft saved');
      return ok(nid);
    }),
    submitBudget: id => act('SUPERINTENDENT', s => {
      const b = s.budgets.find(y => y.id === id);
      if (!b) return fail('Budget not found.');
      if (b.status !== 'Draft' && b.status !== 'Returned') return fail('This budget has already been submitted.');
      const again = b.status === 'Returned';
      b.status = 'Submitted';
      ev(s, 'Budget', id, b.history, again ? 'Corrected and resubmitted for approval' : 'Submitted for approval');
      notify(s, 'PRINCIPAL', 'Budget awaiting approval', `${b.title} · ${inr(budgetTotal(b))}`, '/principal/approvals?tab=budgets');
      return ok(id);
    }),
    saveReappropriation: (input, id) => act('SUPERINTENDENT', s => {
      const from = s.heads.find(h => h.id === input.fromHeadId), to = s.heads.find(h => h.id === input.toHeadId);
      if (!from) return fail('Choose the head the budget is moved from.');
      if (!to) return fail('Choose the head the budget is moved to.');
      if (from.id === to.id) return fail('Choose two different heads.');
      if (!(input.amount > 0)) return fail('Amount must be more than zero.');
      if (!input.reason.trim()) return fail('Say why the budget is being moved.');
      const row = headRow(s, from.id, undefined, id);
      if (input.amount > row.available) return fail(`Only ${inr(row.available)} is left under ${from.name}. This note moves ${inr(input.amount)}.`);
      const rec = { fromHeadId: from.id, toHeadId: to.id, amount: input.amount, reason: input.reason.trim(), document: input.document };
      const what = `${inr(input.amount)} from ${from.name} to ${to.name}`;
      if (id) {
        const m = s.reappropriations.find(y => y.id === id);
        if (!m) return fail('Note not found.');
        if (m.status !== 'Returned') return fail('Only a returned note can be corrected.');
        Object.assign(m, rec, { status: 'Submitted' as const });
        ev(s, 'Re-appropriation', id, m.history, 'Corrected and put up again to the Principal', what);
        notify(s, 'PRINCIPAL', 'Re-appropriation awaiting your order', what, '/principal/approvals?tab=reapp');
        return ok(id);
      }
      const nid = uid(s, 'RA');
      s.reappropriations.push({ id: nid, date: s.today, status: 'Submitted', history: [], ...rec });
      ev(s, 'Re-appropriation', nid, s.reappropriations[s.reappropriations.length - 1].history, 'Note put up to the Principal', what);
      notify(s, 'PRINCIPAL', 'Re-appropriation awaiting your order', what, '/principal/approvals?tab=reapp');
      return ok(nid);
    }),
    verifyBill: (id, decision, remarks) => act('SUPERINTENDENT', s => {
      const b = s.bills.find(y => y.id === id);
      if (!b) return fail('Payment not found.');
      if (b.status !== 'Pending Verification') return fail('This payment is not waiting for verification.');
      const r = needRemarks(decision, remarks);
      if (r) return fail(r);
      if (decision === 'approve') {
        // a Block Grant payment is checked against its budget head; any other payment against its account
        if (b.fund === BLOCK_GRANT) {
          const row = headRow(s, b.headId, id, undefined, b.purchaseId);
          if (b.amount > row.available) return fail(`Only ${inr(row.available)} is available under ${row.name}. Return the payment instead.`);
        } else if (b.amount > fundSummary(s, b.fund).available + b.amount) return fail(`${accountLabel(s, b.fund)} does not have enough balance. Return the payment instead.`);
        b.status = 'Pending Principal Approval';
        ev(s, 'Payment', id, b.history, 'Verified and forwarded to Principal', remarks);
        notify(s, 'PRINCIPAL', 'Payment awaiting approval', `${b.billNo} · ${b.vendor} · ${inr(b.amount)}`, '/principal/approvals?tab=bills');
        notify(s, 'ACCOUNTANT', 'Payment verified', `${b.billNo} was verified and sent to the Principal.`, '/accountant/payments');
      } else if (decision === 'return') {
        b.status = 'Returned';
        ev(s, 'Payment', id, b.history, 'Returned for correction', remarks);
        notify(s, 'ACCOUNTANT', 'Payment returned', `${b.billNo}: ${remarks}`, '/accountant/payments');
      } else {
        b.status = 'Rejected';
        ev(s, 'Payment', id, b.history, 'Rejected', remarks);
        notify(s, 'ACCOUNTANT', 'Payment rejected', `${b.billNo}: ${remarks}`, '/accountant/payments');
      }
      return ok(id);
    }),
    verifyPurchase: (id, decision, remarks) => act('SUPERINTENDENT', s => {
      const p = s.purchases.find(y => y.id === id);
      if (!p) return fail('Purchase not found.');
      if (p.status !== 'Need Verification' && p.status !== 'Award Verification') return fail('This purchase is not waiting for verification.');
      const r = needRemarks(decision, remarks);
      if (r) return fail(r);
      const award = p.status === 'Award Verification';
      const ref = award ? p.tender?.refNo ?? p.reqNo : p.reqNo;
      if (decision === 'approve') {
        // the need is checked at its estimate; the award at the recommended bid, which will be held on the head
        const amount = award ? recommendedBid(p)?.amount ?? 0 : purchaseTotal(p);
        const row = headRow(s, p.headId);
        if (amount > row.available) return fail(`Only ${inr(row.available)} is available under ${row.name}. Return it instead.`);
        p.status = award ? 'Award Approval' : 'Need Approval';
        ev(s, 'Purchase', id, p.history, award ? 'Bid evaluation verified and forwarded to Principal' : 'Need verified and forwarded to Principal', remarks);
        notify(s, 'PRINCIPAL', award ? 'Tender award awaiting approval' : 'Purchase need awaiting approval', `${ref} · ${p.title} · ${inr(amount)}`, '/principal/approvals?tab=purchases');
      } else {
        p.status = decision === 'reject' ? 'Rejected' : award ? 'Evaluation Returned' : 'Returned';
        ev(s, 'Purchase', id, p.history, decision === 'return' ? (award ? 'Bid evaluation returned for correction' : 'Returned for correction') : 'Rejected', remarks);
        notify(s, 'ACCOUNTANT', decision === 'return' ? (award ? 'Bid evaluation returned' : 'Purchase request returned') : 'Purchase rejected', `${ref}: ${remarks}`, '/accountant/purchases');
      }
      return ok(id);
    }),

    // ───────── Principal: final approvals ─────────
    decideBudget: (id, decision, remarks) => act('PRINCIPAL', s => {
      const b = s.budgets.find(y => y.id === id);
      if (!b) return fail('Budget not found.');
      if (b.status !== 'Submitted') return fail('This budget is not waiting for approval.');
      const r = needRemarks(decision, remarks);
      if (r) return fail(r);
      if (decision === 'approve') {
        b.status = 'Approved';
        ev(s, 'Budget', id, b.history, 'Approved', remarks);
        notify(s, 'ACCOUNTANT', 'Budget approved', `${b.title} · ${inr(budgetTotal(b))} is now available for payments.`, '/accountant/budget');
        notify(s, 'SUPERINTENDENT', 'Budget approved', `${b.title} was approved by the Principal.`, '/superintendent/budgets');
      } else {
        b.status = decision === 'return' ? 'Returned' : 'Rejected';
        ev(s, 'Budget', id, b.history, decision === 'return' ? 'Returned for correction' : 'Rejected', remarks);
        notify(s, 'SUPERINTENDENT', decision === 'return' ? 'Budget returned' : 'Budget rejected', `${b.title}: ${remarks}`, '/superintendent/budgets');
      }
      return ok(id);
    }),
    decideReappropriation: (id, decision, remarks) => act('PRINCIPAL', s => {
      const m = s.reappropriations.find(y => y.id === id);
      if (!m) return fail('Note not found.');
      if (m.status !== 'Submitted') return fail('This note is not waiting for your order.');
      const r = needRemarks(decision, remarks);
      if (r) return fail(r);
      const from = s.heads.find(h => h.id === m.fromHeadId), to = s.heads.find(h => h.id === m.toHeadId);
      const what = `${inr(m.amount)} from ${from?.name ?? 'a head'} to ${to?.name ?? 'a head'}`;
      if (decision === 'approve') {
        const row = headRow(s, m.fromHeadId, undefined, id);
        if (m.amount > row.available) return fail(`Only ${inr(row.available)} is left under ${row.name} now. Return the note instead.`);
        m.status = 'Approved';
        m.orderDate = s.today;
        // note order numbers run through the year: number / section / year
        // the next number after the last note order of the office
        const last = Math.max(1300, ...s.reappropriations.map(x => parseInt(x.noteOrderNo ?? '', 10)).filter(Number.isFinite));
        m.noteOrderNo = `${last + 1}/A1/${s.today.slice(0, 4)}`;
        ev(s, 'Re-appropriation', id, m.history, `Ordered by note order No. ${m.noteOrderNo}`, remarks);
        notify(s, 'SUPERINTENDENT', 'Re-appropriation ordered', `Note order No. ${m.noteOrderNo}: ${what} is moved.`, '/superintendent/budgets?tab=reapp');
        notify(s, 'ACCOUNTANT', 'Budget moved between heads', `${what} by the Principal's note order No. ${m.noteOrderNo}.`, '/accountant/budget');
      } else {
        m.status = decision === 'return' ? 'Returned' : 'Rejected';
        ev(s, 'Re-appropriation', id, m.history, decision === 'return' ? 'Returned for correction' : 'Rejected', remarks);
        notify(s, 'SUPERINTENDENT', decision === 'return' ? 'Re-appropriation note returned' : 'Re-appropriation note rejected', `${what}: ${remarks}`, '/superintendent/budgets?tab=reapp');
      }
      return ok(id);
    }),
    decideBill: (id, decision, remarks) => act('PRINCIPAL', s => {
      const b = s.bills.find(y => y.id === id);
      if (!b) return fail('Payment not found.');
      if (b.status !== 'Pending Principal Approval') return fail('This payment is not waiting for your approval.');
      const r = needRemarks(decision, remarks);
      if (r) return fail(r);
      if (decision === 'approve') {
        b.status = 'Approved';
        ev(s, 'Payment', id, b.history, 'Approved', remarks);
        notify(s, 'ACCOUNTANT', 'Payment approved', `${b.billNo} · ${inr(b.amount)} is ready to pay.`, '/accountant/payments');
      } else {
        b.status = decision === 'return' ? 'Returned' : 'Rejected';
        ev(s, 'Payment', id, b.history, decision === 'return' ? 'Returned for correction' : 'Rejected', remarks);
        notify(s, 'ACCOUNTANT', decision === 'return' ? 'Payment returned' : 'Payment rejected', `${b.billNo}: ${remarks}`, '/accountant/payments');
        notify(s, 'SUPERINTENDENT', decision === 'return' ? 'Payment returned by Principal' : 'Payment rejected by Principal', `${b.billNo}: ${remarks}`, '/superintendent/history');
      }
      return ok(id);
    }),
    decidePurchase: (id, decision, remarks) => act('PRINCIPAL', s => {
      const p = s.purchases.find(y => y.id === id);
      if (!p) return fail('Purchase not found.');
      if (p.status !== 'Need Approval' && p.status !== 'Award Approval') return fail('This purchase is not waiting for your approval.');
      const r = needRemarks(decision, remarks);
      if (r) return fail(r);
      const award = p.status === 'Award Approval';
      const ref = award ? p.tender?.refNo ?? p.reqNo : p.reqNo;
      if (decision === 'approve' && award) {
        const bid = recommendedBid(p);
        if (!bid) return fail('No bidder is recommended. Return the evaluation to the Assistant.');
        const row = headRow(s, p.headId);
        if (bid.amount > row.available) return fail(`Only ${inr(row.available)} is available under ${row.name}. Return the evaluation instead.`);
        const poNo = nextNo('PO-', s.purchases.map(x => x.award?.poNo ?? ''));
        p.award = { vendorId: bid.vendorId, amount: bid.amount, poNo, date: s.today };
        p.status = 'Ordered';
        ev(s, 'Purchase', id, p.history, 'Tender approved and awarded', remarks);
        ev(s, 'Purchase', id, p.history, `Purchase order ${poNo} issued`, `${vendorName(s, bid.vendorId)} · ${inr(bid.amount)} held under ${row.name}`);
        notify(s, 'ACCOUNTANT', 'Tender awarded', `${ref} awarded to ${vendorName(s, bid.vendorId)}. Purchase order ${poNo} issued.`, '/accountant/purchases');
      } else if (decision === 'approve') {
        p.status = 'Ready to Tender';
        ev(s, 'Purchase', id, p.history, 'Need approved', remarks);
        notify(s, 'ACCOUNTANT', 'Purchase need approved', `${p.reqNo} · ${p.title}: publish the tender.`, '/accountant/purchases');
      } else {
        p.status = decision === 'reject' ? 'Rejected' : award ? 'Evaluation Returned' : 'Returned';
        ev(s, 'Purchase', id, p.history, decision === 'return' ? (award ? 'Bid evaluation returned for correction' : 'Returned for correction') : 'Rejected', remarks);
        notify(s, 'ACCOUNTANT', decision === 'return' ? (award ? 'Bid evaluation returned' : 'Purchase request returned') : 'Purchase rejected', `${ref}: ${remarks}`, '/accountant/purchases');
      }
      return ok(id);
    }),
    decideExpense: (id, decision, remarks) => act('PRINCIPAL', s => {
      const e = s.expenses.find(y => y.id === id);
      if (!e) return fail('Payment not found.');
      if (e.status !== 'Pending Principal Approval') return fail('This payment is not waiting for your approval.');
      const r = needRemarks(decision, remarks);
      if (r) return fail(r);
      if (decision === 'approve') {
        // approved, not paid: the Hostel accountant pays it and only then is it posted
        e.status = 'Approved';
        ev(s, 'Hostel expense', id, e.history, 'Approved', remarks);
        notify(s, 'HOSTEL_ACCOUNTANT', 'Hostel payment approved', `${e.expNo} · ${e.description} · ${inr(e.amount)} is ready to pay.`, '/hostel-accountant/payments?tab=topay');
        notify(s, 'WARDEN', 'Hostel payment approved', `${e.expNo} · ${e.description} · ${inr(e.amount)} was approved by the Principal.`, '/warden/payments');
      } else {
        e.status = decision === 'return' ? 'Returned' : 'Rejected';
        ev(s, 'Hostel expense', id, e.history, decision === 'return' ? 'Returned for correction' : 'Rejected', remarks);
        notify(s, 'HOSTEL_ACCOUNTANT', decision === 'return' ? 'Hostel payment returned' : 'Hostel payment rejected', `${e.expNo} · ${e.description}: ${remarks}`, '/hostel-accountant/payments?tab=returned');
        notify(s, 'WARDEN', decision === 'return' ? 'Hostel payment returned' : 'Hostel payment rejected', `${e.expNo} · ${e.description}: ${remarks}`, '/warden/payments');
      }
      return ok(id);
    }),

    // ───────── Warden: the student register, and verifying hostel payments ─────────
    verifyExpense: (id, decision, remarks) => act('WARDEN', s => {
      const e = s.expenses.find(y => y.id === id);
      if (!e) return fail('Payment not found.');
      if (e.status !== 'Pending Verification') return fail('This payment is not waiting for verification.');
      const r = needRemarks(decision, remarks);
      if (r) return fail(r);
      if (decision === 'approve') {
        e.status = 'Pending Principal Approval';
        ev(s, 'Hostel expense', id, e.history, 'Verified and forwarded to Principal', remarks);
        notify(s, 'PRINCIPAL', 'Hostel payment awaiting approval', `${e.expNo} · ${e.description} · ${inr(e.amount)}, verified by the Warden`, '/principal/approvals?tab=hostel');
        notify(s, 'HOSTEL_ACCOUNTANT', 'Hostel payment verified', `${e.expNo} was verified and sent to the Principal.`, '/hostel-accountant/payments');
      } else {
        e.status = decision === 'return' ? 'Returned' : 'Rejected';
        ev(s, 'Hostel expense', id, e.history, decision === 'return' ? 'Returned for correction' : 'Rejected', remarks);
        notify(s, 'HOSTEL_ACCOUNTANT', decision === 'return' ? 'Hostel payment returned' : 'Hostel payment rejected', `${e.expNo} · ${e.description}: ${remarks}`, '/hostel-accountant/payments?tab=returned');
      }
      return ok(id);
    }),
    saveStudent: (input, id) => act('WARDEN', s => {
      if (!input.roll.trim() || !input.name.trim()) return fail('Enter the student ID and name.');
      if (s.students.some(x => x.id !== id && x.roll.trim().toLowerCase() === input.roll.trim().toLowerCase())) return fail('A student with this ID is already in the hostel register.');
      if (id) {
        const x = s.students.find(y => y.id === id);
        if (!x) return fail('Student not found.');
        Object.assign(x, input);
        s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Student record updated', entity: 'Student', entityId: id, detail: input.name });
        return ok(id);
      }
      const nid = uid(s, 'ST');
      s.students.push({ id: nid, ...input });
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Student added', entity: 'Student', entityId: nid, detail: `${input.roll} · ${input.name}` });
      return ok(nid);
    }),
    // ───────── Hostel accountant: receipts from students, hostel payments ─────────
    recordCollection: input => act('HOSTEL_ACCOUNTANT', s => {
      const st = s.students.find(x => x.id === input.studentId);
      if (!st) return fail('Choose the student who is paying.');
      if (!(input.amount > 0)) return fail('Amount must be more than zero.');
      const sides = twoSides('receipt', input.amount, input.contra);
      if (sides) return fail(sides);
      const fund = input.fund ?? MAIN_HOSTEL;
      if (deskOf(s, fund) !== 'HOSTEL' || !accountOf(s, fund)) return fail('Choose the hostel account the money was received into.');
      const head = s.receiptHeads.find(h => h.id === (input.headId ?? HOSTEL_FEES_HEAD) && h.desk === 'HOSTEL' && h.kind === 'fees');
      if (!head) return fail('Choose a receipt head that is collected from students.');
      const id = uid(s, 'C');
      const receiptNo = nextNo('HR/26-27/', [...s.collections.map(c => c.receiptNo), ...s.receipts.map(r => r.receiptNo)]);
      s.collections.push({ id, receiptNo, studentId: st.id, date: s.today, amount: input.amount, mode: input.mode, description: input.description.trim() || head.name, headId: head.id, document: input.document, fund });
      post(s, 'Receipt', fund, `${receiptNo} · ${st.name} · ${input.description.trim() || head.name}`, 'Collection', id, [
        { account: bankOf(s, fund), debit: input.amount, credit: 0 }, { account: receiptCredit(s, fund, head), debit: 0, credit: input.amount },
      ]);
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Hostel receipt recorded', entity: 'Collection', entityId: id, detail: `${receiptNo} · ${st.name} · ${inr(input.amount)}` });
      notify(s, 'HOSTEL_ACCOUNTANT', 'Receipt recorded', `${receiptNo} · ${inr(input.amount)} from ${st.name}.`, '/hostel-accountant/receipts');
      return ok(id);
    }),
    addPaymentHead: (name, desk = 'HOSTEL', use) => act(keeper(desk), s => {
      const n = name.trim();
      if (!n) return fail('Enter a name for the payment head.');
      const list = desk === 'HOSTEL' ? s.expenseHeads : s.paymentHeads;
      if (list.some(h => h.toLowerCase() === n.toLowerCase())) return fail(`"${n}" is already a payment head.`);
      list.push(n);
      if (use) { s.paymentHeadUse ??= {}; s.paymentHeadUse[`${desk}:${n}`] = use; }
      s.audit.push({ id: uid(s, 'AU'), at: s.today, by: s.role!, action: 'Payment head added', entity: 'Payment head', entityId: n, detail: n });
      return ok(n);
    }),
    submitExpense: (input, id) => act('HOSTEL_ACCOUNTANT', s => {
      if (!s.expenseHeads.includes(input.category)) return fail('Choose a payment head.');
      if (!input.description.trim()) return fail('Describe what the payment is for.');
      if (!(input.amount > 0)) return fail('Amount must be more than zero.');
      const sides = twoSides('payment', input.amount, input.contra);
      if (sides) return fail(sides);
      const fund = input.fund ?? MAIN_HOSTEL;
      const acct = accountOf(s, fund);
      if (!acct || acct.desk !== 'HOSTEL') return fail('Choose the hostel account the payment is made from.');
      const rec = { ...oneAmount(input), fund };
      const f = fundSummary(s, fund);
      const free = f.available;
      if (input.amount > free) return fail(`Only ${inr(free)} of the balance in ${acct.name} is free. ${inr(f.pending)} is already set aside for payments on their way.`);
      const over = overHeld(s, fund, expenseDebit(s, rec), input.amount, { expenseId: id });
      if (over) return fail(over);
      if (id) {
        const e = s.expenses.find(y => y.id === id);
        if (!e) return fail('Payment not found.');
        if (e.status !== 'Returned') return fail('Only a returned payment can be corrected and resubmitted.');
        Object.assign(e, rec);
        e.status = 'Pending Verification';
        ev(s, 'Hostel expense', id, e.history, 'Corrected and resubmitted for verification');
        notify(s, 'WARDEN', 'Hostel payment awaiting verification', `${e.expNo} · ${e.description} · ${inr(e.amount)}`, '/warden/payments');
        return ok(id);
      }
      const nid = uid(s, 'X');
      s.expenses.push({ id: nid, expNo: nextNo('HX/26-27/', s.expenses.map(e => e.expNo)), date: s.today, status: 'Pending Verification', history: [], ...rec });
      const e = s.expenses[s.expenses.length - 1];
      ev(s, 'Hostel expense', nid, e.history, 'Submitted for verification', inr(e.amount));
      notify(s, 'WARDEN', 'Hostel payment awaiting verification', `${e.expNo} · ${e.description} · ${inr(e.amount)}`, '/warden/payments');
      return ok(nid);
    }),
    payExpense: (id, payment) => act('HOSTEL_ACCOUNTANT', s => {
      const e = s.expenses.find(y => y.id === id);
      if (!e) return fail('Payment not found.');
      if (e.status !== 'Approved') return fail('Only a payment approved by the Principal can be paid.');
      if (!payment.ref.trim()) return fail('Enter the bank transaction reference.');
      const bank = bankOf(s, e.fund);
      if (accountBalance(s, bank) < e.amount) return fail(`${accountLabel(s, e.fund)} does not have enough balance for this payment.`);
      // the golden rules decide the debit: a hostel expense, money held for others going back out, or an advance to staff
      const debit = expenseDebit(s, e);
      const over = overHeld(s, e.fund, debit, e.amount, { expenseId: id });
      if (over) return fail(over);
      const j = post(s, 'Payment', e.fund, `${e.expNo} · ${e.category} · ${e.description}`, 'Expense', id, [
        { account: debit, debit: e.amount, credit: 0 }, { account: bank, debit: 0, credit: e.amount },
      ]);
      e.status = 'Paid';
      e.payment = { date: s.today, mode: payment.mode, ref: payment.ref.trim(), voucherNo: j.voucherNo };
      ev(s, 'Hostel expense', id, e.history, 'Payment processed and posted', `Voucher ${j.voucherNo} · ${payment.mode} · ${payment.ref.trim()}`);
      notify(s, 'WARDEN', 'Hostel payment made', `${e.expNo} · ${inr(e.amount)} paid to ${e.vendor || e.category}. Voucher ${j.voucherNo}.`, '/warden/payments');
      notify(s, 'PRINCIPAL', 'Hostel payment made', `${e.expNo} · ${inr(e.amount)} was paid and posted to the ledger.`, '/principal/hostel');
      return ok(id);
    }),
  };
}), {
  // Bump the key whenever the meaning of saved data changes, so a browser never replays stale demo state.
  // v10: the demo starts with opening balances only, so any saved mid-year or example data is dropped.
  // v11: tenders became a stage of each purchase, and payments can point to a purchase order.
  // v12: deposits and amounts to pass on are held for others, and advances are owed by staff (the golden rules), not income or expense.
  // v13: the hostel has a Hostel accountant; hostel payments are verified by the Warden and paid after approval.
  name: 'tpgit.erp.v13',
  version: 13,
  // actions are not serialisable; everything else is the saved demo state
  partialize: s => Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v !== 'function')) as unknown as State,
}));

/** Quarter the demo clock is in, for labels such as "FY 2026-27 · Q3". */
export const useQuarter = () => useStore(s => quarterOf(s.today));
