// Demo data. Every person, vendor, reference number and amount here is invented.
import type { Bill, BillStatus, Data, Fund, HistoryEvent, JournalKind, JournalLine, Role, ScenarioId, Student } from './types';
import { EXPENSE_CATEGORIES } from './types';
import { addDays } from './format';

/** Chart of accounts. Expense accounts for budget heads are '5' + head.code. */
export const ACC = {
  COLLEGE_BANK: '1000',
  HOSTEL_BANK: '1010',
  OPENING_COLLEGE: '3000',
  OPENING_HOSTEL: '3010',
  SANCTION: '4000',
  HOSTEL_FEES: '4100',
  BANK_INTEREST: '4200',
  BANK_CHARGES: '5800',
  HOSTEL_EXPENSE: '5900',
} as const;
export const BANK_OF: Record<Fund, string> = { COLLEGE: ACC.COLLEGE_BANK, HOSTEL: ACC.HOSTEL_BANK };
/** One line under each account's name saying where its money comes from. (No bank names in this demo.) */
export const BANK_LABEL: Record<Fund, string> = { COLLEGE: 'Government funds', HOSTEL: 'Student hostel fees' };
export const FUND_LABEL: Record<Fund, string> = { COLLEGE: 'College account', HOSTEL: 'Hostel account' };
export const expenseAccount = (headCode: string) => '5' + headCode;

/** Receipt heads every demo starts with. The desks add their own on the Receipts page. */
export const RECEIPT_HEADS: { id: string; fund: Fund; name: string; kind: 'grant' | 'fees' | 'other'; account: string }[] = [
  { id: 'RH-GRANT', fund: 'COLLEGE', name: 'Government grant', kind: 'grant', account: ACC.SANCTION },
  { id: 'RH-INT-C', fund: 'COLLEGE', name: 'Bank interest', kind: 'other', account: ACC.BANK_INTEREST },
  { id: 'RH-FEES', fund: 'HOSTEL', name: 'Hostel fees', kind: 'fees', account: ACC.HOSTEL_FEES },
  { id: 'RH-INT-H', fund: 'HOSTEL', name: 'Bank interest', kind: 'other', account: ACC.BANK_INTEREST },
];
/** Names offered when the Warden adds a hostel payment head. */
export const PAYMENT_HEAD_SUGGESTIONS = ['Staff wages', 'Repairs', 'Internet and telephone', 'Medical and first aid', 'Furniture and bedding', 'Laundry', 'Pest control', 'Festival and events'];
export const GRANT_HEAD = 'RH-GRANT';
export const HOSTEL_FEES_HEAD = 'RH-FEES';
/** Names offered when a desk adds a receipt head. They can also type their own. */
export const RECEIPT_HEAD_SUGGESTIONS: Record<Fund, string[]> = {
  COLLEGE: ['Tuition fees', 'Examination fees', 'Other government grants', 'Donations', 'Rent and lease', 'Sale of scrap', 'Miscellaneous receipts'],
  HOSTEL: ['Mess charges', 'Caution deposit', 'Guest charges', 'Fines', 'Miscellaneous receipts'],
};

export const SCENARIOS: { id: ScenarioId; label: string; note: string; today: string }[] = [
  { id: 'fresh', label: 'Fresh start', note: 'Opening balances and the first government sanction only. Everything else is zero until a desk does it.', today: '2026-04-06' },
  { id: 'loaded', label: 'Loaded mid-year', note: 'A busy college in December: three government grants received, payments at every stage, hostel receipts and payments.', today: '2026-12-07' },
  { id: 'hostel', label: 'Hostel ₹800 / ₹300 example', note: 'One student has paid ₹800 and the Warden has submitted a ₹300 food payment for approval.', today: '2026-04-06' },
];

