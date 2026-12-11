export type Role = 'ACCOUNTANT' | 'SUPERINTENDENT' | 'PRINCIPAL' | 'WARDEN';
/**
 * An account id. The college keeps many bank accounts, each with its own receipts and payments.
 * 'COLLEGE' is the Block Grant account (the only one with a budget) and 'HOSTEL' is the first hostel account;
 * every other account has an id of its own.
 */
export type Fund = string;
/** Which office runs an account: the college office (Assistant, Superintendent, Principal) or the hostel (Warden). */
export type Desk = 'COLLEGE' | 'HOSTEL';
export interface Account {
  id: string; desk: Desk; name: string; group: string;
  /** Ledger codes of the account's bank balance and of its opening balance. */
  bank: string; openingCode: string;
  /** What the account is for, in one line. */
  note: string;
}
/** Money moved from one account of a desk to another. Posted at once as a contra entry between the two bank ledgers. */
export interface Transfer {
  id: string; transferNo: string; date: string; from: string; to: string; amount: number; refNo: string;
  description: string; document?: string; history: HistoryEvent[];
}
/** The two groups the government sets Block Grant budget heads in. */
export type HeadGroup = 'Non Salary I' | 'Non Salary II';

export const ROLE_LABEL: Record<Role, string> = {
  ACCOUNTANT: 'Assistant',
  SUPERINTENDENT: 'Superintendent',
  PRINCIPAL: 'Principal',
  WARDEN: 'Warden',
};
export const ROLE_PATH: Record<Role, string> = {
  ACCOUNTANT: '/accountant',
  SUPERINTENDENT: '/superintendent',
  PRINCIPAL: '/principal',
  WARDEN: '/warden',
};
/** Invented demo people. */
export const ROLE_PERSON: Record<Role, string> = {
  ACCOUNTANT: 'S. Karthikeyan',
  SUPERINTENDENT: 'R. Vasanthi',
  PRINCIPAL: 'Dr. M. Elangovan',
  WARDEN: 'P. Arulmozhi',
};

export interface HistoryEvent { at: string; by: Role; action: string; remarks?: string }

export type SanctionStatus = 'Draft' | 'Posted';
/** One instalment of the Block Grant. `quarter` is the instalment number (1st to 4th); the name is historical. */
export interface Sanction {
  id: string; fy: string; quarter: 1 | 2 | 3 | 4; refNo: string; date: string; department: string;
  amount: number; bankAccount: string; document?: string; remarks: string; status: SanctionStatus; history: HistoryEvent[];
}

/** `code` is the government head code as printed, for example '05 03'. */
export interface BudgetHead { id: string; code: string; name: string; group: HeadGroup; subheads: string[] }
export interface BudgetLine { headId: string; amount: number }
export type BudgetStatus = 'Draft' | 'Submitted' | 'Approved' | 'Returned' | 'Rejected';
export interface Budget {
  id: string; refNo: string; fy: string; quarter: 1 | 2 | 3 | 4; title: string; kind: 'Original' | 'Revised';
  sanctionRef: string; lines: BudgetLine[]; remarks: string; status: BudgetStatus; history: HistoryEvent[];
}

/**
 * Re-appropriation: budget moved from one Block Grant head to another by the Principal's note order, as the college
 * does when a head has money left that another head needs. The Superintendent puts up the note; the Principal orders it.
 */
export type ReappropriationStatus = 'Submitted' | 'Approved' | 'Returned' | 'Rejected';
export interface Reappropriation {
  id: string; date: string; fromHeadId: string; toHeadId: string; amount: number; reason: string; document?: string;
  status: ReappropriationStatus; history: HistoryEvent[];
  /** Given when the Principal orders it, e.g. "1329/A1/2026", with the date of the order. */
  noteOrderNo?: string; orderDate?: string;
}

export type BillStatus = 'Draft' | 'Pending Verification' | 'Pending Principal Approval' | 'Approved' | 'Returned' | 'Rejected' | 'Paid';
export interface Payment { date: string; mode: string; ref: string; voucherNo: string }
export interface Bill {
  /** Account it is paid from. A Block Grant payment sits on a budget head; a payment from any other account sits on a payment head (`category`) and has no headId. */
  fund: Fund; category?: string;
  id: string; billNo: string; date: string; fy: string; headId: string; subhead: string; vendor: string; invoiceNo: string;
  description: string; amount: number; tax: number; document?: string; remarks: string; status: BillStatus;
  history: HistoryEvent[]; payment?: Payment;
  /** Set when the payment is made against a purchase order: the vendor and head come from the order, and payments add up to no more than it. */
  purchaseId?: string;
}

export interface Student {
  id: string; roll: string; name: string; dept: string; year: 1 | 2 | 3 | 4; hostel: string; room: string;
  phone: string; joined: string; active: boolean;
}
export interface Collection {
  id: string; receiptNo: string; studentId: string; date: string; amount: number; mode: string; description: string;
  /** Receipt head it was collected under; hostel fees when absent. */
  headId?: string; document?: string;
  /** Hostel account it was received into; the first hostel account when absent. */
  fund?: Fund;
}

