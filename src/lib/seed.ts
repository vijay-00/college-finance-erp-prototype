// Demo data. Every person, vendor, reference number and amount here is invented.
import type { Account, Data, Desk, Fund, HeadGroup, HistoryEvent, JournalKind, JournalLine, PaymentUse, ReceiptUse, Role, ScenarioId, Student } from './types';
import { EXPENSE_CATEGORIES } from './types';
import { addDays } from './format';

/**
 * Chart of accounts, grouped the way the golden rules read them:
 * 1xxx what the college has (each bank account, and advances staff owe back) · 2xxx what it holds for others
 * (one per bank account: '2' + the rest of its bank code) · 3xxx opening balances · 4xxx income · 5xxx expenses.
 * Expense accounts for budget heads are '5' + the head code.
 */
export const ACC = {
  COLLEGE_BANK: '1000',
  HOSTEL_BANK: '1010',
  /** Advances paid to staff and not yet recovered: a personal account of each staff member, kept here as one ledger. */
  ADVANCES: '1900',
  OPENING_COLLEGE: '3000',
  OPENING_HOSTEL: '3010',
  SANCTION: '4000',
  HOSTEL_FEES: '4100',
  BANK_INTEREST: '4200',
  OTHER_RECEIPTS: '4210',
  FEES: '4220',
  CONSULTING: '4230',
  SCHEME_GRANTS: '4250',
  BANK_CHARGES: '5800',
  HOSTEL_EXPENSE: '5900',
  /** Payments from college accounts other than the Block Grant. Split by payment head in the statements. */
  OTHER_PAYMENTS: '5950',
} as const;
/** The Block Grant account and the first hostel account always exist; their ids are fixed. */
export const BLOCK_GRANT: Fund = 'COLLEGE';
export const MAIN_HOSTEL: Fund = 'HOSTEL';
export const expenseAccount = (headCode: string) => '5' + headCode.replace(/\s/g, '');
/** Ledger code of the money a bank account holds for others (deposits, amounts to pass on): '2' + the rest of its bank code. */
export const heldCode = (bank: string) => '2' + bank.slice(1);
export const headId = (code: string) => 'H' + code.replace(/\s/g, '');
/** A Block Grant instalment, as it is called on screen. */
export const INSTALMENT: Record<number, string> = { 1: '1st instalment', 2: '2nd instalment', 3: '3rd instalment', 4: '4th instalment' };

