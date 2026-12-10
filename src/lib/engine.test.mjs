// Headless check of the engine: runs the real store through the main workflows and asserts the books.
// Run with: npx tsx src/lib/engine.test.mjs   (or: node --import tsx src/lib/engine.test.mjs)
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const { useStore } = await import('./store.ts');
const sel = await import('./selectors.ts');
const { inr } = await import('./format.ts');

let failed = 0;
const eq = (label, got, want) => { const ok = got === want; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${got}, want ${want}`}`); };
const yes = (label, cond, extra = '') => eq(label + (cond ? '' : ' ' + extra), !!cond, true);
const S = () => useStore.getState();
const as = role => S().switchRole(role);
const allChecks = label => { const bad = sel.checks(S()).filter(c => !c.ok); yes(`${label}: all ${sel.checks(S()).length} book checks pass`, bad.length === 0, bad.map(b => b.label).join(' | ')); };

// ── fresh start: only opening balances and the first sanction; everything else is zero ──
S().login('PRINCIPAL');
{
  const c = sel.fundSummary(S(), 'COLLEGE'), h = sel.fundSummary(S(), 'HOSTEL');
  eq('fresh: college opening', c.opening, 5580000);
  eq('fresh: college sanctioned', c.moneyIn, 12000000);
  eq('fresh: college spent', c.spent, 0);
  eq('fresh: college balance', c.balance, 17580000);
  eq('fresh: hostel opening', h.opening, 660000);
  eq('fresh: hostel collection', h.moneyIn, 0);
  eq('fresh: hostel spent', h.spent, 0);
  eq('fresh: no bills, budgets, collections or expenses', S().bills.length + S().budgets.length + S().collections.length + S().expenses.length + S().purchases.length + S().tenders.length, 0);
  eq('fresh: nothing waiting for the Principal', sel.principalQueue(S(), S().today).length, 0);
  allChecks('fresh start');
}

// ── loaded scenario matches the approved design figures ──
S().loadScenario('loaded');
let col = sel.fundSummary(S(), 'COLLEGE'), hos = sel.fundSummary(S(), 'HOSTEL');
eq('college opening', col.opening, 5580000);
eq('college sanctioned', col.moneyIn, 36000000);
eq('college spent', col.spent, 27580000);
eq('college balance', col.balance, 14000000);
eq('hostel opening', hos.opening, 660000);
eq('hostel collection', hos.moneyIn, 3400000);
eq('hostel spent', hos.spent, 1920000);
eq('hostel balance', hos.balance, 2140000);
eq('approved budget', sel.approvedBudgetTotal(S()), 42500000);
eq('students', S().students.length, 30);
yes('at least 20 bills', S().bills.length >= 20);
allChecks('loaded');
const q0 = sel.principalQueue(S(), S().today);
eq('principal queue size', q0.length, 4 + 1 + 1 + 1 + 3);

// ── permissions: a role cannot do another role's work ──
as('ACCOUNTANT');
const anyPending = S().bills.find(b => b.status === 'Pending Principal Approval');
yes('accountant cannot approve a bill', !S().decideBill(anyPending.id, 'approve', '').ok);
yes('accountant cannot create a budget', !S().saveBudget({ title: 'x', quarter: 3, kind: 'Revised', sanctionRef: '', lines: [{ headId: 'H001', amount: 1000 }], remarks: '' }).ok);
as('WARDEN');
yes('warden cannot record a sanction', !S().saveSanction({ quarter: 4, refNo: 'X', date: S().today, department: 'd', amount: 1, contra: 1, remarks: '' }).ok);

// ── bill: accountant → superintendent → principal → payment → ledger ──
as('ACCOUNTANT');
const before = sel.headRow(S(), 'H005');
yes('bill over available budget is refused', !S().saveBill({ date: S().today, headId: 'H005', subhead: 'Equipment', vendor: 'Test Vendor', invoiceNo: 'T-1', description: 'Too large', amount: before.available + 1, contra: before.available + 1, tax: 0, remarks: '' }).ok);
const r1 = S().saveBill({ date: S().today, headId: 'H005', subhead: 'Equipment', vendor: 'Test Vendor', invoiceNo: 'T-2', description: 'Spectrum analyser', amount: 250000, contra: 250000, tax: 38136, remarks: '' });
yes('bill draft saved', r1.ok);
yes('duplicate invoice refused', !S().saveBill({ date: S().today, headId: 'H005', subhead: 'Equipment', vendor: 'Test Vendor', invoiceNo: 'T-2', description: 'dup', amount: 100, contra: 100, tax: 0, remarks: '' }).ok);
yes('bill submitted', S().submitBill(r1.id).ok);
eq('commitment reserved', sel.headRow(S(), 'H005').committed, before.committed + 250000);
yes('accountant cannot pay before approval', !S().payBill(r1.id, { mode: 'NEFT', ref: 'X1' }).ok);
as('SUPERINTENDENT');
yes('return needs remarks', !S().verifyBill(r1.id, 'return', '').ok);
yes('superintendent verifies', S().verifyBill(r1.id, 'approve', 'Checked.').ok);
as('PRINCIPAL');
yes('principal approves', S().decideBill(r1.id, 'approve', '').ok);
eq('approved is not paid: college spent unchanged', sel.fundSummary(S(), 'COLLEGE').spent, 27580000);
as('ACCOUNTANT');
yes('payment needs a reference', !S().payBill(r1.id, { mode: 'NEFT', ref: '' }).ok);
yes('accountant pays', S().payBill(r1.id, { mode: 'NEFT', ref: 'NEFT000123' }).ok);
eq('college spent after payment', sel.fundSummary(S(), 'COLLEGE').spent, 27580000 + 250000);
eq('head paid after payment', sel.headRow(S(), 'H005').paid, before.paid + 250000);
eq('commitment released', sel.headRow(S(), 'H005').committed, before.committed);
yes('cannot pay twice', !S().payBill(r1.id, { mode: 'NEFT', ref: 'NEFT000124' }).ok);
allChecks('after bill flow');