const L = 100000;
// code, name, subheads, original allocation, Q2 revision (₹ lakh)
const HEAD_DEFS: [string, string, string[], number, number][] = [
  ['001', 'Salary', ['Teaching staff', 'Non-teaching staff'], 110, 0],
  ['002', 'Electricity', ['Campus supply', 'Generator fuel'], 36, 6],
  ['003', 'Water', ['Metro water', 'Tanker supply'], 9, 0],
  ['004', 'Maintenance', ['Equipment', 'Electrical', 'Plumbing'], 36, 4],
  ['005', 'Laboratory', ['Consumables', 'Equipment', 'Calibration'], 50, 12],
  ['006', 'Library', ['Books', 'Journals', 'E-resources'], 30, 0],
  ['007', 'Sports', ['Equipment', 'Events'], 14, 0],
  ['008', 'Stationery', ['Office stationery', 'Printing'], 6, 0],
  ['009', 'Furniture', ['Classroom', 'Office'], 12, 8],
  ['010', 'Building Maintenance', ['Civil works', 'Painting', 'Roofing'], 33, 15],
  ['011', 'Examination', ['Question papers', 'Invigilation'], 16, 0],
  ['012', 'Administrative Expenses', ['Travel', 'Telephone and internet', 'Miscellaneous'], 28, 0],
];

/** Predefined share of the funds for each standard head (percent). Used only to pre-fill a budget; every figure stays editable. */
export const SUGGESTED_SHARE: Record<string, number> = {
  '001': 26, '002': 10, '003': 2, '004': 9, '005': 15, '006': 7, '007': 3, '008': 1.5, '009': 5, '010': 11, '011': 4, '012': 6.5,
};
/** Common heads a college adds later. Offered as one-click names when adding a head; the name can still be changed. */
export const HEAD_SUGGESTIONS: { name: string; subheads: string[] }[] = [
  { name: 'Transport', subheads: ['Fuel', 'Vehicle maintenance', 'Hire charges'] },
  { name: 'Scholarships', subheads: ['Merit', 'Means'] },
  { name: 'Security', subheads: ['Manpower', 'CCTV and equipment'] },
  { name: 'Internet and Software', subheads: ['Leased line', 'Software licences'] },
  { name: 'Training and Placement', subheads: ['Training programmes', 'Placement events'] },
  { name: 'Garden and Campus', subheads: ['Gardening', 'Housekeeping'] },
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
  ['Treasury Pay Office', 'Salary', '-', '-', 'Vellore'],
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
    fy: '2026-27', heads: [], sanctions: [], budgets: [], bills: [], vendors: [], purchases: [], tenders: [], students: [],
    collections: [], receiptHeads: RECEIPT_HEADS.map(h => ({ ...h })), expenseHeads: [...EXPENSE_CATEGORIES], receipts: [], expenses: [], journals: [], bankLines: [], documents: [], notifications: [], audit: [], seq: 0,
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
    const prefix = kind === 'Opening' ? 'OB-' : kind === 'Receipt' ? (fund === 'HOSTEL' ? 'HR-' : 'RV-') : kind === 'Payment' ? (fund === 'HOSTEL' ? 'HPV-' : 'PV-') : 'JV-';
    const j = { id: this.id('J'), voucherNo: this.num(prefix), date, narration, kind, fund, refType, refId, lines };
    this.d.journals.push(j);
    return j;
  }
  doc(name: string, category: string, date: string, linkedTo: string, uploadedBy: Role, roles: Role[]) {
    this.d.documents.push({ id: this.id('D'), name, category, fy: this.d.fy, date, linkedTo, uploadedBy, roles });
  }
  note(at: string, to: Role, title: string, body: string, link: string, read = false) {
    this.d.notifications.push({ id: this.id('N'), at, to, title, body, link, read });
  }
}