export const L = 100000;
export const ACCOUNT_GROUPS: Record<Desk, string[]> = {
  COLLEGE: ['Government grant', 'Fees', 'Consultancy and funds', 'Deposits', 'Schemes and grants', 'Student activities', 'Office'],
  HOSTEL: ['Hostel'],
};
// id, name, group, what it is for, opening balance (₹). Every figure is invented.
const COLLEGE_ACCOUNTS: [string, string, string, string, number][] = [
  ['A-SPF', 'Special Fees account', 'Fees', 'Special fees collected from students each year', 42.5 * L],
  ['A-DEV', 'Development Charge account', 'Fees', 'Development charges collected from students', 18.4 * L],
  ['A-BER', 'BE (Regular) account', 'Fees', 'Fees of the BE regular course', 96 * L],
  ['A-BEP', 'BE (Part Time) account', 'Fees', 'Fees of the BE part-time course', 5.2 * L],
  ['A-ME', 'ME account', 'Fees', 'Fees of the ME course', 0.9 * L],
  ['A-MCA', 'MCA account', 'Fees', 'Fees of the MCA course', 5.75 * L],
  ['A-BEC', 'BE current account', 'Fees', 'Current account of the BE course', 0],
  ['A-MEC', 'ME current account', 'Fees', 'Current account of the ME course', 0],
  ['A-MCC', 'MCA current account', 'Fees', 'Current account of the MCA course', 0],
  ['A-CTC', 'Consulting and Testing Charges account', 'Consultancy and funds', 'Charges received for consultancy and material testing', 28 * L],
  ['A-DEP', 'Depreciation Fund', 'Consultancy and funds', 'Share of consultancy income kept for replacing equipment', 2.8 * L],
  ['A-MNT', 'Maintenance Fund', 'Consultancy and funds', 'Share of consultancy income kept for maintenance', 2.8 * L],
  ['A-CRP', 'Corpus Fund', 'Consultancy and funds', 'Long-term fund built from interest and consultancy income', 35 * L],
  ['A-SDF', 'Staff Development Fund', 'Consultancy and funds', 'Share of consultancy income kept for staff training', 5.6 * L],
  ['A-CAU', 'Caution Deposit account', 'Deposits', 'Refundable deposits taken from students', 32 * L],
  ['A-EMD', 'EMD account', 'Deposits', 'Earnest money deposits taken from bidders', 3 * L],
  ['A-PD', 'PD account (General)', 'Deposits', 'Personal deposit account of the institution', 46 * L],
  ['A-EDL', 'Education Loan account', 'Deposits', 'Education loan amounts received for students and passed on', 5000],
  ['A-AUE', 'Anna University Examination account', 'Deposits', 'Examination fees collected and remitted to the university', 2.1 * L],
  ['A-SIS', 'Students Insurance Scheme account', 'Deposits', 'Group insurance amounts collected from students', 7.6 * L],
  ['A-SIP', 'Students Insurance (PG) account', 'Deposits', 'Group insurance amounts of PG students', 0],
  ['A-AIC', 'AICTE account', 'Schemes and grants', 'AICTE grant', 7.9 * L],
  ['A-FST', 'FIST account', 'Schemes and grants', 'FIST project grant', 5.8 * L],
  ['A-TNS', 'TNSCST Project account', 'Schemes and grants', 'State science and technology project grant', 1000],
  ['A-INC', 'Intensive Coaching account', 'Schemes and grants', 'Intensive coaching scheme', 11.5 * L],
  ['A-GSQ', '7.5% Government School Quota account', 'Schemes and grants', 'Amounts received for students admitted under the 7.5% quota', 12 * L],
  ['A-INT', 'Internship account', 'Schemes and grants', 'Internship training scheme', 3.1 * L],
  ['A-PGA', 'PG Assistantship account', 'Schemes and grants', 'Assistantship paid to PG students', 3.4 * L],
  ['A-NSS', 'NSS account', 'Student activities', 'National Service Scheme grant', 75000],
  ['A-NSC', 'NSS Corpus Fund', 'Student activities', 'National Service Scheme corpus', 55000],
  ['A-YRC', 'Youth Red Cross account', 'Student activities', 'Youth Red Cross fund', 1 * L],
  ['A-TAM', 'Tamil Mandram account', 'Student activities', 'Competitions for students', 60000],
  ['A-PRC', 'Principal Contingency account', 'Office', 'Small urgent expenses of the office', 1.4 * L],
];
/** Accounts whose money belongs to others: refundable deposits, and amounts collected to be passed on. */
export const HOLDING_ACCOUNTS = ['A-CAU', 'A-EMD', 'A-EDL', 'A-AUE', 'A-SIS', 'A-SIP'];
// The hostel's own accounts. The Warden can rename them, say what each is for, and add more.
const HOSTEL_ACCOUNTS: [string, string, string, number][] = [
  ['H-2', 'Hostel account 2', 'Second hostel account. Rename it and say what it is used for.', 4.2 * L],
  ['H-3', 'Hostel account 3', 'Third hostel account. Rename it and say what it is used for.', 2 * L],
  ['H-4', 'Hostel account 4', 'Fourth hostel account. Rename it and say what it is used for.', 0],
];

