// Test fixtures for the engine tests only (src/lib/engine.test.mjs). The app never loads these: the demo starts
// with opening balances only (seed.ts). A mid-year college with every kind of entry, and the hostel ₹800 / ₹300 example.
// Every person, vendor, reference number and amount here is invented.
import type { Bill, BillStatus, Data, Fund, HistoryEvent, Role, Student } from './types';
import { ACC, BLOCK_GRANT, Builder, HEAD_DEFS, INSTALMENT, L, MAIN_HOSTEL, base, expenseAccount, headId } from './seed';
import { addDays } from './format';
import { billDebit, receiptCredit } from './selectors';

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
  b.journal(date, 'Receipt', fund, `${receiptNo} · ${h.name} · ${from}`, 'Receipt', id, [{ account: b.bank(fund), debit: amount, credit: 0 }, { account: receiptCredit(b.d, fund, h), debit: 0, credit: amount }]);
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
    const j = b.journal(payDate, 'Payment', fund, `${billNo} · ${vendor} · ${description}`, 'Payment', id, [{ account: billDebit(b.d, bill), debit: amount, credit: 0 }, { account: b.bank(fund), debit: 0, credit: amount }]);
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
  otherBill(b, '2026-04-27', 'A-CAU', 'Refund of deposits', 'Students who completed the course', 'Caution deposit refunds to the outgoing batch', 96000);
  otherBill(b, '2026-04-21', 'A-EMD', 'Refund of deposits', 'Unsuccessful bidders', 'Earnest money deposits returned after the tender was awarded', 200000);
  otherBill(b, '2026-06-12', 'A-AUE', 'Remittance to university', 'Anna University', 'Examination fees remitted for the April and May examinations', 3040000);
  otherBill(b, '2026-11-17', 'A-AUE', 'Remittance to university', 'Anna University', 'Examination fees remitted for the November and December examinations', 2660000);
  otherBill(b, '2026-07-11', 'A-GSQ', 'Scholarships and stipends', 'Students under the 7.5% quota', 'Fee support passed on for 2026-27', 1800000);
  ['2026-05-08', '2026-07-08', '2026-09-08', '2026-11-09'].forEach(date => otherBill(b, date, 'A-PGA', 'Scholarships and stipends', 'PG students', 'PG assistantship for two months', 42000));
  otherBill(b, '2026-10-13', 'A-INC', 'Honorarium and remuneration', 'Coaching faculty', 'Intensive coaching classes, odd semester', 104000);
  otherBill(b, '2026-07-19', 'A-SIS', 'Amounts passed on', 'Insurance company', 'Students group insurance premium for the year', 70000);
  otherBill(b, '2026-12-06', 'A-CTC', 'Purchases', 'Sri Balaji Scientific Company', 'Consumables for the material testing lab', 38500, 'Pending Verification');
  otherBill(b, '2026-12-07', 'A-SPF', 'Student activities', 'Marutham Sports', 'Inter-department sports meet', 46000, 'Draft');

  // consultancy income is shared out to the four funds
  transfer(b, '2026-07-10', 'A-CTC', 'A-DEP', 120000, 'Share of consultancy income, April to June');
  transfer(b, '2026-07-10', 'A-CTC', 'A-MNT', 120000, 'Share of consultancy income, April to June');
  transfer(b, '2026-07-10', 'A-CTC', 'A-SDF', 240000, 'Share of consultancy income, April to June');
  transfer(b, '2026-07-10', 'A-CTC', 'A-CRP', 300000, 'Share of consultancy income, April to June');

  // --- purchases: every one goes need → tender → award → order ---
  type Stage = Data['purchases'][number]['status'];
  const ORDER: Stage[] = ['Draft', 'Need Verification', 'Need Approval', 'Ready to Tender', 'Tender Open', 'Award Verification', 'Award Approval', 'Ordered', 'Received'];
  const pr = (date: string, headCode: string, title: string, justification: string, items: [string, number, number][], status: Stage,
    tender?: { scope: string; bids: [string, number, number, boolean][]; recommended?: string }) => {
    const id = b.id('PR');
    const history: HistoryEvent[] = [];
    const at = (k: Stage) => ORDER.indexOf(status) >= ORDER.indexOf(k);
    const p: Data['purchases'][number] = { id, reqNo: b.num('PR-'), date, headId: headId(headCode), title, justification, items: items.map(([name, qty, rate]) => ({ name, qty, rate })), status, history };
    b.ev('Purchase', id, history, date, 'ACCOUNTANT', at('Need Verification') ? 'Requisition submitted for verification' : 'Requisition drafted');
    if (at('Need Approval')) b.ev('Purchase', id, history, addDays(date, 1), 'SUPERINTENDENT', 'Need verified and forwarded to Principal', 'Budget available under the head.');
    if (at('Ready to Tender')) b.ev('Purchase', id, history, addDays(date, 2), 'PRINCIPAL', 'Need approved');
    if (at('Tender Open') && tender) {
      const refNo = b.num('TPG/TN/26-27/', 2);
      p.tender = { refNo, published: addDays(date, 3), deadline: addDays(date, 24), scope: tender.scope, eligibility: 'Registered suppliers who have completed three similar supplies or works in the last five years.', bids: tender.bids.map(([vendorId, amount, technicalScore, qualified]) => ({ vendorId, amount, technicalScore, qualified })) };
      b.ev('Purchase', id, history, addDays(date, 3), 'ACCOUNTANT', `Tender ${refNo} published`);
      b.doc(`${refNo.replace(/\//g, '-')}-notice.pdf`, 'Tender Documents', addDays(date, 3), refNo, 'ACCOUNTANT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']);
      if (at('Award Verification')) { p.tender.recommendedVendorId = tender.recommended; b.ev('Purchase', id, history, addDays(date, 25), 'ACCOUNTANT', 'Bid evaluation sent for review'); }
      if (at('Award Approval')) b.ev('Purchase', id, history, addDays(date, 26), 'SUPERINTENDENT', 'Bid evaluation verified and forwarded to Principal');
      if (at('Ordered')) {
        const bid = p.tender.bids.find(x => x.vendorId === tender.recommended)!;
        p.award = { vendorId: bid.vendorId, amount: bid.amount, poNo: b.num('PO-'), date: addDays(date, 28) };
        b.ev('Purchase', id, history, p.award.date, 'PRINCIPAL', 'Tender approved and awarded');
        b.ev('Purchase', id, history, p.award.date, 'PRINCIPAL', `Purchase order ${p.award.poNo} issued`);
      }
      if (at('Received')) { p.grnDate = addDays(date, 40); b.ev('Purchase', id, history, p.grnDate, 'ACCOUNTANT', 'Goods received and recorded'); }
    }
    d.purchases.push(p);
  };
  pr('2026-07-20', '19 01', 'Supply and installation of a CNC trainer lathe', 'The workshop has no CNC machine for the revised syllabus.', [['CNC trainer lathe with tooling, installation and training', 1, 1250000]], 'Received',
    { scope: 'One CNC trainer lathe with tooling, installation and training for the workshop.', bids: [['V1', 1098000, 82, true], ['V13', 1152000, 76, true], ['V14', 1296000, 58, false]], recommended: 'V1' });
  pr('2026-09-14', '05 05', 'Laboratory stools, 60 nos', 'Existing stools in the chemistry lab are damaged.', [['Revolving lab stool', 60, 2400]], 'Ordered',
    { scope: 'Supply of 60 revolving laboratory stools, steel frame, height adjustable.', bids: [['V5', 144000, 0, true], ['V18', 151200, 0, true]], recommended: 'V5' });
  pr('2026-10-28', '19 01', 'Supply of a compression testing machine, 2000 kN', 'The concrete lab machine is beyond repair.', [['Digital compression testing machine, 2000 kN, with accessories', 1, 1200000]], 'Award Approval',
    { scope: 'One digital compression testing machine with accessories for the concrete lab.', bids: [['V1', 1143000, 84, true], ['V13', 1171000, 79, true], ['V14', 1237500, 71, true], ['V11', 1099000, 52, false], ['V23', 1260000, 66, true]], recommended: 'V1' });
  pr('2026-11-08', '76 01', '40 lab computers', 'Computer centre systems are over eight years old and fail during practical examinations.', [['Desktop computer, i5, 16 GB', 40, 44500], ['Network switch, 24 port', 2, 40000]], 'Award Approval',
    { scope: 'Supply and installation of 40 desktop computers and two 24-port network switches.', bids: [['V6', 1860000, 80, true], ['V19', 1942000, 78, true], ['V20', 1988500, 74, true]], recommended: 'V6' });
  pr('2026-11-20', '19 02', 'Annual maintenance of electrical installations', 'The previous contract ends in December.', [['Comprehensive annual maintenance, HT/LT installations and generators', 1, 880000]], 'Tender Open',
    { scope: 'Comprehensive annual maintenance contract for HT/LT installations and generators.', bids: [['V2', 842000, 0, true], ['V15', 861500, 0, true]] });
  pr('2026-12-02', '05 05', 'Library book racks, 12 nos', 'New arrivals have no shelf space.', [['Steel book rack, 6 shelves', 12, 18500]], 'Ready to Tender');
  pr('2026-12-06', '47 01', 'Workshop safety equipment', 'Annual replacement of gloves, goggles and aprons.', [['Safety goggles', 120, 180], ['Leather gloves, pair', 120, 260], ['Workshop apron', 120, 420]], 'Need Verification');
  pr('2026-12-07', '47 01', 'Gym equipment', 'Students have asked for a basic gym.', [['Multi-gym station', 1, 185000], ['Dumbbell set', 4, 9500]], 'Draft');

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
    // entered by the Hostel accountant, verified by the Warden, decided by the Principal, paid by the Hostel accountant
    b.ev('Hostel expense', id, history, date, 'HOSTEL_ACCOUNTANT', 'Submitted for verification');
    if (status !== 'Pending Verification') b.ev('Hostel expense', id, history, date, 'WARDEN', 'Verified and forwarded to Principal');
    let payment: Data['expenses'][number]['payment'];
    if (status === 'Approved' || status === 'Paid') b.ev('Hostel expense', id, history, addDays(date, 1), 'PRINCIPAL', 'Approved');
    if (status === 'Paid') {
      const at = addDays(date, 2);
      const j = b.journal(at, 'Payment', 'HOSTEL', `${expNo} · ${category} · ${description}`, 'Expense', id, [
        { account: ACC.HOSTEL_EXPENSE, debit: amount, credit: 0 }, { account: ACC.HOSTEL_BANK, debit: 0, credit: amount },
      ]);
      payment = { date: at, mode: 'NEFT', ref: `HNEFT${at.replace(/-/g, '').slice(2)}${id.replace(/\D/g, '')}`, voucherNo: j.voucherNo };
      b.ev('Hostel expense', id, history, at, 'HOSTEL_ACCOUNTANT', 'Payment processed and posted', `Voucher ${j.voucherNo}`);
    }
    if (status === 'Returned') b.ev('Hostel expense', id, history, addDays(date, 1), 'PRINCIPAL', 'Returned for correction', remarks);
    if (status === 'Rejected') b.ev('Hostel expense', id, history, addDays(date, 1), 'PRINCIPAL', 'Rejected', remarks);
    d.expenses.push({ fund: MAIN_HOSTEL, id, expNo, date, category, description, amount, vendor, document: `${expNo.replace(/\//g, '-')}.jpg`, remarks: '', status, history, payment });
  };
  monthStart.forEach((m, i) => {
    hx(`${m}-05`, 'Food and Groceries', `Provisions for ${monthName[i]}`, 140000, 'Sri Murugan Stores', 'Paid');
    hx(`${m}-08`, 'Vegetables', `Vegetables for ${monthName[i]}`, 30000, 'Uzhavar Sandhai', 'Paid');
    hx(`${m}-10`, 'Milk', `Milk supply for ${monthName[i]}`, 20000, 'Aavin Booth', 'Paid');
    hx(`${m}-12`, 'Gas', `LPG cylinders for ${monthName[i]}`, 15000, 'Indane Gas Agency', 'Paid');
    hx(`${m}-21`, 'Electricity', `Hostel electricity for ${monthName[i]}`, 20000, 'TANGEDCO', 'Paid');
  });
  hx('2026-05-15', 'Maintenance', 'Water purifier replacement, Boys Hostel A', 45000, 'Pothigai Engineering Services', 'Paid');
  hx('2026-08-18', 'Maintenance', 'Kitchen exhaust and chimney repair', 40000, 'Pothigai Engineering Services', 'Paid');
  hx('2026-10-22', 'Maintenance', 'Bathroom door repairs, Girls Hostel', 35000, 'Annai Constructions', 'Paid');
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
  b.doc('Hostel-account-1-statement-Apr-Nov-2026.csv', 'Bank Statements', '2026-11-30', 'Hostel account 1', 'HOSTEL_ACCOUNTANT', ['HOSTEL_ACCOUNTANT', 'WARDEN', 'PRINCIPAL']);
  d.bills.filter(x => x.document).slice(-14).forEach(x => b.doc(x.document!, 'Payments and Invoices', x.date, x.billNo, 'ACCOUNTANT', ['ACCOUNTANT', 'SUPERINTENDENT', 'PRINCIPAL']));
  d.expenses.slice(-8).forEach(x => b.doc(x.document!, 'Hostel Payments', x.date, x.expNo, 'HOSTEL_ACCOUNTANT', ['HOSTEL_ACCOUNTANT', 'WARDEN', 'PRINCIPAL']));

  // --- unread notifications waiting in each inbox ---
  b.note('2026-12-06', 'PRINCIPAL', 'Budget awaiting approval', 'Revised budget after the 3rd instalment was submitted by the Superintendent.', '/principal/approvals?tab=budgets');
  b.note('2026-12-05', 'PRINCIPAL', 'Payments awaiting approval', '4 verified payments are waiting for your decision.', '/principal/approvals?tab=bills');
  b.note('2026-12-05', 'PRINCIPAL', 'Tender award awaiting approval', '40 lab computers: the bid evaluation was verified and forwarded.', '/principal/approvals?tab=purchases');
  b.note('2026-12-04', 'PRINCIPAL', 'Tender award awaiting approval', 'Compression testing machine: comparative statement is ready.', '/principal/approvals?tab=purchases');
  b.note('2026-12-05', 'PRINCIPAL', 'Re-appropriation awaiting your order', '₹1,50,000 from Furniture to Machinery and Equipment · Maintenance.', '/principal/approvals?tab=reapp');
  b.note('2026-12-07', 'PRINCIPAL', 'Hostel payment awaiting approval', '3 hostel payments were verified by the Warden.', '/principal/approvals?tab=hostel');
  b.note('2026-12-06', 'SUPERINTENDENT', 'New payments awaiting verification', '4 payments were submitted by the Assistant.', '/superintendent/payments');
  b.note('2026-12-06', 'SUPERINTENDENT', 'Purchase need to verify', 'Workshop safety equipment needs verification.', '/superintendent/purchases');
  b.note('2026-10-09', 'PRINCIPAL', 'Block Grant instalment recorded', '3rd instalment of ₹1,20,00,000 was posted to the Block Grant account.', '/principal/receipts-payments', true);
  b.note('2026-12-04', 'ACCOUNTANT', 'Payments approved', '2 payments were approved by the Principal and are ready to pay.', '/accountant/payments');
  b.note('2026-12-02', 'ACCOUNTANT', 'Payment returned', 'Sports day trophies payment was returned for correction.', '/accountant/payments');
  b.note('2026-07-16', 'ACCOUNTANT', 'Budget approved', 'Revised budget after the 2nd instalment was approved by the Principal.', '/accountant/budget', true);
  b.note('2026-12-03', 'HOSTEL_ACCOUNTANT', 'Hostel payment returned', 'Steel plates and tumblers: attach the quotation and resubmit.', '/hostel-accountant/payments?tab=returned');
  b.note('2026-11-29', 'HOSTEL_ACCOUNTANT', 'Hostel payment rejected', 'Diwali celebration sweets was rejected.', '/hostel-accountant/payments');
  b.note('2026-11-23', 'HOSTEL_ACCOUNTANT', 'Hostel payment approved', 'Hostel electricity for November was approved.', '/hostel-accountant/payments', true);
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
  b.ev('Hostel expense', xid, history, '2026-04-06', 'HOSTEL_ACCOUNTANT', 'Submitted for verification');
  b.ev('Hostel expense', xid, history, '2026-04-06', 'WARDEN', 'Verified and forwarded to Principal');
  d.expenses.push({ fund: MAIN_HOSTEL, id: xid, expNo: b.num('HX/26-27/'), date: '2026-04-06', category: 'Food and Groceries', description: 'Rice and dal for the day', amount: 300, vendor: 'Sri Murugan Stores', document: 'HX-26-27-0001.jpg', remarks: '', status: 'Pending Principal Approval', history });
  b.note('2026-04-06', 'PRINCIPAL', 'Hostel payment awaiting approval', 'Rice and dal for the day · ₹300 was verified by the Warden.', '/principal/approvals?tab=hostel');
  b.note('2026-04-06', 'HOSTEL_ACCOUNTANT', 'Receipt recorded', `${receiptNo} · ₹800 from ${s.name}.`, '/hostel-accountant/receipts');
}

export type FixtureId = 'loaded' | 'hostel';
/** Today's date in each fixture. */
export const FIXTURE_TODAY: Record<FixtureId, string> = { loaded: '2026-12-07', hostel: '2026-04-06' };
export function buildFixture(id: FixtureId): Data {
  const b = new Builder();
  if (id === 'loaded') loaded(b); else hostelExample(b);
  return b.d;
}