// ── budget: only approved allocations count ──
const allocBefore = sel.headRow(S(), 'H006').allocated;
as('PRINCIPAL');
const q3 = S().budgets.find(b => b.status === 'Submitted');
eq('submitted budget does not count yet', sel.headRow(S(), 'H006').allocated, allocBefore);
yes('principal approves budget', S().decideBudget(q3.id, 'approve', '').ok);
eq('approved budget now counts', sel.headRow(S(), 'H006').allocated, allocBefore + 350000);

// ── sanction: draft does not hit the ledger, posting does ──
as('ACCOUNTANT');
const s1 = S().saveSanction({ quarter: 4, refNo: 'HE/TE/2027/Q4/0021', date: S().today, department: 'Higher Education Department', amount: 12000000, contra: 12000000, remarks: '' });
eq('draft sanction not in ledger', sel.fundSummary(S(), 'COLLEGE').moneyIn, 36000000);
yes('duplicate sanction ref refused', !S().saveSanction({ quarter: 4, refNo: 'HE/TE/2027/Q4/0021', date: S().today, department: 'x', amount: 5, contra: 5, remarks: '' }).ok);
yes('sanction posted', S().postSanction(s1.id).ok);
eq('posted sanction in ledger', sel.fundSummary(S(), 'COLLEGE').moneyIn, 48000000);
allChecks('after sanction and budget');

// ── hostel example: ₹800 in, ₹300 submitted, ₹500 free ──
S().loadScenario('hostel');
as('WARDEN');
hos = sel.fundSummary(S(), 'HOSTEL');
eq('hostel example: collection', hos.moneyIn, 800);
eq('hostel example: pending', hos.pending, 300);
eq('hostel example: available', hos.available, 500);
eq('hostel example: nothing posted as spent', hos.spent, 0);
yes('cannot spend the same balance twice (₹600 refused)', !S().submitExpense({ category: 'Milk', description: 'Milk', amount: 600, contra: 600, vendor: 'Aavin', remarks: '' }).ok);
yes('₹500 is allowed', S().submitExpense({ category: 'Milk', description: 'Milk', amount: 500, contra: 500, vendor: 'Aavin', remarks: '' }).ok);
eq('available now zero', sel.fundSummary(S(), 'HOSTEL').available, 0);
as('PRINCIPAL');
const [x300, x500] = S().expenses;
yes('principal approves ₹300', S().decideExpense(x300.id, 'approve', '').ok);
yes('principal rejects ₹500 with remarks', S().decideExpense(x500.id, 'reject', 'Not needed this week.').ok);
hos = sel.fundSummary(S(), 'HOSTEL');
eq('after approval: spent', hos.spent, 300);
eq('after approval: balance', hos.balance, 500);
eq('rejected expense not posted: pending', hos.pending, 0);
as('WARDEN');
const st = S().students[1];
yes('collection recorded', S().recordCollection({ studentId: st.id, amount: 1200, contra: 1200, mode: 'UPI', description: 'Mess charges' }).ok);
eq('balance after second collection', sel.fundSummary(S(), 'HOSTEL').balance, 1700);
allChecks('hostel example');

// ── fresh year: no budget means no bills ──
S().loadScenario('fresh');
as('ACCOUNTANT');
yes('fresh year: bill refused without approved budget', !S().saveBill({ date: S().today, headId: 'H001', subhead: '', vendor: 'V', invoiceNo: '1', description: 'x', amount: 100, contra: 100, tax: 0, remarks: '' }).ok);
allChecks('fresh');