/** Receipt heads every demo starts with. The desks add their own on the Receipts page. A head can be used on any account of its desk. */
export const RECEIPT_HEADS: { id: string; desk: Desk; name: string; kind: 'grant' | 'fees' | 'other'; account: string; use?: ReceiptUse }[] = [
  { id: 'RH-GRANT', desk: 'COLLEGE', name: 'Block Grant', kind: 'grant', account: ACC.SANCTION },
  { id: 'RH-INT-C', desk: 'COLLEGE', name: 'Bank interest', kind: 'other', account: ACC.BANK_INTEREST },
  { id: 'RH-FEE-C', desk: 'COLLEGE', name: 'Fees collected', kind: 'other', account: ACC.FEES },
  { id: 'RH-CTC', desk: 'COLLEGE', name: 'Consulting and testing charges', kind: 'other', account: ACC.CONSULTING },
  // money the college holds for others is owed back, so it is credited to the account's held-for-others ledger, not to income
  { id: 'RH-DEP', desk: 'COLLEGE', name: 'Deposits and amounts held', kind: 'other', account: '', use: 'held' },
  { id: 'RH-SCH', desk: 'COLLEGE', name: 'Scheme and project grants', kind: 'other', account: ACC.SCHEME_GRANTS },
  { id: 'RH-OTH', desk: 'COLLEGE', name: 'Other receipts', kind: 'other', account: ACC.OTHER_RECEIPTS },
  // an advance paid back is not income: it clears what the staff member owed
  { id: 'RH-ADV', desk: 'COLLEGE', name: 'Advance recovered', kind: 'other', account: ACC.ADVANCES, use: 'recovery' },
  { id: 'RH-FEES', desk: 'HOSTEL', name: 'Hostel fees', kind: 'fees', account: ACC.HOSTEL_FEES },
  { id: 'RH-INT-H', desk: 'HOSTEL', name: 'Bank interest', kind: 'other', account: ACC.BANK_INTEREST },
];
/**
 * The account groups a built-in receipt head fits, so the receipt form offers only the heads that make sense for the
 * chosen account (fees into a fee account, deposits into a deposit account, and so on). A head not listed here, such as
 * bank interest, other receipts or any head a desk adds, fits every account of its office. An account in a group no
 * listed head names (one the desk added) is offered every head.
 */
export const RECEIPT_HEAD_GROUPS: Record<string, string[]> = {
  'RH-FEE-C': ['Fees'],
  'RH-CTC': ['Consultancy and funds'],
  'RH-DEP': ['Deposits'],
  'RH-SCH': ['Schemes and grants', 'Student activities'],
};
/** Payment heads for college accounts other than the Block Grant (which pays against its budget heads). The Assistant can add more. */
export const COLLEGE_PAYMENT_HEADS = ['Refunds to students', 'Refund of deposits', 'Remittance to university', 'Amounts passed on', 'Remittance to government', 'Scholarships and stipends', 'Honorarium and remuneration', 'Purchases', 'Repairs and maintenance', 'Student activities', 'Insurance premium', 'Advances to staff', 'Other payments'];
/**
 * Payment heads that are not an expense. 'release' pays out money the account holds for others (a deposit refunded,
 * examination fees remitted, insurance or loan amounts passed on); 'advance' lends money to a staff member.
 */
