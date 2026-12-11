// Demo data. Every person, vendor, reference number and amount here is invented.
import type { Account, Bill, BillStatus, Data, Desk, Fund, HeadGroup, HistoryEvent, JournalKind, JournalLine, Role, ScenarioId, Student } from './types';
import { EXPENSE_CATEGORIES } from './types';
import { addDays } from './format';

/** Chart of accounts. Each bank account has its own ledger code (see Account.bank). Expense accounts for budget heads are '5' + the head code. */
export const ACC = {
  COLLEGE_BANK: '1000',
  HOSTEL_BANK: '1010',
  OPENING_COLLEGE: '3000',
  OPENING_HOSTEL: '3010',
  SANCTION: '4000',
  HOSTEL_FEES: '4100',
  BANK_INTEREST: '4200',
  OTHER_RECEIPTS: '4210',
  FEES: '4220',
  CONSULTING: '4230',
  DEPOSITS: '4240',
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
export const headId = (code: string) => 'H' + code.replace(/\s/g, '');
/** A Block Grant instalment, as it is called on screen. */
export const INSTALMENT: Record<number, string> = { 1: '1st instalment', 2: '2nd instalment', 3: '3rd instalment', 4: '4th instalment' };

const L = 100000;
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
// The hostel's own accounts. The Warden can rename them, say what each is for, and add more.
const HOSTEL_ACCOUNTS: [string, string, string, number][] = [
  ['H-2', 'Hostel account 2', 'Second hostel account. Rename it and say what it is used for.', 4.2 * L],
  ['H-3', 'Hostel account 3', 'Third hostel account. Rename it and say what it is used for.', 2 * L],
  ['H-4', 'Hostel account 4', 'Fourth hostel account. Rename it and say what it is used for.', 0],
];

/** Receipt heads every demo starts with. The desks add their own on the Receipts page. A head can be used on any account of its desk. */
export const RECEIPT_HEADS: { id: string; desk: Desk; name: string; kind: 'grant' | 'fees' | 'other'; account: string }[] = [
  { id: 'RH-GRANT', desk: 'COLLEGE', name: 'Block Grant', kind: 'grant', account: ACC.SANCTION },
  { id: 'RH-INT-C', desk: 'COLLEGE', name: 'Bank interest', kind: 'other', account: ACC.BANK_INTEREST },
  { id: 'RH-FEE-C', desk: 'COLLEGE', name: 'Fees collected', kind: 'other', account: ACC.FEES },
  { id: 'RH-CTC', desk: 'COLLEGE', name: 'Consulting and testing charges', kind: 'other', account: ACC.CONSULTING },
  { id: 'RH-DEP', desk: 'COLLEGE', name: 'Deposits received', kind: 'other', account: ACC.DEPOSITS },
  { id: 'RH-SCH', desk: 'COLLEGE', name: 'Scheme and project grants', kind: 'other', account: ACC.SCHEME_GRANTS },
  { id: 'RH-OTH', desk: 'COLLEGE', name: 'Other receipts', kind: 'other', account: ACC.OTHER_RECEIPTS },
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
export const COLLEGE_PAYMENT_HEADS = ['Refunds to students', 'Refund of deposits', 'Remittance to university', 'Remittance to government', 'Scholarships and stipends', 'Honorarium and remuneration', 'Purchases', 'Repairs and maintenance', 'Student activities', 'Insurance premium', 'Other payments'];
/** Names offered when a desk adds a payment head. */
export const PAYMENT_HEAD_SUGGESTIONS = ['Staff wages', 'Repairs', 'Internet and telephone', 'Medical and first aid', 'Furniture and bedding', 'Laundry', 'Pest control', 'Festival and events'];
export const COLLEGE_PAYMENT_HEAD_SUGGESTIONS = ['Travel and conveyance', 'Printing and stationery', 'Training programmes', 'Project expenses', 'Audit fees', 'Advances to staff'];
export const GRANT_HEAD = 'RH-GRANT';
export const HOSTEL_FEES_HEAD = 'RH-FEES';
/** Names offered when a desk adds a receipt head. They can also type their own. */
export const RECEIPT_HEAD_SUGGESTIONS: Record<Desk, string[]> = {
  COLLEGE: ['Tuition fees', 'Examination fees', 'Other government grants', 'Donations', 'Rent and lease', 'Sale of scrap', 'Miscellaneous receipts'],
  HOSTEL: ['Mess charges', 'Caution deposit', 'Guest charges', 'Fines', 'Miscellaneous receipts'],
};

export const SCENARIOS: { id: ScenarioId; label: string; note: string; today: string }[] = [
  { id: 'fresh', label: 'Fresh start', note: 'Opening balances of every account and the first Block Grant instalment only. Everything else is zero until a desk does it.', today: '2026-04-06' },
  { id: 'loaded', label: 'Loaded mid-year', note: 'A busy college in December: three Block Grant instalments received, payments at every stage, fees, deposits and transfers in the other accounts, hostel receipts and payments.', today: '2026-12-07' },
  { id: 'hostel', label: 'Hostel ₹800 / ₹300 example', note: 'One student has paid ₹800 and the Warden has submitted a ₹300 food payment for approval.', today: '2026-04-06' },
];

// Block Grant budget heads, as the government sets them: code, name, group, original allocation, revision after the 2nd instalment (₹ lakh)
const HEAD_DEFS: [string, string, HeadGroup, number, number][] = [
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

class Builder {
  d: Data = {
    fy: '2026-27', heads: [], sanctions: [], budgets: [], reappropriations: [], bills: [], vendors: [], purchases: [], tenders: [], students: [],
    collections: [], accounts: [], transfers: [], paymentHeads: [...COLLEGE_PAYMENT_HEADS], receiptHeads: RECEIPT_HEADS.map(h => ({ ...h })), expenseHeads: [...EXPENSE_CATEGORIES], receipts: [], expenses: [], journals: [], bankLines: [], documents: [], notifications: [], audit: [], seq: 0,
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
  /** Adds a bank account and brings its opening balance into the books. */
  account(a: Account, opening: number) {
    this.d.accounts.push(a);
    if (opening > 0) this.journal('2026-04-01', 'Opening', a.id, `${a.name}: opening balance brought forward from FY 2025-26`, 'Opening', a.id, [
      { account: a.bank, debit: opening, credit: 0 }, { account: a.openingCode, debit: 0, credit: opening },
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

function base(b: Builder, hostelOpening: number) {
  HEAD_DEFS.forEach(([code, name, group]) => b.d.heads.push({ id: headId(code), code, name, group, subheads: ['General'] }));
  VENDORS.forEach(([name, category, gstin, phone, city], i) => b.d.vendors.push({ id: 'V' + (i + 1), name, category, gstin, phone, city }));
  b.account({ id: BLOCK_GRANT, desk: 'COLLEGE', name: 'Block Grant account', group: 'Government grant', bank: ACC.COLLEGE_BANK, openingCode: ACC.OPENING_COLLEGE, note: 'Government Block Grant, received in instalments and spent against the budget heads' }, 5580000);
  COLLEGE_ACCOUNTS.forEach(([id, name, group, note, opening], i) => b.account({ id, desk: 'COLLEGE', name, group, bank: String(1101 + i), openingCode: String(3101 + i), note }, opening));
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

function paidBill(b: Builder, date: string, headCode: string, subhead: string, vendor: string, description: string, amount: number) {
  const id = b.id('B');
  const billNo = b.num('TPG/P/26-27/');
  const history: HistoryEvent[] = [];
  const bill: Bill = {
    fund: BLOCK_GRANT, id, billNo, date, fy: '2026-27', headId: headId(headCode), subhead, vendor, invoiceNo: `INV-${1000 + b.d.bills.length * 7}`, description,
    amount, tax: Math.round(amount * 0.18 / 1.18), document: `${billNo.replace(/\//g, '-')}.pdf`, remarks: '', status: 'Paid', history,
  };
  b.ev('Payment', id, history, date, 'ACCOUNTANT', 'Created and submitted for verification');
  b.ev('Payment', id, history, addDays(date, 1), 'SUPERINTENDENT', 'Verified and forwarded to Principal', 'Head, amount and documents checked.');
  b.ev('Payment', id, history, addDays(date, 3), 'PRINCIPAL', 'Approved');
  const payDate = addDays(date, 5);
  const j = b.journal(payDate, 'Payment', 'COLLEGE', `${billNo} · ${vendor} · ${description}`, 'Payment', id, [
    { account: expenseAccount(headCode), debit: amount, credit: 0 }, { account: ACC.COLLEGE_BANK, debit: 0, credit: amount },
  ]);
  bill.payment = { date: payDate, mode: 'Cheque', ref: String(280100 + b.d.bills.length), voucherNo: j.voucherNo };
  b.ev('Payment', id, history, payDate, 'ACCOUNTANT', 'Payment processed and posted', `Voucher ${j.voucherNo}`);
  b.d.bills.push(bill);
}

function pipelineBill(b: Builder, date: string, headCode: string, subhead: string, vendor: string, description: string, amount: number, status: BillStatus, remarks = '') {
  const id = b.id('B');
  const billNo = b.num('TPG/P/26-27/');
  const history: HistoryEvent[] = [];
  b.ev('Payment', id, history, date, 'ACCOUNTANT', status === 'Draft' ? 'Draft saved' : 'Created and submitted for verification');
  if (status === 'Pending Principal Approval' || status === 'Approved') b.ev('Payment', id, history, addDays(date, 1), 'SUPERINTENDENT', 'Verified and forwarded to Principal', 'Checked against budget head and invoice.');
  if (status === 'Approved') b.ev('Payment', id, history, addDays(date, 2), 'PRINCIPAL', 'Approved');
  if (status === 'Returned') b.ev('Payment', id, history, addDays(date, 1), 'SUPERINTENDENT', 'Returned for correction', remarks);
  if (status === 'Rejected') b.ev('Payment', id, history, addDays(date, 2), 'PRINCIPAL', 'Rejected', remarks);
  b.d.bills.push({
    fund: BLOCK_GRANT, id, billNo, date, fy: '2026-27', headId: headId(headCode), subhead, vendor, invoiceNo: `INV-${1000 + b.d.bills.length * 7}`, description,
    amount, tax: Math.round(amount * 0.18 / 1.18), document: status === 'Draft' ? undefined : `${billNo.replace(/\//g, '-')}.pdf`, remarks: '', status, history,
  });
}

/** A receipt already recorded in one of the other college accounts. */
function otherReceipt(b: Builder, date: string, fund: Fund, head: string, from: string, amount: number, description: string) {
  const id = b.id('RC');
  const receiptNo = b.num('RC/26-27/');
  const h = b.d.receiptHeads.find(x => x.id === head)!;
  const history: HistoryEvent[] = [];
  b.ev('Receipt', id, history, date, 'ACCOUNTANT', 'Receipt recorded and posted');
  b.d.receipts.push({ id, receiptNo, fund, headId: head, date, from, amount, mode: 'Bank transfer', refNo: `UTR${date.replace(/-/g, '').slice(2)}${String(b.d.receipts.length + 11).padStart(3, '0')}`, description, document: `${receiptNo.replace(/\//g, '-')}.pdf`, status: 'Posted', history });
  b.journal(date, 'Receipt', fund, `${receiptNo} · ${h.name} · ${from}`, 'Receipt', id, [{ account: b.bank(fund), debit: amount, credit: 0 }, { account: h.account, debit: 0, credit: amount }]);
}
/** A payment from one of the other college accounts. It follows the same desks as a Block Grant payment, but sits on a payment head, not a budget head. */
function otherBill(b: Builder, date: string, fund: Fund, category: string, vendor: string, description: string, amount: number, status: BillStatus = 'Paid') {
  const id = b.id('B');
  const billNo = b.num('TPG/P/26-27/');
  const history: HistoryEvent[] = [];
  b.ev('Payment', id, history, date, 'ACCOUNTANT', status === 'Draft' ? 'Draft saved' : 'Created and submitted for verification');
  const bill: Bill = { fund, category, id, billNo, date, fy: '2026-27', headId: '', subhead: '', vendor, invoiceNo: '', description, amount, tax: 0, document: status === 'Draft' ? undefined : `${billNo.replace(/\//g, '-')}.pdf`, remarks: '', status, history };
  if (status === 'Paid') {
    b.ev('Payment', id, history, addDays(date, 1), 'SUPERINTENDENT', 'Verified and forwarded to Principal', 'Account, amount and documents checked.');
    b.ev('Payment', id, history, addDays(date, 2), 'PRINCIPAL', 'Approved');
    const payDate = addDays(date, 3);
    const j = b.journal(payDate, 'Payment', fund, `${billNo} · ${vendor} · ${description}`, 'Payment', id, [{ account: ACC.OTHER_PAYMENTS, debit: amount, credit: 0 }, { account: b.bank(fund), debit: 0, credit: amount }]);
    bill.payment = { date: payDate, mode: 'Cheque', ref: String(280100 + b.d.bills.length), voucherNo: j.voucherNo };
    b.ev('Payment', id, history, payDate, 'ACCOUNTANT', 'Payment processed and posted', `Voucher ${j.voucherNo}`);
  }
  b.d.bills.push(bill);
}
function transfer(b: Builder, date: string, from: Fund, to: Fund, amount: number, description: string, by: Role = 'ACCOUNTANT') {
  const id = b.id('TR');
  const transferNo = b.num('TR/26-27/');
  const history: HistoryEvent[] = [];
  b.ev('Transfer', id, history, date, by, 'Transfer recorded and posted');
  b.d.transfers.push({ id, transferNo, date, from, to, amount, refNo: `TRF${date.replace(/-/g, '').slice(2)}`, description, history });
  b.journal(date, 'Contra', from, `${transferNo} · ${description}`, 'Transfer', id, [{ account: b.bank(to), debit: amount, credit: 0 }, { account: b.bank(from), debit: 0, credit: amount }]);
}

/**
 * Savings bank interest, as the college books it every quarter (around the 25th of June, September and December):
 * a receipt under the "Bank interest" head of every account that holds money. Worked out on the balance in the
 * cash book on that day, at about 3.5% a year.
 */
function quarterlyInterest(b: Builder, date: string) {
  const d = b.d;
  for (const a of d.accounts) {
    const bal = d.journals.filter(j => j.date <= date).reduce((s, j) => s + j.lines.filter(l => l.account === a.bank).reduce((x, l) => x + l.debit - l.credit, 0), 0);
    const amount = Math.round(bal * 0.035 / 4);
    if (amount <= 0) continue;
    const head = d.receiptHeads.find(h => h.desk === a.desk && h.account === ACC.BANK_INTEREST)!;
    const hostel = a.desk === 'HOSTEL';
    const id = b.id('RC');
    const receiptNo = b.num(hostel ? 'HR/26-27/' : 'RC/26-27/');
    const history: HistoryEvent[] = [];
    b.ev('Receipt', id, history, date, hostel ? 'WARDEN' : 'ACCOUNTANT', 'Booked from the bank statement', `Savings bank interest ${amount}`);
    d.receipts.push({ id, receiptNo, fund: a.id, headId: head.id, date, from: 'Bank', amount, mode: 'Bank credit', refNo: `SB INT ${date.slice(5, 7)}/${date.slice(0, 4)}`, description: 'Savings bank interest for the quarter', status: 'Posted', history });
    b.journal(date, 'Receipt', a.id, `${receiptNo} · Bank interest · Savings bank interest for the quarter`, 'Receipt', id, [{ account: a.bank, debit: amount, credit: 0 }, { account: head.account, debit: 0, credit: amount }]);
  }
  d.journals.sort((x, y) => x.date.localeCompare(y.date));
}

function loaded(b: Builder) {
  base(b, 660000);
  const d = b.d;

  // --- Block Grant: three instalments received so far ---
  [['2026-04-10', 1, 'HE/TE/2026/BG1/0412'], ['2026-07-08', 2, 'HE/TE/2026/BG2/0733'], ['2026-10-09', 3, 'HE/TE/2026/BG3/1058']].forEach(([date, q, refNo]) => {
    const id = b.id('S');
    const history: HistoryEvent[] = [];
    b.ev('Sanction', id, history, date as string, 'ACCOUNTANT', 'Block Grant instalment recorded and posted');
    d.sanctions.push({ id, fy: '2026-27', quarter: q as 1 | 2 | 3, refNo: refNo as string, date: date as string, department: 'Higher Education Department', amount: 12000000, bankAccount: 'Block Grant account', document: `Block-Grant-order-instalment-${q}.pdf`, remarks: `${INSTALMENT[q as number]} of the Block Grant for FY 2026-27.`, status: 'Posted', history });
    b.journal(date as string, 'Receipt', BLOCK_GRANT, `Block Grant ${INSTALMENT[q as number]} · ${refNo}`, 'Sanction', id, [
      { account: ACC.COLLEGE_BANK, debit: 12000000, credit: 0 }, { account: ACC.SANCTION, debit: 0, credit: 12000000 },
    ]);
    b.doc(`Block-Grant-order-instalment-${q}.pdf`, 'Government Sanction Orders', date as string, refNo as string, 'ACCOUNTANT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']);
  });

  // --- budgets: original (approved), revision after the 2nd instalment (approved), revision after the 3rd (waiting for the Principal) ---
  const mkBudget = (date: string, q: 1 | 2 | 3, title: string, kind: 'Original' | 'Revised', lines: [string, number][], status: 'Approved' | 'Submitted') => {
    const id = b.id('BG');
    const history: HistoryEvent[] = [];
    b.ev('Budget', id, history, date, 'SUPERINTENDENT', 'Budget prepared and submitted for approval');
    if (status === 'Approved') b.ev('Budget', id, history, addDays(date, 3), 'PRINCIPAL', 'Approved', 'Allocations are in order.');
    d.budgets.push({ id, refNo: b.num('TPG/BUD/26-27/', 2), fy: '2026-27', quarter: q, title, kind, sanctionRef: d.sanctions[q - 1].refNo, lines: lines.map(([code, lakh]) => ({ headId: headId(code), amount: lakh * L })), remarks: '', status, history });
    b.doc(`${title.replace(/ /g, '-')}.pdf`, 'Budget Documents', date, title, 'SUPERINTENDENT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']);
  };
  mkBudget('2026-04-14', 1, 'Annual budget FY 2026-27', 'Original', HEAD_DEFS.map(h => [h[0], h[3]] as [string, number]), 'Approved');
  mkBudget('2026-07-13', 2, 'Revised budget after the 2nd instalment', 'Revised', HEAD_DEFS.filter(h => h[4] > 0).map(h => [h[0], h[4]] as [string, number]), 'Approved');
  // budget moved between heads by the Principal's note order: one ordered in July, one note waiting now
  const reapp = (date: string, from: string, to: string, amount: number, reason: string, ordered?: { on: string; no: string }) => {
    const id = b.id('RA');
    const history: HistoryEvent[] = [];
    b.ev('Re-appropriation', id, history, date, 'SUPERINTENDENT', 'Note put up to the Principal', `₹${amount.toLocaleString('en-IN')} from ${d.heads.find(h => h.id === headId(from))?.name} to ${d.heads.find(h => h.id === headId(to))?.name}`);
    if (ordered) b.ev('Re-appropriation', id, history, ordered.on, 'PRINCIPAL', `Ordered by note order No. ${ordered.no}`);
    d.reappropriations.push({ id, date, fromHeadId: headId(from), toHeadId: headId(to), amount, reason, document: `Note-file-${id}.pdf`, status: ordered ? 'Approved' : 'Submitted', history, noteOrderNo: ordered?.no, orderDate: ordered?.on });
  };
  reapp('2026-07-08', '02', '33 04', 300000, 'Daily-wage work is now done under the contract. The balance under Wages is needed for contract payments.', { on: '2026-07-09', no: '1329/A1/2026' });
  reapp('2026-08-13', '45 01', '19 01', 70000, 'No vehicle running costs this year. The balance is needed for the purchase of lab equipment.', { on: '2026-08-14', no: '1330/A1/2026' });
  reapp('2026-12-05', '05 05', '19 02', 150000, 'Furniture needs are met for the year. The generator and workshop machines need more maintenance than budgeted.');
  mkBudget('2026-12-06', 3, 'Revised budget after the 3rd instalment', 'Revised', [['19 01', 6], ['68 01', 3.5], ['47 01', 9]], 'Submitted');

  // --- paid Block Grant payments (posted to the ledger) ---
  const monthStart = ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  const monthName = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November'];
  const G = 'General';
  const oneOff: [string, string, string, string, string, number][] = [
    ['2026-04-22', '19 01', G, 'Sri Balaji Scientific Company', 'Digital storage oscilloscopes, 8 nos', 1240000],
    ['2026-05-19', '19 01', G, 'Sri Balaji Scientific Company', 'Universal testing machine for the strength of materials lab', 1420000],
    ['2026-07-27', '76 01', G, 'Nilgiri Computers', 'CAD lab workstations, 10 nos', 860000],
    ['2026-08-21', '76 01', G, 'Nilgiri Computers', 'Computer centre network switches and cabling', 1100000],
    ['2026-06-11', '47 01', G, 'Sri Balaji Scientific Company', 'Chemistry lab consumables, first semester', 980000],
    ['2026-11-04', '47 01', G, 'Sri Balaji Scientific Company', 'Physics lab consumables, second semester', 750000],
    ['2026-10-28', '47 01', G, 'Pothigai Engineering Services', 'Workshop raw materials and cutting tools', 820000],
    ['2026-08-12', '47 01', G, 'Marutham Sports', 'Cricket and volleyball kits for the sports store', 170000],
    ['2026-09-15', '19 02', G, 'Pothigai Engineering Services', 'Annual calibration of testing machines', 730000],
    ['2026-05-06', '19 02', G, 'Kaveri Electricals', 'Rewiring of electrical machines lab', 640000],
    ['2026-07-02', '19 02', G, 'Pothigai Engineering Services', 'Lathe and milling machine overhaul', 580000],
    ['2026-11-10', '19 02', G, 'Kaveri Electricals', 'UPS battery bank replacement', 690000],
    ['2026-06-25', '68 01', G, 'Palar Book House', 'Reference books for all departments', 930000],
    ['2026-10-06', '68 01', G, 'Palar Book House', 'E-journal subscription for 2026-27', 720000],
    ['2026-05-12', '05 01', G, 'Nilgiri Computers', 'Leased line and telephone charges, first half year', 410000],
    ['2026-11-12', '05 01', G, 'Nilgiri Computers', 'Leased line and telephone charges, second half year', 440000],
    ['2026-07-16', '04 01', G, 'Teaching staff (TA claims)', 'Tour TA claims for the admission season', 360000],
    ['2026-09-03', '05 02', G, 'Pothigai Engineering Services', 'Overhead tank cleaning and pipeline repair', 710000],
    ['2026-09-22', '05 02', G, 'Vaigai Printers', 'Convocation arrangements', 520000],
    ['2026-08-05', '05 05', G, 'Thendral Furniture Works', 'Dual desks for first-year classrooms, 120 nos', 960000],
    ['2026-05-27', '76 03', G, 'Vaigai Printers', 'Printing of end-semester question papers', 230000],
    ['2026-11-17', '76 03', G, 'Vaigai Printers', 'Examination stationery and answer booklets', 190000],
    ['2026-06-04', '76 03', G, 'Vaigai Printers', 'Office stationery, first half year', 52000],
    ['2026-10-20', '76 03', G, 'Vaigai Printers', 'Registers and forms printing', 38000],
    ['2026-10-14', '59 01', G, 'Marutham Sports', 'Inter-college tournament prizes and medals', 120000],
  ];
  monthStart.forEach((m, i) => {
    oneOff.push([`${m}-24`, '33 02', G, 'Guest lecturers and contract staff', `Remuneration for ${monthName[i]} 2026`, 1100000]);
    oneOff.push([`${m}-18`, '05 03', G, 'TANGEDCO', `Electricity charges for ${monthName[i]} 2026`, 360000]);
    oneOff.push([`${m}-20`, '06 03', G, 'Vellore Corporation Water Supply', `Water charges for ${monthName[i]} 2026`, 30000]);
  });
  oneOff.sort((x, y) => x[0].localeCompare(y[0])).forEach(o => paidBill(b, ...o));

  // --- Block Grant payments still moving through the workflow ---
  pipelineBill(b, '2026-12-02', '19 02', G, 'Pothigai Engineering Services', 'Generator overhaul and servicing', 386000, 'Approved');
  pipelineBill(b, '2026-12-03', '06 03', G, 'Vellore Corporation Water Supply', 'Tanker water supply for November 2026', 31200, 'Approved');
  pipelineBill(b, '2026-12-04', '19 02', G, 'Sri Balaji Scientific Company', 'Universal testing machine load cell replacement', 184500, 'Pending Principal Approval');
  pipelineBill(b, '2026-12-04', '05 05', G, 'Thendral Furniture Works', 'Office chairs and filing cabinets', 245000, 'Pending Principal Approval');
  pipelineBill(b, '2026-12-05', '76 03', G, 'Vaigai Printers', 'Model examination answer booklets', 58000, 'Pending Principal Approval');
  pipelineBill(b, '2026-12-05', '05 02', G, 'Vaigai Printers', 'Annual day invitations and banners', 42600, 'Pending Principal Approval');
  pipelineBill(b, '2026-12-05', '05 03', G, 'TANGEDCO', 'Electricity charges for December 2026 (advance demand)', 364300, 'Pending Verification');
  pipelineBill(b, '2026-12-06', '68 01', G, 'Palar Book House', 'Text books for book bank scheme', 320000, 'Pending Verification');
  pipelineBill(b, '2026-12-06', '19 02', G, 'Pothigai Engineering Services', 'Workshop compressor servicing', 76800, 'Pending Verification');
  pipelineBill(b, '2026-12-01', '59 01', G, 'Marutham Sports', 'Sports day trophies and medals', 64000, 'Returned', 'Quotation comparison is missing. Attach and resubmit.');
  pipelineBill(b, '2026-11-26', '54', G, 'Vaigai Printers', 'Staff picnic transport', 95000, 'Rejected', 'Not an admissible expense under this head.');
  pipelineBill(b, '2026-12-07', '76 03', G, 'Vaigai Printers', 'Printer cartridges and paper', 12400, 'Draft');
  pipelineBill(b, '2026-12-07', '47 01', G, 'Marutham Sports', 'Table tennis tables, 2 nos', 38000, 'Draft');

  // --- the other college accounts: fees, consultancy, deposits and schemes ---
  otherReceipt(b, '2026-04-20', 'A-SPF', 'RH-FEE-C', 'Students, all years', 2460000, 'Special fees for 2026-27');
  otherReceipt(b, '2026-10-12', 'A-SPF', 'RH-FEE-C', 'Students admitted in the second round', 340000, 'Special fees, second round admissions');
  otherReceipt(b, '2026-04-20', 'A-DEV', 'RH-FEE-C', 'Students, all years', 1720000, 'Development charges for 2026-27');
  otherReceipt(b, '2026-07-28', 'A-BER', 'RH-FEE-C', 'BE students', 860000, 'Tuition fees, early payments');
  otherReceipt(b, '2026-08-18', 'A-BER', 'RH-FEE-C', 'BE students', 7600000, 'Tuition fees for 2026-27');
  otherReceipt(b, '2026-09-10', 'A-BER', 'RH-FEE-C', 'BE students', 1500000, 'Tuition fees, lateral entry and late payments');
  otherReceipt(b, '2026-10-05', 'A-BEP', 'RH-FEE-C', 'BE part-time students', 54000, 'Fees for the semester');
  otherReceipt(b, '2026-08-20', 'A-ME', 'RH-FEE-C', 'ME students', 69000, 'Fees for 2026-27');
  otherReceipt(b, '2026-08-22', 'A-MCA', 'RH-FEE-C', 'MCA students', 420000, 'Fees for 2026-27');
  [520000, 210000, 1480000, 420000, 550000, 610000, 910000, 1250000].forEach((amount, i) =>
    otherReceipt(b, `${monthStart[i]}-26`, 'A-CTC', 'RH-CTC', 'Consultancy and testing clients', amount, `Consultancy and material testing charges, ${monthName[i]} 2026`));
  otherReceipt(b, '2026-04-25', 'A-CAU', 'RH-DEP', 'First-year students', 480000, 'Caution deposits of the new batch');
  otherReceipt(b, '2026-09-12', 'A-EMD', 'RH-DEP', 'Sri Balaji Scientific Company', 50000, 'Earnest money deposit for a tender');
  otherReceipt(b, '2026-11-05', 'A-EMD', 'RH-DEP', 'Vellore Lab Instruments', 80000, 'Earnest money deposit for a tender');
  otherReceipt(b, '2026-05-12', 'A-AUE', 'RH-DEP', 'Students', 3100000, 'Examination fees collected for the April and May examinations');
  otherReceipt(b, '2026-11-06', 'A-AUE', 'RH-DEP', 'Students', 3050000, 'Examination fees collected for the November and December examinations');
  otherReceipt(b, '2026-04-16', 'A-GSQ', 'RH-SCH', 'Directorate of Technical Education', 1400000, 'Fee support for students admitted under the 7.5% quota');
  otherReceipt(b, '2026-09-15', 'A-NSS', 'RH-SCH', 'University NSS cell', 35500, 'NSS regular activities grant');
  otherReceipt(b, '2026-04-22', 'A-PGA', 'RH-SCH', 'AICTE', 216000, 'PG assistantship release');
  otherReceipt(b, '2026-08-11', 'A-PRC', 'RH-OTH', 'Shops on the campus', 130000, 'Rent and electricity recovered from the campus shops');

  otherBill(b, '2026-04-25', 'A-BER', 'Remittance to government', 'Government account (treasury)', 'Tuition fees of 2025-26 remitted to the government account', 6200000);
  otherBill(b, '2026-06-18', 'A-SPF', 'Student activities', 'Marutham Sports', 'Sports and cultural events for the year', 190000);
  otherBill(b, '2026-09-18', 'A-SPF', 'Purchases', 'Marutham Sports', 'Sports goods and games materials', 200000);
  otherBill(b, '2026-11-14', 'A-SPF', 'Student activities', 'Government Hospital, Vellore', 'Medical check-up camp for students', 210000);
  otherBill(b, '2026-06-20', 'A-DEV', 'Purchases', 'Kaveri Electricals', 'Classroom fans and fittings', 68000);
  otherBill(b, '2026-06-23', 'A-CTC', 'Honorarium and remuneration', 'Staff who did the consultancy work', 'Consultancy share to staff, April to June', 960000);
  otherBill(b, '2026-10-24', 'A-CTC', 'Honorarium and remuneration', 'Staff who did the consultancy work', 'Consultancy share to staff, July to September', 1240000);
  otherBill(b, '2026-04-27', 'A-CAU', 'Refunds to students', 'Students who completed the course', 'Caution deposit refunds to the outgoing batch', 96000);
  otherBill(b, '2026-04-21', 'A-EMD', 'Refund of deposits', 'Unsuccessful bidders', 'Earnest money deposits returned after the tender was awarded', 200000);
  otherBill(b, '2026-06-12', 'A-AUE', 'Remittance to university', 'Anna University', 'Examination fees remitted for the April and May examinations', 3040000);
  otherBill(b, '2026-11-17', 'A-AUE', 'Remittance to university', 'Anna University', 'Examination fees remitted for the November and December examinations', 2660000);
  otherBill(b, '2026-07-11', 'A-GSQ', 'Scholarships and stipends', 'Students under the 7.5% quota', 'Fee support passed on for 2026-27', 1800000);
  ['2026-05-08', '2026-07-08', '2026-09-08', '2026-11-09'].forEach(date => otherBill(b, date, 'A-PGA', 'Scholarships and stipends', 'PG students', 'PG assistantship for two months', 42000));
  otherBill(b, '2026-10-13', 'A-INC', 'Honorarium and remuneration', 'Coaching faculty', 'Intensive coaching classes, odd semester', 104000);
  otherBill(b, '2026-07-19', 'A-SIS', 'Insurance premium', 'Insurance company', 'Students group insurance premium for the year', 70000);
  otherBill(b, '2026-12-06', 'A-CTC', 'Purchases', 'Sri Balaji Scientific Company', 'Consumables for the material testing lab', 38500, 'Pending Verification');
  otherBill(b, '2026-12-07', 'A-SPF', 'Student activities', 'Marutham Sports', 'Inter-department sports meet', 46000, 'Draft');

  // consultancy income is shared out to the four funds
  transfer(b, '2026-07-10', 'A-CTC', 'A-DEP', 120000, 'Share of consultancy income, April to June');
  transfer(b, '2026-07-10', 'A-CTC', 'A-MNT', 120000, 'Share of consultancy income, April to June');
  transfer(b, '2026-07-10', 'A-CTC', 'A-SDF', 240000, 'Share of consultancy income, April to June');
  transfer(b, '2026-07-10', 'A-CTC', 'A-CRP', 300000, 'Share of consultancy income, April to June');

  // --- purchases ---
  const pr = (date: string, headCode: string, title: string, justification: string, items: [string, number, number][], quotes: [string, number, number][], status: Data['purchases'][number]['status'], selected?: string) => {
    const id = b.id('PR');
    const history: HistoryEvent[] = [];
    b.ev('Purchase', id, history, date, 'ACCOUNTANT', status === 'Draft' ? 'Requisition drafted' : 'Requisition submitted for verification');
    if (['Pending Principal Approval', 'Approved', 'Ordered', 'Received'].includes(status)) b.ev('Purchase', id, history, addDays(date, 1), 'SUPERINTENDENT', 'Verified and forwarded to Principal', 'Budget available. Lowest technically suitable quotation recommended.');
    if (['Approved', 'Ordered', 'Received'].includes(status)) b.ev('Purchase', id, history, addDays(date, 3), 'PRINCIPAL', 'Approved');
    const p: Data['purchases'][number] = { id, reqNo: b.num('PR-'), date, headId: headId(headCode), title, justification, items: items.map(([name, qty, rate]) => ({ name, qty, rate })), quotations: quotes.map(([vendorId, amount, deliveryDays]) => ({ vendorId, amount, deliveryDays })), selectedVendorId: selected, status, history };
    if (status === 'Ordered' || status === 'Received') { p.poNo = b.num('PO-'); b.ev('Purchase', id, history, addDays(date, 4), 'ACCOUNTANT', `Purchase order ${p.poNo} issued`); }
    if (status === 'Received') { p.grnDate = addDays(date, 16); b.ev('Purchase', id, history, p.grnDate, 'ACCOUNTANT', 'Goods received and recorded'); }
    d.purchases.push(p);
  };
  pr('2026-10-12', '05 05', 'Laboratory stools, 60 nos', 'Existing stools in the chemistry lab are damaged.', [['Revolving lab stool', 60, 2400]], [['V5', 144000, 14], ['V18', 151200, 10]], 'Received', 'V5');
  pr('2026-11-18', '05 05', 'Library book racks, 12 nos', 'New arrivals have no shelf space.', [['Steel book rack, 6 shelves', 12, 18500]], [['V5', 222000, 21], ['V18', 236400, 15]], 'Ordered', 'V5');
  pr('2026-12-04', '76 01', '40 lab computers', 'Computer centre systems are over eight years old and fail during practical examinations.', [['Desktop computer, i5, 16 GB', 40, 44500], ['Network switch, 24 port', 2, 40000]], [['V6', 1860000, 21], ['V19', 1942000, 14], ['V20', 1988500, 30]], 'Pending Principal Approval', 'V6');
  pr('2026-12-06', '47 01', 'Workshop safety equipment', 'Annual replacement of gloves, goggles and aprons.', [['Safety goggles', 120, 180], ['Leather gloves, pair', 120, 260], ['Workshop apron', 120, 420]], [['V11', 103200, 7], ['V23', 109800, 10]], 'Pending Verification', 'V11');
  pr('2026-12-07', '47 01', 'Gym equipment', 'Students have asked for a basic gym.', [['Multi-gym station', 1, 185000], ['Dumbbell set', 4, 9500]], [], 'Draft');

  // --- tenders ---
  const tn = (date: string, headCode: string, title: string, description: string, estimate: number, bids: [string, number, number, boolean][], status: Data['tenders'][number]['status'], recommended?: string) => {
    const id = b.id('T');
    const history: HistoryEvent[] = [];
    b.ev('Tender', id, history, date, 'ACCOUNTANT', 'Tender created and published');
    if (status !== 'Published') b.ev('Tender', id, history, addDays(date, 22), 'ACCOUNTANT', 'Bids opened, evaluation completed and sent for review');
    if (status === 'Pending Principal Approval' || status === 'Awarded') b.ev('Tender', id, history, addDays(date, 24), 'SUPERINTENDENT', 'Comparative statement verified and forwarded to Principal');
    const t: Data['tenders'][number] = { id, refNo: b.num('TPG/TN/26-27/', 2), title, description, headId: headId(headCode), estimate, published: date, deadline: addDays(date, 21), eligibility: 'Registered suppliers who have completed three similar supplies or works in the last five years.', bids: bids.map(([vendorId, amount, technicalScore, qualified]) => ({ vendorId, amount, technicalScore, qualified })), recommendedVendorId: recommended, status, history };
    if (status === 'Awarded') { t.awardedVendorId = recommended; t.poNo = b.num('PO-'); b.ev('Tender', id, history, addDays(date, 27), 'PRINCIPAL', 'Tender approved and awarded'); }
    d.tenders.push(t);
    b.doc(`${t.refNo.replace(/\//g, '-')}-notice.pdf`, 'Tender Documents', date, t.refNo, 'ACCOUNTANT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']);
  };
  tn('2026-08-03', '19 01', 'Supply and installation of a CNC trainer lathe', 'One CNC trainer lathe with tooling, installation and training for the workshop.', 1250000, [['V1', 1168000, 82, true], ['V13', 1214000, 76, true], ['V14', 1296000, 58, false]], 'Awarded', 'V1');
  tn('2026-11-10', '19 01', 'Supply of a compression testing machine, 2000 kN', 'One digital compression testing machine with accessories for the concrete lab.', 1200000, [['V1', 1143000, 84, true], ['V13', 1171000, 79, true], ['V14', 1237500, 71, true], ['V11', 1099000, 52, false], ['V23', 1260000, 66, true]], 'Pending Principal Approval', 'V1');
  tn('2026-11-27', '19 02', 'Annual maintenance of electrical installations', 'Comprehensive annual maintenance contract for HT/LT installations and generators.', 880000, [['V2', 842000, 0, true], ['V15', 861500, 0, true]], 'Published');

  // --- hostel collections: two instalments and a mess advance ---
  const coll: [string, Student, number, string, string][] = [];
  d.students.forEach((s, i) => {
    coll.push([addDays('2026-04-06', i * 2), s, 55000, 'Hostel fee, first instalment', i % 3 === 0 ? 'Cash' : 'UPI']);
    if (i < 20) coll.push([addDays('2026-07-06', i), s, 5000, 'Mess advance', 'UPI']);
    coll.push([addDays('2026-09-07', i * 2), s, 55000, 'Hostel fee, second instalment', i % 4 === 0 ? 'Bank transfer' : 'UPI']);
  });
  coll.sort((x, y) => x[0].localeCompare(y[0])).forEach(([date, s, amount, description, mode]) => {
    {
      const id = b.id('C');
      const receiptNo = b.num('HR/26-27/');
      d.collections.push({ id, receiptNo, studentId: s.id, date, amount, mode, description, fund: MAIN_HOSTEL });
      b.journal(date, 'Receipt', 'HOSTEL', `${receiptNo} · ${s.name} · ${description}`, 'Collection', id, [
        { account: ACC.HOSTEL_BANK, debit: amount, credit: 0 }, { account: ACC.HOSTEL_FEES, debit: 0, credit: amount },
      ]);
    }
  });

  // --- hostel expenses ---
  type Hx = [string, string, string, number, string, Data['expenses'][number]['status'], string?];
  const hxs: Hx[] = [];
  const hx = (...spec: Hx) => { hxs.push(spec); };
  const mkHx = (date: string, category: string, description: string, amount: number, vendor: string, status: Data['expenses'][number]['status'], remarks = '') => {
    const id = b.id('X');
    const expNo = b.num('HX/26-27/');
    const history: HistoryEvent[] = [];
    b.ev('Hostel expense', id, history, date, 'WARDEN', 'Submitted for Principal approval');
    if (status === 'Approved') {
      const at = addDays(date, 2);
      b.ev('Hostel expense', id, history, at, 'PRINCIPAL', 'Approved');
      b.journal(at, 'Payment', 'HOSTEL', `${expNo} · ${category} · ${description}`, 'Expense', id, [
        { account: ACC.HOSTEL_EXPENSE, debit: amount, credit: 0 }, { account: ACC.HOSTEL_BANK, debit: 0, credit: amount },
      ]);
    }
    if (status === 'Returned') b.ev('Hostel expense', id, history, addDays(date, 1), 'PRINCIPAL', 'Returned for correction', remarks);
    if (status === 'Rejected') b.ev('Hostel expense', id, history, addDays(date, 1), 'PRINCIPAL', 'Rejected', remarks);
    d.expenses.push({ fund: MAIN_HOSTEL, id, expNo, date, category, description, amount, vendor, document: `${expNo.replace(/\//g, '-')}.jpg`, remarks: '', status, history });
  };
  monthStart.forEach((m, i) => {
    hx(`${m}-05`, 'Food and Groceries', `Provisions for ${monthName[i]}`, 140000, 'Sri Murugan Stores', 'Approved');
    hx(`${m}-08`, 'Vegetables', `Vegetables for ${monthName[i]}`, 30000, 'Uzhavar Sandhai', 'Approved');
    hx(`${m}-10`, 'Milk', `Milk supply for ${monthName[i]}`, 20000, 'Aavin Booth', 'Approved');
    hx(`${m}-12`, 'Gas', `LPG cylinders for ${monthName[i]}`, 15000, 'Indane Gas Agency', 'Approved');
    hx(`${m}-21`, 'Electricity', `Hostel electricity for ${monthName[i]}`, 20000, 'TANGEDCO', 'Approved');
  });
  hx('2026-05-15', 'Maintenance', 'Water purifier replacement, Boys Hostel A', 45000, 'Pothigai Engineering Services', 'Approved');
  hx('2026-08-18', 'Maintenance', 'Kitchen exhaust and chimney repair', 40000, 'Pothigai Engineering Services', 'Approved');
  hx('2026-10-22', 'Maintenance', 'Bathroom door repairs, Girls Hostel', 35000, 'Annai Constructions', 'Approved');
  hx('2026-11-28', 'Other Expenses', 'Diwali celebration sweets', 18000, 'Sri Murugan Stores', 'Rejected', 'Celebrations are to be met from student contributions.');
  hx('2026-12-02', 'Kitchen Supplies', 'Steel plates and tumblers, 50 sets', 21500, 'Vasantham Vessels', 'Returned', 'Attach the quotation and the old stock register entry.');
  hx('2026-12-04', 'Kitchen Supplies', 'Wet grinder repair and new drum', 12600, 'Vasantham Vessels', 'Pending Principal Approval');
  hx('2026-12-05', 'Cleaning Supplies', 'Phenyl, brooms and disinfectant', 8400, 'Sri Murugan Stores', 'Pending Principal Approval');
  hx('2026-12-07', 'Food and Groceries', 'Curry leaves and coriander for the week', 300, 'Uzhavar Sandhai', 'Pending Principal Approval');
  hxs.sort((x, y) => x[0].localeCompare(y[0])).forEach(spec => mkHx(...spec));
  d.journals.sort((x, y) => x.date.localeCompare(y.date));
  quarterlyInterest(b, '2026-06-25');

  // --- bank statements: everything up to 25 Nov has cleared; a few lines are left to reconcile ---
  const byBank = new Map(d.accounts.map(a => [a.bank, a.id]));
  d.journals.forEach(j => {
    if (j.kind === 'Opening' || j.date > '2026-11-25') return;
    for (const line of j.lines) {
      const fund = byBank.get(line.account);
      if (!fund) continue;
      const amount = line.debit - line.credit;
      d.bankLines.push({ id: b.id('BL'), fund, date: addDays(j.date, j.kind === 'Payment' ? 1 : 0), description: (amount > 0 ? 'CR ' : 'DR ') + j.narration.slice(0, 46).toUpperCase(), amount, matchedJournalId: j.id });
    }
  });
  d.bankLines.push({ id: b.id('BL'), fund: 'COLLEGE', date: '2026-09-25', description: 'CR SB INTEREST FOR THE QUARTER', amount: 133580 });
  d.bankLines.push({ id: b.id('BL'), fund: 'COLLEGE', date: '2026-10-03', description: 'DR SMS AND LEDGER FOLIO CHARGES', amount: -1180 });
  d.bankLines.push({ id: b.id('BL'), fund: 'HOSTEL', date: '2026-09-25', description: 'CR SB INTEREST FOR THE QUARTER', amount: 12140 });
  d.bankLines.push({ id: b.id('BL'), fund: 'A-CTC', date: '2026-09-25', description: 'CR SB INTEREST FOR THE QUARTER', amount: 29460 });
  d.bankLines.sort((x, y) => x.date.localeCompare(y.date));
  b.doc('Block-Grant-account-statement-Apr-Nov-2026.csv', 'Bank Statements', '2026-11-30', 'Block Grant account', 'ACCOUNTANT', ['ACCOUNTANT', 'PRINCIPAL']);
  b.doc('Hostel-account-1-statement-Apr-Nov-2026.csv', 'Bank Statements', '2026-11-30', 'Hostel account 1', 'ACCOUNTANT', ['ACCOUNTANT', 'PRINCIPAL', 'WARDEN']);
  d.bills.filter(x => x.document).slice(-14).forEach(x => b.doc(x.document!, 'Payments and Invoices', x.date, x.billNo, 'ACCOUNTANT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']));
  d.expenses.slice(-8).forEach(x => b.doc(x.document!, 'Hostel Payments', x.date, x.expNo, 'WARDEN', ['WARDEN', 'PRINCIPAL']));

  // --- unread notifications waiting in each inbox ---
  b.note('2026-12-06', 'PRINCIPAL', 'Budget awaiting approval', 'Revised budget after the 3rd instalment was submitted by the Superintendent.', '/principal/approvals?tab=budgets');
  b.note('2026-12-05', 'PRINCIPAL', 'Payments awaiting approval', '4 verified payments are waiting for your decision.', '/principal/approvals?tab=bills');
  b.note('2026-12-05', 'PRINCIPAL', 'Purchase awaiting approval', 'PR for 40 lab computers was verified and forwarded.', '/principal/approvals?tab=purchases');
  b.note('2026-12-04', 'PRINCIPAL', 'Tender awaiting approval', 'Compression testing machine: comparative statement is ready.', '/principal/approvals?tab=tenders');
  b.note('2026-12-05', 'PRINCIPAL', 'Re-appropriation awaiting your order', '₹1,50,000 from Furniture to Machinery and Equipment · Maintenance.', '/principal/approvals?tab=reapp');
  b.note('2026-12-07', 'PRINCIPAL', 'Hostel payment awaiting approval', '3 hostel payments were submitted by the Warden.', '/principal/approvals?tab=hostel');
  b.note('2026-12-06', 'SUPERINTENDENT', 'New payments awaiting verification', '4 payments were submitted by the Assistant.', '/superintendent/payments');
  b.note('2026-12-06', 'SUPERINTENDENT', 'Purchase request submitted', 'Workshop safety equipment needs verification.', '/superintendent/purchases');
  b.note('2026-10-09', 'PRINCIPAL', 'Block Grant instalment recorded', '3rd instalment of ₹1,20,00,000 was posted to the Block Grant account.', '/principal/receipts', true);
  b.note('2026-12-04', 'ACCOUNTANT', 'Payments approved', '2 payments were approved by the Principal and are ready to pay.', '/accountant/payments');
  b.note('2026-12-02', 'ACCOUNTANT', 'Payment returned', 'Sports day trophies payment was returned for correction.', '/accountant/payments');
  b.note('2026-07-16', 'ACCOUNTANT', 'Budget approved', 'Revised budget after the 2nd instalment was approved by the Principal.', '/accountant/budget', true);
  b.note('2026-12-03', 'WARDEN', 'Hostel payment returned', 'Steel plates and tumblers: attach the quotation and resubmit.', '/warden/payments');
  b.note('2026-11-29', 'WARDEN', 'Hostel payment rejected', 'Diwali celebration sweets was rejected.', '/warden/payments');
  b.note('2026-11-23', 'WARDEN', 'Hostel payment approved', 'Hostel electricity for November was approved.', '/warden/payments', true);
}

function hostelExample(b: Builder) {
  base(b, 0);
  const d = b.d;
  const s = d.students[0];
  const id = b.id('C');
  const receiptNo = b.num('HR/26-27/');
  d.collections.push({ id, receiptNo, studentId: s.id, date: '2026-04-06', amount: 800, mode: 'Cash', description: 'Mess charges', fund: MAIN_HOSTEL });
  b.journal('2026-04-06', 'Receipt', 'HOSTEL', `${receiptNo} · ${s.name} · Mess charges`, 'Collection', id, [
    { account: ACC.HOSTEL_BANK, debit: 800, credit: 0 }, { account: ACC.HOSTEL_FEES, debit: 0, credit: 800 },
  ]);
  const xid = b.id('X');
  const history: HistoryEvent[] = [];
  b.ev('Hostel expense', xid, history, '2026-04-06', 'WARDEN', 'Submitted for Principal approval');
  d.expenses.push({ fund: MAIN_HOSTEL, id: xid, expNo: b.num('HX/26-27/'), date: '2026-04-06', category: 'Food and Groceries', description: 'Rice and dal for the day', amount: 300, vendor: 'Sri Murugan Stores', document: 'HX-26-27-0001.jpg', remarks: '', status: 'Pending Principal Approval', history });
  b.note('2026-04-06', 'PRINCIPAL', 'Hostel payment awaiting approval', 'Rice and dal for the day · ₹300 was submitted by the Warden.', '/principal/approvals?tab=hostel');
  b.note('2026-04-06', 'WARDEN', 'Receipt recorded', `${receiptNo} · ₹800 from ${s.name}.`, '/warden/receipts');
}

/** The default: last year's balances brought forward in every account and the first Block Grant instalment received. Nothing else has happened yet. */
function freshStart(b: Builder) {
  base(b, 660000);
  const id = b.id('S');
  const history: HistoryEvent[] = [];
  const refNo = 'HE/TE/2026/BG1/0412';
  b.ev('Sanction', id, history, '2026-04-03', 'ACCOUNTANT', 'Block Grant instalment recorded and posted');
  b.d.sanctions.push({ id, fy: '2026-27', quarter: 1, refNo, date: '2026-04-03', department: 'Higher Education Department', amount: 12000000, bankAccount: 'Block Grant account', document: 'Block-Grant-order-instalment-1.pdf', remarks: '1st instalment of the Block Grant for FY 2026-27.', status: 'Posted', history });
  const j = b.journal('2026-04-03', 'Receipt', BLOCK_GRANT, `Block Grant 1st instalment · ${refNo}`, 'Sanction', id, [
    { account: ACC.COLLEGE_BANK, debit: 12000000, credit: 0 }, { account: ACC.SANCTION, debit: 0, credit: 12000000 },
  ]);
  // the instalment has already reached the pass book, so cash book and pass book agree on day one
  b.d.bankLines.push({ id: b.id('BL'), fund: BLOCK_GRANT, date: '2026-04-03', description: `CR BLOCK GRANT 1ST INSTALMENT ${refNo}`, amount: 12000000, matchedJournalId: j.id });
  b.doc('Block-Grant-order-instalment-1.pdf', 'Government Sanction Orders', '2026-04-03', refNo, 'ACCOUNTANT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']);
  b.note('2026-04-03', 'PRINCIPAL', 'Block Grant instalment recorded', '1st instalment of ₹1,20,00,000 was posted to the Block Grant account.', '/principal/receipts');
}

export function buildScenario(id: ScenarioId): Data {
  const b = new Builder();
  if (id === 'loaded') loaded(b);
  else if (id === 'hostel') hostelExample(b);
  else freshStart(b);
  return b.d;
}