function base(b: Builder, hostelOpening: number) {
  HEAD_DEFS.forEach(([code, name, subheads]) => b.d.heads.push({ id: 'H' + code, code, name, subheads }));
  VENDORS.forEach(([name, category, gstin, phone, city], i) => b.d.vendors.push({ id: 'V' + (i + 1), name, category, gstin, phone, city }));
  b.journal('2026-04-01', 'Opening', 'COLLEGE', 'Opening balance brought forward from FY 2025-26', 'Opening', 'COLLEGE', [
    { account: ACC.COLLEGE_BANK, debit: 5580000, credit: 0 }, { account: ACC.OPENING_COLLEGE, debit: 0, credit: 5580000 },
  ]);
  if (hostelOpening > 0) {
    b.journal('2026-04-01', 'Opening', 'HOSTEL', 'Hostel opening balance brought forward from FY 2025-26', 'Opening', 'HOSTEL', [
      { account: ACC.HOSTEL_BANK, debit: hostelOpening, credit: 0 }, { account: ACC.OPENING_HOSTEL, debit: 0, credit: hostelOpening },
    ]);
  }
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
    id, billNo, date, fy: '2026-27', headId: 'H' + headCode, subhead, vendor, invoiceNo: `INV-${1000 + b.d.bills.length * 7}`, description,
    amount, tax: Math.round(amount * 0.18 / 1.18), document: `${billNo.replace(/\//g, '-')}.pdf`, remarks: '', status: 'Paid', history,
  };
  b.ev('Payment', id, history, date, 'ACCOUNTANT', 'Created and submitted for verification');
  b.ev('Payment', id, history, addDays(date, 1), 'SUPERINTENDENT', 'Verified and forwarded to Principal', 'Head, amount and documents checked.');
  b.ev('Payment', id, history, addDays(date, 3), 'PRINCIPAL', 'Approved');
  const payDate = addDays(date, 5);
  const j = b.journal(payDate, 'Payment', 'COLLEGE', `${billNo} · ${vendor} · ${description}`, 'Payment', id, [
    { account: expenseAccount(headCode), debit: amount, credit: 0 }, { account: ACC.COLLEGE_BANK, debit: 0, credit: amount },
  ]);
  bill.payment = { date: payDate, mode: 'NEFT', ref: `NEFT${payDate.replace(/-/g, '').slice(2)}${String(b.d.bills.length).padStart(3, '0')}`, voucherNo: j.voucherNo };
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
    id, billNo, date, fy: '2026-27', headId: 'H' + headCode, subhead, vendor, invoiceNo: `INV-${1000 + b.d.bills.length * 7}`, description,
    amount, tax: Math.round(amount * 0.18 / 1.18), document: status === 'Draft' ? undefined : `${billNo.replace(/\//g, '-')}.pdf`, remarks: '', status, history,
  });
}