export const PAYMENT_HEAD_USE: Record<string, PaymentUse> = {
  'COLLEGE:Refund of deposits': 'release', 'COLLEGE:Remittance to university': 'release', 'COLLEGE:Amounts passed on': 'release',
  'COLLEGE:Advances to staff': 'advance',
};
/** Names offered when a desk adds a payment head. */
export const PAYMENT_HEAD_SUGGESTIONS = ['Staff wages', 'Repairs', 'Internet and telephone', 'Medical and first aid', 'Furniture and bedding', 'Laundry', 'Pest control', 'Festival and events', 'Refund of caution deposit', 'Advances to staff'];
export const COLLEGE_PAYMENT_HEAD_SUGGESTIONS = ['Travel and conveyance', 'Printing and stationery', 'Training programmes', 'Project expenses', 'Audit fees'];
/** What a suggested head's money is, so choosing the suggestion also sets it. */
export const SUGGESTED_PAYMENT_USE: Record<string, PaymentUse> = { 'Refund of caution deposit': 'release', 'Advances to staff': 'advance' };
export const SUGGESTED_RECEIPT_USE: Record<string, ReceiptUse> = { 'Caution deposit': 'held', 'Advance recovered': 'recovery' };
export const GRANT_HEAD = 'RH-GRANT';
export const HOSTEL_FEES_HEAD = 'RH-FEES';
/** Names offered when a desk adds a receipt head. They can also type their own. */
export const RECEIPT_HEAD_SUGGESTIONS: Record<Desk, string[]> = {
  COLLEGE: ['Tuition fees', 'Examination fees', 'Other government grants', 'Donations', 'Rent and lease', 'Sale of scrap', 'Miscellaneous receipts'],
  HOSTEL: ['Mess charges', 'Caution deposit', 'Guest charges', 'Fines', 'Advance recovered', 'Miscellaneous receipts'],
};

/** The one demo data set: opening balances only. (The mid-year and hostel examples live in fixtures.ts, for the engine tests only.) */
export const SCENARIOS: { id: ScenarioId; label: string; note: string; today: string }[] = [
  { id: 'fresh', label: 'Opening balances only', note: 'Last year\'s balances brought forward in all 38 accounts. No receipt, payment, budget, purchase or tender yet: every desk starts from here.', today: '2026-04-06' },
];

// Block Grant budget heads, as the government sets them: code, name, group, original allocation, revision after the 2nd instalment (₹ lakh)
export const HEAD_DEFS: [string, string, HeadGroup, number, number][] = [
  ['01 03', 'Medical Charges', 'Non Salary I', 1, 0],
  ['01 07', 'Travel Concession', 'Non Salary I', 1, 0],
  ['04 01', 'Tour TA', 'Non Salary I', 5, 0],
  ['04 02', 'Transfer TA', 'Non Salary I', 2, 0],
  ['33 02', 'Remuneration (PPSS)', 'Non Salary I', 92, 0],
  ['33 04', 'Contract Payment (PPSS)', 'Non Salary I', 20, 0],
  ['49 01', 'Festival Advance (FA Debit)', 'Non Salary I', 3, 0],
  ['54', 'Conducted Tours', 'Non Salary I', 1, 0],
  ['59 01', 'Prizes and Awards', 'Non Salary I', 2, 0],
  ['66 01', 'Medicines', 'Non Salary I', 1, 0],
  ['02', 'Wages', 'Non Salary II', 5, 0],
  ['05 01', 'Telephone Charges', 'Non Salary II', 9, 0],
  ['05 02', 'Other Contingencies', 'Non Salary II', 14, 0],
  ['05 03', 'Electricity Charges', 'Non Salary II', 36, 6],
  ['05 04', 'Service Postage', 'Non Salary II', 1, 0],
  ['05 05', 'Furniture', 'Non Salary II', 12, 8],
  ['06 03', 'Water Charges', 'Non Salary II', 4, 0],
  ['13', 'Hospitality', 'Non Salary II', 1, 0],
  ['19 01', 'Machinery and Equipment · Purchase', 'Non Salary II', 40, 0],
  ['19 02', 'Machinery and Equipment · Maintenance', 'Non Salary II', 30, 4],
  ['45 01', 'Petrol, Oil and Lubricants (POL)', 'Non Salary II', 3, 0],
  ['47 01', 'Stores · Purchase', 'Non Salary II', 24, 15],
  ['47 02', 'Stores · Maintenance', 'Non Salary II', 4, 0],
  ['68 01', 'Cost of Books', 'Non Salary II', 21, 0],
  ['76 01', 'Computers and Accessories · Purchase', 'Non Salary II', 28, 12],
  ['76 02', 'Computers and Accessories · Maintenance', 'Non Salary II', 4, 0],
  ['76 03', 'Computers and Accessories · Stationery', 'Non Salary II', 6, 0],
];
export const HEAD_GROUPS: HeadGroup[] = ['Non Salary I', 'Non Salary II'];
/** Budget heads whose payments are advances to staff, recovered later. */
export const ADVANCE_HEADS = ['49 01'];