// ── receipts: any number of heads, one head per receipt, drafts do not touch the books ──
{
  const before = sel.fundSummary(S(), 'COLLEGE');
  yes('warden cannot add a college receipt head', (as('WARDEN'), !S().addReceiptHead('COLLEGE', 'Donations').ok));
  as('ACCOUNTANT');
  const h1 = S().addReceiptHead('COLLEGE', 'Donations'), h2 = S().addReceiptHead('COLLEGE', 'Tuition fees'), h3 = S().addReceiptHead('COLLEGE', 'Rent and lease');
  yes('accountant adds three receipt heads', h1.ok && h2.ok && h3.ok);
  yes('same head name refused', !S().addReceiptHead('COLLEGE', 'donations').ok);
  const base = { fund: 'COLLEGE', date: S().today, mode: 'Bank transfer', refNo: 'UTR-1', description: 'Alumni association', document: 'receipt.pdf' };
  yes('receipt needs a payer', !S().saveReceipt({ ...base, headId: h1.id, from: ' ', amount: 50000, contra: 50000 }).ok);
  yes('grant head is not saved as a plain receipt', !S().saveReceipt({ ...base, headId: 'RH-GRANT', from: 'Government', amount: 50000, contra: 50000 }).ok);
  const r = S().saveReceipt({ ...base, headId: h1.id, from: 'Alumni association', amount: 50000, contra: 50000 });
  yes('receipt draft saved', r.ok);
  eq('draft receipt does not change the balance', sel.fundSummary(S(), 'COLLEGE').balance, before.balance);
  yes('draft can be edited', S().saveReceipt({ ...base, headId: h1.id, from: 'Alumni association', amount: 75000, contra: 75000 }, r.id).ok);
  yes('warden cannot record a college receipt', (as('WARDEN'), !S().postReceipt(r.id).ok));
  as('ACCOUNTANT');
  yes('receipt recorded', S().postReceipt(r.id).ok);
  yes('recorded receipt cannot be recorded twice', !S().postReceipt(r.id).ok);
  yes('recorded receipt cannot be edited', !S().saveReceipt({ ...base, headId: h1.id, from: 'X', amount: 1, contra: 1 }, r.id).ok);
  eq('balance rises by the receipt', sel.fundSummary(S(), 'COLLEGE').balance, before.balance + 75000);
  const byHead = sel.receiptsByHead(S(), 'COLLEGE');
  eq('receipts by head: donations', byHead.find(x => x.headId === h1.id).amount, 75000);
  eq('receipts by head: government grant', byHead.find(x => x.headId === 'RH-GRANT').amount, 12000000);
  const rp = sel.receiptsPaymentsAccount(S(), 'COLLEGE');
  eq('receipts and payments account: opening', rp.opening, 5580000);
  eq('receipts and payments account: receipts', rp.totalReceipts, 12075000);
  eq('receipts and payments account: closing equals bank balance', rp.closing, sel.fundSummary(S(), 'COLLEGE').balance);
  eq('receipts and payments account: both sides agree', rp.opening + rp.totalReceipts, rp.totalPayments + rp.closing);
  yes('principal is told about the receipt', S().notifications.some(n => n.to === 'PRINCIPAL' && n.title === 'New receipt recorded'));
  // hostel: a head collected from students, and one that is not
  as('WARDEN');
  const hb = sel.fundSummary(S(), 'HOSTEL').balance;
  const mess = S().addReceiptHead('HOSTEL', 'Mess charges', true), guest = S().addReceiptHead('HOSTEL', 'Guest charges');
  yes('warden adds two hostel heads', mess.ok && guest.ok);
  yes('student receipt under the new head', S().recordCollection({ studentId: S().students[0].id, amount: 900, contra: 900, mode: 'Cash', description: '', headId: mess.id, document: 'slip.jpg' }).ok);
  const g = S().saveReceipt({ fund: 'HOSTEL', headId: guest.id, date: S().today, from: 'Visiting faculty', amount: 400, contra: 400, mode: 'Cash', refNo: '', description: 'Two nights' });
  yes('hostel receipt not from a student', g.ok && S().postReceipt(g.id).ok);
  eq('hostel balance after both receipts', sel.fundSummary(S(), 'HOSTEL').balance, hb + 1300);
  eq('hostel receipt rows', sel.receiptRows(S(), 'HOSTEL').filter(x => x.status === 'Posted').reduce((a, x) => a + x.amount, 0), sel.receiptsPaymentsAccount(S(), 'HOSTEL').totalReceipts);
  // hostel payment heads can be added too, and a payment must sit under one of them
  yes('accountant cannot add a hostel payment head', (as('ACCOUNTANT'), !S().addPaymentHead('Staff wages').ok));
  as('WARDEN');
  yes('warden adds a payment head', S().addPaymentHead('Staff wages').ok);
  yes('same payment head refused', !S().addPaymentHead('staff wages').ok);
  yes('payment under an unknown head refused', !S().submitExpense({ category: 'No such head', description: 'x', amount: 100, contra: 100, vendor: '', remarks: '' }).ok);
  yes('payment under the new head submitted', S().submitExpense({ category: 'Staff wages', description: 'Cook, April wages', amount: 500, contra: 500, vendor: 'Cook', document: 'wage-slip.pdf', remarks: '' }).ok);
  as('PRINCIPAL');
  yes('principal approves it', S().decideExpense(S().expenses.at(-1).id, 'approve', '').ok);
  eq('new head has its own line in the hostel account statement', sel.receiptsPaymentsAccount(S(), 'HOSTEL').payments.find(p => p.label === 'Staff wages')?.amount, 500);
  allChecks('receipts');
}