function loaded(b: Builder) {
  base(b, 660000);
  const d = b.d;

  // --- government sanctions, one per quarter so far ---
  [['2026-04-10', 1, 'HE/TE/2026/Q1/0412'], ['2026-07-08', 2, 'HE/TE/2026/Q2/0733'], ['2026-10-09', 3, 'HE/TE/2026/Q3/1058']].forEach(([date, q, refNo]) => {
    const id = b.id('S');
    const history: HistoryEvent[] = [];
    b.ev('Sanction', id, history, date as string, 'ACCOUNTANT', 'Sanction recorded and posted');
    d.sanctions.push({ id, fy: '2026-27', quarter: q as 1 | 2 | 3, refNo: refNo as string, date: date as string, department: 'Higher Education Department', amount: 12000000, bankAccount: 'College account', document: `Sanction-order-Q${q}.pdf`, remarks: `Quarter ${q} release for FY 2026-27.`, status: 'Posted', history });
    b.journal(date as string, 'Receipt', 'COLLEGE', `Government sanction Q${q} · ${refNo}`, 'Sanction', id, [
      { account: ACC.COLLEGE_BANK, debit: 12000000, credit: 0 }, { account: ACC.SANCTION, debit: 0, credit: 12000000 },
    ]);
    b.doc(`Sanction-order-Q${q}.pdf`, 'Government Sanction Orders', date as string, refNo as string, 'ACCOUNTANT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']);
  });

  // --- budgets: original (approved), Q2 revision (approved), Q3 revision (waiting for the Principal) ---
  const mkBudget = (date: string, q: 1 | 2 | 3, title: string, kind: 'Original' | 'Revised', lines: [string, number][], status: 'Approved' | 'Submitted') => {
    const id = b.id('BG');
    const history: HistoryEvent[] = [];
    b.ev('Budget', id, history, date, 'SUPERINTENDENT', 'Budget prepared and submitted for approval');
    if (status === 'Approved') b.ev('Budget', id, history, addDays(date, 3), 'PRINCIPAL', 'Approved', 'Allocations are in order.');
    d.budgets.push({ id, refNo: b.num('TPG/BUD/26-27/', 2), fy: '2026-27', quarter: q, title, kind, sanctionRef: d.sanctions[q - 1].refNo, lines: lines.map(([code, lakh]) => ({ headId: 'H' + code, amount: lakh * L })), remarks: '', status, history });
    b.doc(`${title.replace(/ /g, '-')}.pdf`, 'Budget Documents', date, title, 'SUPERINTENDENT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']);
  };
  mkBudget('2026-04-14', 1, 'Annual budget FY 2026-27', 'Original', HEAD_DEFS.map(h => [h[0], h[3]] as [string, number]), 'Approved');
  mkBudget('2026-07-13', 2, 'Q2 revised budget', 'Revised', HEAD_DEFS.filter(h => h[4] > 0).map(h => [h[0], h[4]] as [string, number]), 'Approved');
  mkBudget('2026-12-06', 3, 'Q3 revised budget', 'Revised', [['005', 6], ['006', 3.5], ['010', 9]], 'Submitted');

  // --- paid bills (posted to the ledger) ---
  const monthStart = ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  const monthName = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November'];
  const oneOff: [string, string, string, string, string, number][] = [
    ['2026-04-22', '005', 'Equipment', 'Sri Balaji Scientific Company', 'Digital storage oscilloscopes, 8 nos', 1240000],
    ['2026-06-11', '005', 'Consumables', 'Sri Balaji Scientific Company', 'Chemistry lab consumables, first semester', 980000],
    ['2026-07-27', '005', 'Equipment', 'Nilgiri Computers', 'CAD lab workstations, 10 nos', 860000],
    ['2026-09-15', '005', 'Calibration', 'Pothigai Engineering Services', 'Annual calibration of testing machines', 730000],
    ['2026-11-04', '005', 'Consumables', 'Sri Balaji Scientific Company', 'Physics lab consumables, second semester', 750000],
    ['2026-05-19', '010', 'Roofing', 'Annai Constructions', 'Weather coating of main block terrace', 1420000],
    ['2026-08-21', '010', 'Painting', 'Annai Constructions', 'Painting of academic block corridors', 1100000],
    ['2026-10-28', '010', 'Civil works', 'Annai Constructions', 'Compound wall repair, east side', 820000],
    ['2026-05-06', '004', 'Electrical', 'Kaveri Electricals', 'Rewiring of electrical machines lab', 640000],
    ['2026-07-02', '004', 'Equipment', 'Pothigai Engineering Services', 'Lathe and milling machine overhaul', 580000],
    ['2026-09-03', '004', 'Plumbing', 'Pothigai Engineering Services', 'Overhead tank and pipeline repair', 710000],
    ['2026-11-10', '004', 'Electrical', 'Kaveri Electricals', 'UPS battery bank replacement', 690000],
    ['2026-06-25', '006', 'Books', 'Palar Book House', 'Reference books for all departments', 930000],
    ['2026-10-06', '006', 'E-resources', 'Palar Book House', 'E-journal subscription for 2026-27', 720000],
    ['2026-05-12', '012', 'Telephone and internet', 'Nilgiri Computers', 'Leased line charges, half year', 410000],
    ['2026-07-16', '012', 'Travel', 'Vaigai Printers', 'Admission season printing and travel', 360000],
    ['2026-09-22', '012', 'Miscellaneous', 'Vaigai Printers', 'Convocation arrangements', 520000],
    ['2026-11-12', '012', 'Telephone and internet', 'Nilgiri Computers', 'Leased line charges, second half', 440000],
    ['2026-08-05', '009', 'Classroom', 'Thendral Furniture Works', 'Dual desks for first-year classrooms, 120 nos', 960000],
    ['2026-05-27', '011', 'Question papers', 'Vaigai Printers', 'Printing of end-semester question papers', 230000],
    ['2026-11-17', '011', 'Invigilation', 'Vaigai Printers', 'Examination stationery and answer booklets', 190000],
    ['2026-08-12', '007', 'Equipment', 'Marutham Sports', 'Cricket and volleyball kits', 170000],
    ['2026-10-14', '007', 'Events', 'Marutham Sports', 'Inter-college tournament arrangements', 120000],
    ['2026-06-04', '008', 'Office stationery', 'Vaigai Printers', 'Office stationery, first half year', 52000],
    ['2026-10-20', '008', 'Printing', 'Vaigai Printers', 'Registers and forms printing', 38000],
  ];
  monthStart.forEach((m, i) => {
    oneOff.push([`${m}-24`, '001', 'Teaching staff', 'Treasury Pay Office', `Salary payment for ${monthName[i]} 2026`, 1100000]);
    oneOff.push([`${m}-18`, '002', 'Campus supply', 'TANGEDCO', `Electricity charges for ${monthName[i]} 2026`, 360000]);
    oneOff.push([`${m}-20`, '003', 'Metro water', 'Vellore Corporation Water Supply', `Water charges for ${monthName[i]} 2026`, 30000]);
  });
  oneOff.sort((x, y) => x[0].localeCompare(y[0])).forEach(o => paidBill(b, ...o));

  // --- bills still moving through the workflow ---
  pipelineBill(b, '2026-12-02', '010', 'Civil works', 'Annai Constructions', 'Drainage repair near workshop block', 386000, 'Approved');
  pipelineBill(b, '2026-12-03', '003', 'Tanker supply', 'Vellore Corporation Water Supply', 'Tanker water supply for November 2026', 31200, 'Approved');
  pipelineBill(b, '2026-12-04', '005', 'Equipment', 'Sri Balaji Scientific Company', 'Universal testing machine load cell', 184500, 'Pending Principal Approval');
  pipelineBill(b, '2026-12-04', '009', 'Office', 'Thendral Furniture Works', 'Office chairs and filing cabinets', 245000, 'Pending Principal Approval');
  pipelineBill(b, '2026-12-05', '011', 'Invigilation', 'Vaigai Printers', 'Model examination answer booklets', 58000, 'Pending Principal Approval');
  pipelineBill(b, '2026-12-05', '012', 'Miscellaneous', 'Vaigai Printers', 'Annual day invitations and banners', 42600, 'Pending Principal Approval');
  pipelineBill(b, '2026-12-05', '002', 'Campus supply', 'TANGEDCO', 'Electricity charges for December 2026 (advance demand)', 364300, 'Pending Verification');
  pipelineBill(b, '2026-12-06', '006', 'Books', 'Palar Book House', 'Text books for book bank scheme', 320000, 'Pending Verification');
  pipelineBill(b, '2026-12-06', '004', 'Equipment', 'Pothigai Engineering Services', 'Workshop compressor servicing', 76800, 'Pending Verification');
  pipelineBill(b, '2026-12-01', '007', 'Events', 'Marutham Sports', 'Sports day trophies and medals', 64000, 'Returned', 'Quotation comparison is missing. Attach and resubmit.');
  pipelineBill(b, '2026-11-26', '012', 'Travel', 'Vaigai Printers', 'Staff picnic transport', 95000, 'Rejected', 'Not an admissible expense under this head.');
  pipelineBill(b, '2026-12-07', '008', 'Office stationery', 'Vaigai Printers', 'Printer cartridges and paper', 12400, 'Draft');
  pipelineBill(b, '2026-12-07', '007', 'Equipment', 'Marutham Sports', 'Table tennis tables, 2 nos', 38000, 'Draft');

  // --- purchases ---
  const pr = (date: string, headCode: string, title: string, justification: string, items: [string, number, number][], quotes: [string, number, number][], status: Data['purchases'][number]['status'], selected?: string) => {
    const id = b.id('PR');
    const history: HistoryEvent[] = [];
    b.ev('Purchase', id, history, date, 'ACCOUNTANT', status === 'Draft' ? 'Requisition drafted' : 'Requisition submitted for verification');
    if (['Pending Principal Approval', 'Approved', 'Ordered', 'Received'].includes(status)) b.ev('Purchase', id, history, addDays(date, 1), 'SUPERINTENDENT', 'Verified and forwarded to Principal', 'Budget available. Lowest technically suitable quotation recommended.');
    if (['Approved', 'Ordered', 'Received'].includes(status)) b.ev('Purchase', id, history, addDays(date, 3), 'PRINCIPAL', 'Approved');
    const p: Data['purchases'][number] = { id, reqNo: b.num('PR-'), date, headId: 'H' + headCode, title, justification, items: items.map(([name, qty, rate]) => ({ name, qty, rate })), quotations: quotes.map(([vendorId, amount, deliveryDays]) => ({ vendorId, amount, deliveryDays })), selectedVendorId: selected, status, history };
    if (status === 'Ordered' || status === 'Received') { p.poNo = b.num('PO-'); b.ev('Purchase', id, history, addDays(date, 4), 'ACCOUNTANT', `Purchase order ${p.poNo} issued`); }
    if (status === 'Received') { p.grnDate = addDays(date, 16); b.ev('Purchase', id, history, p.grnDate, 'ACCOUNTANT', 'Goods received and recorded'); }
    d.purchases.push(p);
  };
  pr('2026-10-12', '009', 'Laboratory stools, 60 nos', 'Existing stools in the chemistry lab are damaged.', [['Revolving lab stool', 60, 2400]], [['V5', 144000, 14], ['V11', 151200, 10]], 'Received', 'V5');
  pr('2026-11-18', '006', 'Library book racks, 12 nos', 'New arrivals have no shelf space.', [['Steel book rack, 6 shelves', 12, 18500]], [['V5', 222000, 21], ['V11', 236400, 15]], 'Ordered', 'V5');
  pr('2026-12-04', '005', '40 lab computers', 'Computer centre systems are over eight years old and fail during practical examinations.', [['Desktop computer, i5, 16 GB', 40, 44500], ['Network switch, 24 port', 2, 40000]], [['V6', 1860000, 21], ['V2', 1942000, 14], ['V11', 1988500, 30]], 'Pending Principal Approval', 'V6');
  pr('2026-12-06', '004', 'Workshop safety equipment', 'Annual replacement of gloves, goggles and aprons.', [['Safety goggles', 120, 180], ['Leather gloves, pair', 120, 260], ['Workshop apron', 120, 420]], [['V11', 103200, 7], ['V2', 109800, 10]], 'Pending Verification', 'V11');
  pr('2026-12-07', '007', 'Gym equipment', 'Hostel students have asked for a basic gym.', [['Multi-gym station', 1, 185000], ['Dumbbell set', 4, 9500]], [], 'Draft');

  // --- tenders ---
  const tn = (date: string, headCode: string, title: string, description: string, estimate: number, bids: [string, number, number, boolean][], status: Data['tenders'][number]['status'], recommended?: string) => {
    const id = b.id('T');
    const history: HistoryEvent[] = [];
    b.ev('Tender', id, history, date, 'ACCOUNTANT', 'Tender created and published');
    if (status !== 'Published') b.ev('Tender', id, history, addDays(date, 22), 'ACCOUNTANT', 'Bids opened, evaluation completed and sent for review');
    if (status === 'Pending Principal Approval' || status === 'Awarded') b.ev('Tender', id, history, addDays(date, 24), 'SUPERINTENDENT', 'Comparative statement verified and forwarded to Principal');
    const t: Data['tenders'][number] = { id, refNo: b.num('TPG/TN/26-27/', 2), title, description, headId: 'H' + headCode, estimate, published: date, deadline: addDays(date, 21), eligibility: 'Registered Class II contractors with three similar works completed in the last five years.', bids: bids.map(([vendorId, amount, technicalScore, qualified]) => ({ vendorId, amount, technicalScore, qualified })), recommendedVendorId: recommended, status, history };
    if (status === 'Awarded') { t.awardedVendorId = recommended; t.poNo = b.num('PO-'); b.ev('Tender', id, history, addDays(date, 27), 'PRINCIPAL', 'Tender approved and awarded'); }
    d.tenders.push(t);
    b.doc(`${t.refNo.replace(/\//g, '-')}-notice.pdf`, 'Tender Documents', date, t.refNo, 'ACCOUNTANT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']);
  };
  tn('2026-08-03', '010', 'Painting of administrative block', 'External and internal painting of the administrative block, about 4,200 sq m.', 1250000, [['V3', 1168000, 82, true], ['V11', 1214000, 76, true], ['V2', 1296000, 58, false]], 'Awarded', 'V3');
  tn('2026-11-10', '010', 'Hostel block roof repair', 'Removal of damaged weathering course and relaying over Boys Hostel A, about 900 sq m.', 2400000, [['V3', 2286000, 84, true], ['V11', 2342000, 79, true], ['V2', 2475000, 71, true], ['V5', 2198000, 52, false], ['V6', 2520000, 66, true]], 'Pending Principal Approval', 'V3');
  tn('2026-11-27', '004', 'Annual maintenance of electrical installations', 'Comprehensive annual maintenance contract for HT/LT installations and generators.', 880000, [['V2', 842000, 0, true], ['V11', 861500, 0, true]], 'Published');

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
      d.collections.push({ id, receiptNo, studentId: s.id, date, amount, mode, description });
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
    d.expenses.push({ id, expNo, date, category, description, amount, vendor, document: `${expNo.replace(/\//g, '-')}.jpg`, remarks: '', status, history });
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

  // --- bank statements: everything up to 25 Nov has cleared; a few lines are left to reconcile ---
  d.journals.forEach(j => {
    const bank = BANK_OF[j.fund];
    const line = j.lines.find(l => l.account === bank);
    if (!line || j.kind === 'Opening') return;
    const amount = line.debit - line.credit;
    const cleared = j.date <= '2026-11-25';
    if (cleared) d.bankLines.push({ id: b.id('BL'), fund: j.fund, date: addDays(j.date, j.kind === 'Payment' ? 1 : 0), description: (amount > 0 ? 'CR ' : 'DR ') + j.narration.slice(0, 46).toUpperCase(), amount, matchedJournalId: j.id });
  });
  d.bankLines.push({ id: b.id('BL'), fund: 'COLLEGE', date: '2026-09-30', description: 'CR SB INTEREST FOR HALF YEAR', amount: 13580 });
  d.bankLines.push({ id: b.id('BL'), fund: 'COLLEGE', date: '2026-10-03', description: 'DR SMS AND LEDGER FOLIO CHARGES', amount: -1180 });
  d.bankLines.push({ id: b.id('BL'), fund: 'HOSTEL', date: '2026-09-30', description: 'CR SB INTEREST FOR HALF YEAR', amount: 2140 });
  d.bankLines.sort((x, y) => x.date.localeCompare(y.date));
  b.doc('College-account-statement-Apr-Nov-2026.csv', 'Bank Statements', '2026-11-30', 'College account', 'ACCOUNTANT', ['ACCOUNTANT', 'PRINCIPAL']);
  b.doc('Hostel-account-statement-Apr-Nov-2026.csv', 'Bank Statements', '2026-11-30', 'Hostel account', 'ACCOUNTANT', ['ACCOUNTANT', 'PRINCIPAL', 'WARDEN']);
  d.bills.filter(x => x.document).slice(-14).forEach(x => b.doc(x.document!, 'Payments and Invoices', x.date, x.billNo, 'ACCOUNTANT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']));
  d.expenses.slice(-8).forEach(x => b.doc(x.document!, 'Hostel Payments', x.date, x.expNo, 'WARDEN', ['WARDEN', 'PRINCIPAL']));

  // --- unread notifications waiting in each inbox ---
  b.note('2026-12-06', 'PRINCIPAL', 'Budget awaiting approval', 'Q3 revised budget was submitted by the Superintendent.', '/principal/approvals?tab=budgets');
  b.note('2026-12-05', 'PRINCIPAL', 'Payments awaiting approval', '4 verified payments are waiting for your decision.', '/principal/approvals?tab=bills');
  b.note('2026-12-05', 'PRINCIPAL', 'Purchase awaiting approval', 'PR for 40 lab computers was verified and forwarded.', '/principal/approvals?tab=purchases');
  b.note('2026-12-04', 'PRINCIPAL', 'Tender awaiting approval', 'Hostel block roof repair: comparative statement is ready.', '/principal/approvals?tab=tenders');
  b.note('2026-12-07', 'PRINCIPAL', 'Hostel payment awaiting approval', '3 hostel payments were submitted by the Warden.', '/principal/approvals?tab=hostel');
  b.note('2026-12-06', 'SUPERINTENDENT', 'New payments awaiting verification', '3 payments were submitted by the Accountant.', '/superintendent/payments');
  b.note('2026-12-06', 'SUPERINTENDENT', 'Purchase request submitted', 'Workshop safety equipment needs verification.', '/superintendent/purchases');
  b.note('2026-10-09', 'PRINCIPAL', 'New government sanction recorded', 'Q3 sanction of ₹1,20,00,000 was posted to the college account.', '/principal/receipts', true);
  b.note('2026-12-04', 'ACCOUNTANT', 'Payments approved', '2 payments were approved by the Principal and are ready to pay.', '/accountant/payments');
  b.note('2026-12-02', 'ACCOUNTANT', 'Payment returned', 'Sports day trophies payment was returned for correction.', '/accountant/payments');
  b.note('2026-07-16', 'ACCOUNTANT', 'Budget approved', 'Q2 revised budget was approved by the Principal.', '/accountant/budget', true);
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
  d.collections.push({ id, receiptNo, studentId: s.id, date: '2026-04-06', amount: 800, mode: 'Cash', description: 'Mess charges' });
  b.journal('2026-04-06', 'Receipt', 'HOSTEL', `${receiptNo} · ${s.name} · Mess charges`, 'Collection', id, [
    { account: ACC.HOSTEL_BANK, debit: 800, credit: 0 }, { account: ACC.HOSTEL_FEES, debit: 0, credit: 800 },
  ]);
  const xid = b.id('X');
  const history: HistoryEvent[] = [];
  b.ev('Hostel expense', xid, history, '2026-04-06', 'WARDEN', 'Submitted for Principal approval');
  d.expenses.push({ id: xid, expNo: b.num('HX/26-27/'), date: '2026-04-06', category: 'Food and Groceries', description: 'Rice and dal for the day', amount: 300, vendor: 'Sri Murugan Stores', document: 'HX-26-27-0001.jpg', remarks: '', status: 'Pending Principal Approval', history });
  b.note('2026-04-06', 'PRINCIPAL', 'Hostel payment awaiting approval', 'Rice and dal for the day · ₹300 was submitted by the Warden.', '/principal/approvals?tab=hostel');
  b.note('2026-04-06', 'WARDEN', 'Receipt recorded', `${receiptNo} · ₹800 from ${s.name}.`, '/warden/receipts');
}