/** Predefined share of the funds for each standard head (percent). Used only to pre-fill a budget; every figure stays editable. */
export const SUGGESTED_SHARE: Record<string, number> = {
  '01 03': 0.3, '01 07': 0.3, '04 01': 1.5, '04 02': 0.5, '33 02': 26, '33 04': 5, '49 01': 0.8, '54': 0.3, '59 01': 0.5, '66 01': 0.3,
  '02': 1.5, '05 01': 2.5, '05 02': 4, '05 03': 10, '05 04': 0.3, '05 05': 3, '06 03': 1, '13': 0.2, '19 01': 11, '19 02': 8, '45 01': 0.8,
  '47 01': 7, '47 02': 1, '68 01': 6, '76 01': 6, '76 02': 1, '76 03': 1.2,
};
/** Heads a college sometimes adds. Offered as one-click names when adding a head; the name can still be changed. */
export const HEAD_SUGGESTIONS: { name: string; subheads: string[] }[] = [
  { name: 'Motor Vehicles · Maintenance', subheads: ['General'] },
  { name: 'Materials and Supplies', subheads: ['General'] },
  { name: 'Advertisement and Publicity', subheads: ['General'] },
  { name: 'Rent, Rates and Taxes', subheads: ['General'] },
  { name: 'Training', subheads: ['General'] },
  { name: 'Scholarships and Stipends', subheads: ['General'] },
];

const VENDORS: [string, string, string, string, string][] = [
  ['Sri Balaji Scientific Company', 'Laboratory', '33AAFCS4821K1Z6', '0416 224 1180', 'Vellore'],
  ['Kaveri Electricals', 'Electrical', '33AAKFK7710P1ZA', '0416 222 9034', 'Vellore'],
  ['Annai Constructions', 'Civil works', '33ABCFA3319L1Z2', '044 2815 4406', 'Chennai'],
  ['Palar Book House', 'Books', '33AAGFP5562M1Z9', '0416 221 7745', 'Vellore'],
  ['Thendral Furniture Works', 'Furniture', '33AATFT9087Q1Z4', '0416 223 6612', 'Katpadi'],
  ['Nilgiri Computers', 'IT equipment', '33AAECN1147R1Z8', '044 4350 2290', 'Chennai'],
  ['Vaigai Printers', 'Printing', '33AAHFV6654N1Z1', '0416 226 3051', 'Vellore'],
  ['Marutham Sports', 'Sports goods', '33AAMFM2203J1Z7', '0416 224 8870', 'Vellore'],
  ['TANGEDCO', 'Electricity', '33AAACT0000E1Z0', '1912', 'Vellore'],
  ['Vellore Corporation Water Supply', 'Water', '33AAALV0000W1Z3', '0416 222 0578', 'Vellore'],
  ['Pothigai Engineering Services', 'Maintenance', '33AAQFP8841H1Z5', '0416 225 1127', 'Vellore'],
  ['Guest lecturers and contract staff', 'Remuneration', '-', '-', 'Vellore'],
  // a second and third supplier for every kind of goods or service, so quotations can be compared
  ['Vellore Lab Instruments', 'Laboratory', '33AAFCV2190M1Z3', '0416 224 5562', 'Vellore'],
  ['Arcot Scientific Traders', 'Laboratory', '33AAHFA7734K1Z9', '04172 235 118', 'Ranipet'],
  ['Sakthi Power Systems', 'Electrical', '33AAJFS6048R1Z2', '0416 222 7719', 'Vellore'],
  ['Kurinji Builders', 'Civil works', '33ABDFK1127N1Z6', '0416 225 9903', 'Vellore'],
  ['Mullai Book Centre', 'Books', '33AALFM3381P1Z5', '044 2434 6617', 'Chennai'],
  ['Neithal Steel Furniture', 'Furniture', '33AANFN8825L1Z1', '0416 226 4470', 'Vellore'],
  ['Pandian Infotech', 'IT equipment', '33AAPCP4416H1Z8', '0416 224 9981', 'Vellore'],
  ['Chola Systems and Solutions', 'IT equipment', '33AADCC9052J1Z4', '044 4208 3355', 'Chennai'],
  ['Thamirabarani Offset Printers', 'Printing', '33AATFT5519Q1Z7', '0416 223 1846', 'Vellore'],
  ['Champion Sports Emporium', 'Sports goods', '33AAEFC2267G1Z0', '044 2536 7702', 'Chennai'],
  ['Marudham Facility Services', 'Maintenance', '33AAMCM7093F1Z2', '0416 225 6638', 'Vellore'],
];