/**
 * A kind of money coming in. The desks can add as many as they need; a head can be used on any account of its desk.
 * 'grant' is the government sanction (kept as a Sanction underneath, because budgets are prepared against it),
 * 'fees' is money collected from a hostel student (kept as a Collection, so each student's dues stay known),
 * 'other' is everything else.
 */
export interface ReceiptHead { id: string; desk: Desk; name: string; kind: 'grant' | 'fees' | 'other'; account: string }
export interface Receipt {
  id: string; receiptNo: string; fund: Fund; headId: string; date: string; from: string; amount: number; mode: string;
  refNo: string; description: string; document?: string; status: 'Draft' | 'Posted'; history: HistoryEvent[];
  /** Set when the receipt was booked straight from a bank statement line (bank interest). */
  bankLineId?: string;
}
export type ExpenseStatus = 'Pending Principal Approval' | 'Approved' | 'Returned' | 'Rejected';
export const EXPENSE_CATEGORIES = ['Food and Groceries', 'Vegetables', 'Milk', 'Gas', 'Kitchen Supplies', 'Cleaning Supplies', 'Maintenance', 'Electricity', 'Water', 'Other Expenses'] as const;
export interface HostelExpense {
  /** Hostel account it is paid from. */
  fund: Fund;
  id: string; expNo: string; date: string; category: string; description: string; amount: number; vendor: string;
  document?: string; remarks: string; status: ExpenseStatus; history: HistoryEvent[];
}

export interface Vendor { id: string; name: string; category: string; gstin: string; phone: string; city: string }

export interface PurchaseItem { name: string; qty: number; rate: number }
export interface Bid { vendorId: string; amount: number; technicalScore: number; qualified: boolean }
/** The open tender a purchase goes through once the Principal approves the need. Its bids make the comparative statement. */
export interface PurchaseTender { refNo: string; published: string; deadline: string; scope: string; eligibility: string; bids: Bid[]; recommendedVendorId?: string }
/** What the Principal awarded: the winning bidder, the order value held against the budget head, and the purchase order. */
export interface PurchaseAward { vendorId: string; amount: number; poNo: string; date: string }
/**
 * Every purchase goes through an open tender, so one record carries it from the need to the payment:
 * requisition → need verified and approved → tender published, bids recorded → award verified and approved
 * (purchase order issued, amount held on the head) → goods received → paid through Payments.
 * 'Returned' sends the requisition back to the Assistant; 'Evaluation Returned' sends the bid evaluation back.
 */
export type PurchaseStatus =
  | 'Draft' | 'Need Verification' | 'Need Approval' | 'Returned'
  | 'Ready to Tender' | 'Tender Open' | 'Award Verification' | 'Award Approval' | 'Evaluation Returned'
  | 'Ordered' | 'Received' | 'Rejected';
export interface Purchase {
  id: string; reqNo: string; date: string; headId: string; title: string; justification: string; items: PurchaseItem[];
  tender?: PurchaseTender; award?: PurchaseAward; grnDate?: string; status: PurchaseStatus; history: HistoryEvent[];
}

export interface JournalLine { account: string; debit: number; credit: number }
export type JournalKind = 'Opening' | 'Receipt' | 'Payment' | 'Journal' | 'Contra';
export interface Journal {
  id: string; voucherNo: string; date: string; narration: string; kind: JournalKind; fund: Fund;
  refType: string; refId: string; lines: JournalLine[];
}

/** One line of an imported bank statement. amount > 0 is a credit to the account, < 0 a debit. */
export interface BankLine {
  id: string; fund: Fund; date: string; description: string; amount: number; matchedJournalId?: string; note?: string;
}

export interface DocumentRec {
  id: string; name: string; category: string; fy: string; date: string; linkedTo: string; uploadedBy: Role; roles: Role[];
}

export interface Notification { id: string; at: string; to: Role; title: string; body: string; link: string; read: boolean }
export interface AuditEvent { id: string; at: string; by: Role; action: string; entity: string; entityId: string; detail: string }

export type ScenarioId = 'fresh';

export interface Data {
  fy: string;
  heads: BudgetHead[];
  sanctions: Sanction[];
  budgets: Budget[];
  reappropriations: Reappropriation[];
  bills: Bill[];
  vendors: Vendor[];
  purchases: Purchase[];
  students: Student[];
  collections: Collection[];
  accounts: Account[];
  transfers: Transfer[];
  /** Payment heads for college accounts other than the Block Grant. The Assistant can add more. */
  paymentHeads: string[];
  receiptHeads: ReceiptHead[];
  /** Hostel payment heads. Starts as EXPENSE_CATEGORIES; the Warden can add more. */
  expenseHeads: string[];
  receipts: Receipt[];
  expenses: HostelExpense[];
  journals: Journal[];
  bankLines: BankLine[];
  documents: DocumentRec[];
  notifications: Notification[];
  audit: AuditEvent[];
  seq: number;
}

export type Res = { ok: true; id?: string } | { ok: false; error: string };