/** The default: last year's balances brought forward and the first quarter's sanction received. Nothing else has happened yet. */
function freshStart(b: Builder) {
  base(b, 660000);
  const id = b.id('S');
  const history: HistoryEvent[] = [];
  const refNo = 'HE/TE/2026/Q1/0412';
  b.ev('Sanction', id, history, '2026-04-03', 'ACCOUNTANT', 'Sanction recorded and posted');
  b.d.sanctions.push({ id, fy: '2026-27', quarter: 1, refNo, date: '2026-04-03', department: 'Higher Education Department', amount: 12000000, bankAccount: 'College account', document: 'Sanction-order-Q1.pdf', remarks: 'Quarter 1 release for FY 2026-27.', status: 'Posted', history });
  b.journal('2026-04-03', 'Receipt', 'COLLEGE', `Government sanction Q1 · ${refNo}`, 'Sanction', id, [
    { account: ACC.COLLEGE_BANK, debit: 12000000, credit: 0 }, { account: ACC.SANCTION, debit: 0, credit: 12000000 },
  ]);
  b.doc('Sanction-order-Q1.pdf', 'Government Sanction Orders', '2026-04-03', refNo, 'ACCOUNTANT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']);
  b.note('2026-04-03', 'PRINCIPAL', 'New government sanction recorded', 'Q1 sanction of ₹1,20,00,000 was posted to the college account.', '/principal/receipts');
}

export function buildScenario(id: ScenarioId): Data {
  const b = new Builder();
  if (id === 'loaded') loaded(b);
  else if (id === 'hostel') hostelExample(b);
  else freshStart(b);
  return b.d;
}