const FIRST = ['Arun', 'Bharath', 'Charan', 'Dinesh', 'Ezhil', 'Gokul', 'Hari', 'Iniyan', 'Jeeva', 'Karthik', 'Logesh', 'Manoj', 'Naveen', 'Praveen', 'Ragul', 'Sanjay', 'Tamil', 'Udhay', 'Vignesh', 'Yuvan', 'Anitha', 'Bhavani', 'Deepika', 'Gayathri', 'Harini', 'Kavya', 'Meena', 'Nandhini', 'Priya', 'Swetha'];
const LAST = ['Kumar', 'Selvan', 'Raj', 'Murugan', 'Pandian', 'Velu', 'Babu', 'Mani', 'Devi', 'Lakshmi'];
const DEPTS = ['Civil', 'Mechanical', 'EEE', 'ECE', 'CSE'];

export class Builder {
  d: Data = {
    fy: '2026-27', heads: [], sanctions: [], budgets: [], reappropriations: [], bills: [], vendors: [], purchases: [], students: [],
    collections: [], accounts: [], transfers: [], paymentHeads: [...COLLEGE_PAYMENT_HEADS], receiptHeads: RECEIPT_HEADS.map(h => ({ ...h })), expenseHeads: [...EXPENSE_CATEGORIES], paymentHeadUse: { ...PAYMENT_HEAD_USE }, receipts: [], expenses: [], journals: [], bankLines: [], documents: [], notifications: [], audit: [], seq: 0,
  };
  private counters: Record<string, number> = {};
  id(prefix: string) { return `${prefix}-${++this.d.seq}`; }
  num(prefix: string, width = 4) {
    this.counters[prefix] = (this.counters[prefix] ?? 0) + 1;
    return `${prefix}${String(this.counters[prefix]).padStart(width, '0')}`;
  }
  ev(entity: string, entityId: string, list: HistoryEvent[], at: string, by: Role, action: string, remarks?: string) {
    list.push({ at, by, action, remarks });
    this.d.audit.push({ id: this.id('AU'), at, by, action, entity, entityId, detail: remarks ?? '' });
  }
  journal(date: string, kind: JournalKind, fund: Fund, narration: string, refType: string, refId: string, lines: JournalLine[]) {
    const hostel = this.d.accounts.find(a => a.id === fund)?.desk === 'HOSTEL';
    const prefix = kind === 'Opening' ? 'OB-' : kind === 'Contra' ? 'CV-' : kind === 'Receipt' ? (hostel ? 'HR-' : 'RV-') : kind === 'Payment' ? (hostel ? 'HPV-' : 'PV-') : 'JV-';
    const j = { id: this.id('J'), voucherNo: this.num(prefix), date, narration, kind, fund, refType, refId, lines };
    this.d.journals.push(j);
    return j;
  }
  /** Adds a bank account and brings its opening balance into the books: as held for others when the money is theirs. */
  account(a: Account, opening: number) {
    this.d.accounts.push(a);
    if (opening > 0) this.journal('2026-04-01', 'Opening', a.id, `${a.name}: opening balance brought forward from FY 2025-26`, 'Opening', a.id, [
      { account: a.bank, debit: opening, credit: 0 }, { account: a.holds ? heldCode(a.bank) : a.openingCode, debit: 0, credit: opening },
    ]);
  }
  bank(fund: Fund) { return this.d.accounts.find(a => a.id === fund)!.bank; }
  doc(name: string, category: string, date: string, linkedTo: string, uploadedBy: Role, roles: Role[]) {
    this.d.documents.push({ id: this.id('D'), name, category, fy: this.d.fy, date, linkedTo, uploadedBy, roles });
  }
  note(at: string, to: Role, title: string, body: string, link: string, read = false) {
    this.d.notifications.push({ id: this.id('N'), at, to, title, body, link, read });
  }
}