// ── double entry: every receipt and payment is entered on both sides, and the two sides must agree ──
{
  S().loadScenario('loaded');
  as('ACCOUNTANT');
  const count = () => S().journals.length + S().receipts.length + S().sanctions.length + S().bills.length + S().collections.length + S().expenses.length;
  const start = count();
  const head = S().receiptHeads.find(h => h.fund === 'COLLEGE' && h.kind === 'other');
  const rc = { fund: 'COLLEGE', headId: head.id, date: S().today, from: 'Canteen contractor', mode: 'Cheque', refNo: 'CHQ-9', description: 'Rent' };
  const r0 = S().saveReceipt({ ...rc, amount: 8000, contra: 0 });
  yes('receipt without its credit side is refused', !r0.ok && /credit side/.test(r0.error));
  const r1 = S().saveReceipt({ ...rc, amount: 8000, contra: 800 });
  yes('receipt whose two sides differ is refused', !r1.ok && /do not agree/.test(r1.error));
  const g = { quarter: 4, refNo: 'HE/TE/DE/0001', date: S().today, department: 'Higher Education Department', remarks: '' };
  yes('government grant without its credit side is refused', !S().saveSanction({ ...g, amount: 500000, contra: 0 }).ok);
  yes('government grant whose two sides differ is refused', !S().saveSanction({ ...g, amount: 500000, contra: 50000 }).ok);
  const room = S().heads.map(h => ({ id: h.id, sub: h.subheads[0] ?? '', ...sel.headRow(S(), h.id) })).find(x => x.available >= 1000);
  yes('a budget head with money is available for the test', !!room);
  const pay = { date: S().today, headId: room.id, subhead: room.sub, vendor: 'Double Entry Traders', invoiceNo: 'DE-1', description: 'Stationery', tax: 0, remarks: '' };
  const p0 = S().saveBill({ ...pay, amount: 1000, contra: 0 });
  yes('payment without its debit side is refused', !p0.ok && /debit side/.test(p0.error));
  yes('payment whose two sides differ is refused', !S().saveBill({ ...pay, amount: 1000, contra: 100 }).ok);
  as('WARDEN');
  const st = S().students[0];
  yes('student receipt without its credit side is refused', !S().recordCollection({ studentId: st.id, amount: 700, contra: 0, mode: 'Cash', description: '' }).ok);
  yes('student receipt whose two sides differ is refused', !S().recordCollection({ studentId: st.id, amount: 700, contra: 70, mode: 'Cash', description: '' }).ok);
  const hx = { category: S().expenseHeads[0], description: 'Vegetables', vendor: 'Market', remarks: '' };
  yes('hostel payment without its debit side is refused', !S().submitExpense({ ...hx, amount: 300, contra: 0 }).ok);
  yes('hostel payment whose two sides differ is refused', !S().submitExpense({ ...hx, amount: 300, contra: 30 }).ok);
  eq('nothing was saved or posted by a one-sided entry', count(), start);
  as('ACCOUNTANT');
  const r2 = S().saveReceipt({ ...rc, amount: 8000, contra: 8000 });
  yes('receipt entered on both sides is saved and recorded', r2.ok && S().postReceipt(r2.id).ok);
  const j = S().journals.find(x => x.refType === 'Receipt' && x.refId === r2.id);
  eq('its debit is in the ledger', j.lines.reduce((a, l) => a + l.debit, 0), 8000);
  eq('its credit is in the ledger', j.lines.reduce((a, l) => a + l.credit, 0), 8000);
  const p1 = S().saveBill({ ...pay, amount: 1000, contra: 1000 });
  yes('payment entered on both sides is saved', p1.ok);
  yes('the second side is not kept on the record', !('contra' in S().bills.find(b => b.id === p1.id)) && !('contra' in S().receipts.find(r => r.id === r2.id)));
  allChecks('double entry');
}

console.log(failed ? `\n${failed} FAILED` : `\nAll engine tests passed (${inr(14000000)} college balance confirmed).`);
process.exit(failed ? 1 : 0);
