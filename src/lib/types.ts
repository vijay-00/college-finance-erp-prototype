export type Role = 'ACCOUNTANT' | 'SUPERINTENDENT' | 'PRINCIPAL' | 'WARDEN';
export type Fund = 'COLLEGE' | 'HOSTEL';

export const ROLE_LABEL: Record<Role, string> = {
  ACCOUNTANT: 'Accountant',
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
export interface Sanction {
  id: string; fy: string; quarter: 1 | 2 | 3 | 4; refNo: string; date: string; department: string;
  amount: number; bankAccount: string; document?: string; remarks: string; status: SanctionStatus; history: HistoryEvent[];
}

export interface BudgetHead { id: string; code: string; name: string; subheads: string[] }
export interface BudgetLine { headId: string; amount: number }
export type BudgetStatus = 'Draft' | 'Submitted' | 'Approved' | 'Returned' | 'Rejected';
export interface Budget {
  id: string; refNo: string; fy: string; quarter: 1 | 2 | 3 | 4; title: string; kind: 'Original' | 'Revised';
  sanctionRef: string; lines: BudgetLine[]; remarks: string; status: BudgetStatus; history: HistoryEvent[];
}

export type BillStatus = 'Draft' | 'Pending Verification' | 'Pending Principal Approval' | 'Approved' | 'Returned' | 'Rejected' | 'Paid';
export interface Payment { date: string; mode: string; ref: string; voucherNo: string }
export interface Bill {
  id: string; billNo: string; date: string; fy: string; headId: string; subhead: string; vendor: string; invoiceNo: string;
  description: string; amount: number; tax: number; document?: string; remarks: string; status: BillStatus;
  history: HistoryEvent[]; payment?: Payment;
}

export interface Student {
  id: string; roll: string; name: string; dept: string; year: 1 | 2 | 3 | 4; hostel: string; room: string;
  phone: string; joined: string; active: boolean;
}
export interface Collection {
  id: string; receiptNo: string; studentId: string; date: string; amount: number; mode: string; description: string;
  /** Receipt head it was collected under; hostel fees when absent. */
  headId?: string; document?: string;
}

/**
 * A kind of money coming in. The desks can add as many as they need.
 * 'grant' is the government sanction (kept as a Sanction underneath, because budgets are prepared against it),
 * 'fees' is money collected from a hostel student (kept as a Collection, so each student's dues stay known),
 * 'other' is everything else.
 */
export interface ReceiptHead { id: string; fund: Fund; name: string; kind: 'grant' | 'fees' | 'other'; account: string }
export interface Receipt {
  id: string; receiptNo: string; fund: Fund; headId: string; date: string; from: string; amount: number; mode: string;
  refNo: string; description: string; document?: string; status: 'Draft' | 'Posted'; history: HistoryEvent[];
  /** Set when the receipt was booked straight from a bank statement line (bank interest). */
  bankLineId?: string;
}
export type ExpenseStatus = 'Pending Principal Approval' | 'Approved' | 'Returned' | 'Rejected';
export const EXPENSE_CATEGORIES = ['Food and Groceries', 'Vegetables', 'Milk', 'Gas', 'Kitchen Supplies', 'Cleaning Supplies', 'Maintenance', 'Electricity', 'Water', 'Other Expenses'] as const;
export interface HostelExpense {
  id: string; expNo: string; date: string; category: string; description: string; amount: number; vendor: string;
  document?: string; remarks: string; status: ExpenseStatus; history: HistoryEvent[];
}

export interface Vendor { id: string; name: string; category: string; gstin: string; phone: string; city: string }

export interface PurchaseItem { name: string; qty: number; rate: number }
export interface Quotation { vendorId: string; amount: number; deliveryDays: number }
export type PurchaseStatus = 'Draft' | 'Pending Verification' | 'Pending Principal Approval' | 'Approved' | 'Returned' | 'Rejected' | 'Ordered' | 'Received';
export interface Purchase {
  id: string; reqNo: string; date: string; headId: string; title: string; justification: string; items: PurchaseItem[];
  quotations: Quotation[]; selectedVendorId?: string; poNo?: string; grnDate?: string; status: PurchaseStatus; history: HistoryEvent[];
}

export interface Bid { vendorId: string; amount: number; technicalScore: number; qualified: boolean }
export type TenderStatus = 'Draft' | 'Published' | 'Under Evaluation' | 'Pending Verification' | 'Pending Principal Approval' | 'Awarded' | 'Returned' | 'Rejected';
export interface Tender {
  id: string; refNo: string; title: string; description: string; headId: string; estimate: number; published: string;
  deadline: string; eligibility: string; bids: Bid[]; recommendedVendorId?: string; awardedVendorId?: string; poNo?: string;
  status: TenderStatus; history: HistoryEvent[];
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

export type ScenarioId = 'loaded' | 'fresh' | 'hostel';

export interface Data {
  fy: string;
  heads: BudgetHead[];
  sanctions: Sanction[];
  budgets: Budget[];
  bills: Bill[];
  vendors: Vendor[];
  purchases: Purchase[];
  tenders: Tender[];
  students: Student[];
  collections: Collection[];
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