export function base(b: Builder, hostelOpening: number) {
  HEAD_DEFS.forEach(([code, name, group]) => b.d.heads.push({ id: headId(code), code, name, group, subheads: ['General'], ...(ADVANCE_HEADS.includes(code) ? { advance: true } : {}) }));
  VENDORS.forEach(([name, category, gstin, phone, city], i) => b.d.vendors.push({ id: 'V' + (i + 1), name, category, gstin, phone, city }));
  b.account({ id: BLOCK_GRANT, desk: 'COLLEGE', name: 'Block Grant account', group: 'Government grant', bank: ACC.COLLEGE_BANK, openingCode: ACC.OPENING_COLLEGE, note: 'Government Block Grant, received in instalments and spent against the budget heads' }, 5580000);
  COLLEGE_ACCOUNTS.forEach(([id, name, group, note, opening], i) => b.account({ id, desk: 'COLLEGE', name, group, bank: String(1101 + i), openingCode: String(3101 + i), note, ...(HOLDING_ACCOUNTS.includes(id) ? { holds: true } : {}) }, opening));
  // In the ₹800 / ₹300 example every hostel account starts at zero, so the sums are easy to follow.
  b.account({ id: MAIN_HOSTEL, desk: 'HOSTEL', name: 'Hostel account 1', group: 'Hostel', bank: ACC.HOSTEL_BANK, openingCode: ACC.OPENING_HOSTEL, note: 'Main hostel account: student fees and day-to-day payments' }, hostelOpening);
  HOSTEL_ACCOUNTS.forEach(([id, name, note, opening], i) => b.account({ id, desk: 'HOSTEL', name, group: 'Hostel', bank: String(1011 + i), openingCode: String(3011 + i), note }, hostelOpening > 0 ? opening : 0));
  for (let i = 0; i < 30; i++) {
    const girl = i >= 20;
    const s: Student = {
      id: 'ST' + (i + 1), roll: `26${['CE', 'ME', 'EE', 'EC', 'CS'][i % 5]}${String(101 + i)}`, name: `${FIRST[i]} ${LAST[i % LAST.length]}`,
      dept: DEPTS[i % 5], year: ((i % 4) + 1) as 1 | 2 | 3 | 4, hostel: girl ? 'Girls Hostel' : i % 2 ? 'Boys Hostel B' : 'Boys Hostel A',
      room: `${girl ? 'G' : i % 2 ? 'B' : 'A'}-${101 + Math.floor(i / 2)}`, phone: `98${String(40012300 + i * 7919).slice(0, 8)}`,
      joined: addDays('2026-04-02', i % 9), active: true,
    };
    b.d.students.push(s);
  }
}

/** The demo: last year's balances brought forward in every account, and nothing else. Every receipt, payment and budget is the desks' to make. */
function openingOnly(b: Builder) {
  base(b, 660000);
}

export function buildScenario(_id: ScenarioId = 'fresh'): Data {
  const b = new Builder();
  openingOnly(b);
  return b.d;
}
