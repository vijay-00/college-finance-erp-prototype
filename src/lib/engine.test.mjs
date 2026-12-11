// Headless check of the engine: runs the real store through the main workflows and asserts the books.
// Run with: npx tsx src/lib/engine.test.mjs   (or: node --import tsx src/lib/engine.test.mjs)
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const { useStore } = await import('./store.ts');
const sel = await import('./selectors.ts');
const { inr } = await import('./format.ts');
// The demo itself holds opening balances only; the mid-year college and the hostel example are test fixtures.
const fx = await import('./fixtures.ts');
const det = await import('./details.ts');
const fixture = id => useStore.setState({ ...fx.buildFixture(id), today: fx.FIXTURE_TODAY[id] });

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
  eq('demo: no receipt yet, not even the Block Grant', c.moneyIn, 0);
  eq('fresh: college spent', c.spent, 0);
  eq('demo: college balance is the opening balance', c.balance, 5580000);
  eq('fresh: hostel opening', h.opening, 660000);
  eq('fresh: hostel collection', h.moneyIn, 0);
  eq('fresh: hostel spent', h.spent, 0);
  const d = S();
  eq('demo: only opening entries in the ledger', d.journals.every(j => j.kind === 'Opening'), true);
  eq('demo: an opening entry for every account with a balance', d.journals.length, d.accounts.filter(a => sel.fundSummary(d, a.id).opening > 0).length);
  eq('demo: no receipts, sanctions, transfers, bank lines, notifications or audit entries', d.receipts.length + d.sanctions.length + d.transfers.length + d.bankLines.length + d.notifications.length + d.audit.length + d.reappropriations.length, 0);
  eq('demo: all accounts opening balance', sel.accountRows(d).reduce((a, r) => a + r.opening, 0), 45031000);
  const g0 = det.grantYear(d);
  eq('demo: no grant received, approved or paid yet', g0.received + g0.approved + g0.paid + g0.instalments, 0);
  eq('demo: carried over from last year', g0.carried, 5580000);
  eq('fresh: no bills, budgets, collections or expenses', S().bills.length + S().budgets.length + S().collections.length + S().expenses.length + S().purchases.length, 0);
  eq('fresh: nothing waiting for the Principal', sel.principalQueue(S(), S().today).length, 0);
  allChecks('fresh start');
}

// ── loaded scenario matches the approved design figures ──
fixture('loaded');
let col = sel.fundSummary(S(), 'COLLEGE'), hos = sel.fundSummary(S(), 'HOSTEL');
eq('college opening', col.opening, 5580000);
eq('college received (3 instalments and June interest)', col.moneyIn, 36080833);
eq('college spent', col.spent, 27580000);
eq('college balance', col.balance, 14080833);
eq('hostel opening', hos.opening, 660000);
eq('hostel received (fees and June interest)', hos.moneyIn, 3413913);
eq('hostel spent', hos.spent, 1920000);
eq('hostel balance', hos.balance, 2153913);
eq('approved budget', sel.approvedBudgetTotal(S()), 41500000);
eq('students', S().students.length, 30);
yes('at least 20 bills', S().bills.length >= 20);
allChecks('loaded');
const q0 = sel.principalQueue(S(), S().today);
eq('principal queue size', q0.length, 4 + 1 + 1 + 1 + 1 + 3); // payments, budget, re-appropriation, purchase, tender, hostel

// ── permissions: a role cannot do another role's work ──
as('ACCOUNTANT');
const anyPending = S().bills.find(b => b.status === 'Pending Principal Approval');
yes('accountant cannot approve a bill', !S().decideBill(anyPending.id, 'approve', '').ok);
yes('accountant cannot create a budget', !S().saveBudget({ title: 'x', quarter: 3, kind: 'Revised', sanctionRef: '', lines: [{ headId: 'H3302', amount: 1000 }], remarks: '' }).ok);
as('WARDEN');
yes('warden cannot record a sanction', !S().saveSanction({ quarter: 4, refNo: 'X', date: S().today, department: 'd', amount: 1, contra: 1, remarks: '' }).ok);

// ── bill: accountant → superintendent → principal → payment → ledger ──
as('ACCOUNTANT');
const before = sel.headRow(S(), 'H1901');
yes('bill over available budget is refused', !S().saveBill({ date: S().today, headId: 'H1901', subhead: 'General', vendor: 'Test Vendor', invoiceNo: 'T-1', description: 'Too large', amount: before.available + 1, contra: before.available + 1, tax: 0, remarks: '' }).ok);
const r1 = S().saveBill({ date: S().today, headId: 'H1901', subhead: 'General', vendor: 'Test Vendor', invoiceNo: 'T-2', description: 'Spectrum analyser', amount: 250000, contra: 250000, tax: 38136, remarks: '' });
yes('bill draft saved', r1.ok);
yes('duplicate invoice refused', !S().saveBill({ date: S().today, headId: 'H1901', subhead: 'General', vendor: 'Test Vendor', invoiceNo: 'T-2', description: 'dup', amount: 100, contra: 100, tax: 0, remarks: '' }).ok);
yes('bill submitted', S().submitBill(r1.id).ok);
eq('commitment reserved', sel.headRow(S(), 'H1901').committed, before.committed + 250000);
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
eq('head paid after payment', sel.headRow(S(), 'H1901').paid, before.paid + 250000);
eq('commitment released', sel.headRow(S(), 'H1901').committed, before.committed);
yes('cannot pay twice', !S().payBill(r1.id, { mode: 'NEFT', ref: 'NEFT000124' }).ok);
allChecks('after bill flow');

// ── budget: only approved allocations count ──
const allocBefore = sel.headRow(S(), 'H6801').allocated;
as('PRINCIPAL');
const q3 = S().budgets.find(b => b.status === 'Submitted');
eq('submitted budget does not count yet', sel.headRow(S(), 'H6801').allocated, allocBefore);
yes('principal approves budget', S().decideBudget(q3.id, 'approve', '').ok);
eq('approved budget now counts', sel.headRow(S(), 'H6801').allocated, allocBefore + 350000);

// ── sanction: draft does not hit the ledger, posting does ──
as('ACCOUNTANT');
const s1 = S().saveSanction({ quarter: 4, refNo: 'HE/TE/2027/Q4/0021', date: S().today, department: 'Higher Education Department', amount: 12000000, contra: 12000000, remarks: '' });
eq('draft sanction not in ledger', sel.fundSummary(S(), 'COLLEGE').moneyIn, 36080833);
yes('duplicate sanction ref refused', !S().saveSanction({ quarter: 4, refNo: 'HE/TE/2027/Q4/0021', date: S().today, department: 'x', amount: 5, contra: 5, remarks: '' }).ok);
yes('sanction posted', S().postSanction(s1.id).ok);
eq('posted sanction in ledger', sel.fundSummary(S(), 'COLLEGE').moneyIn, 48080833);
allChecks('after sanction and budget');

// ── hostel example: ₹800 in, ₹300 submitted, ₹500 free ──
fixture('hostel');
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
yes('fresh year: bill refused without approved budget', !S().saveBill({ date: S().today, headId: 'H3302', subhead: '', vendor: 'V', invoiceNo: '1', description: 'x', amount: 100, contra: 100, tax: 0, remarks: '' }).ok);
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
  eq('receipts by head: government grant (none recorded in the demo)', byHead.find(x => x.headId === 'RH-GRANT').amount, 0);
  const rp = sel.receiptsPaymentsAccount(S(), 'COLLEGE');
  eq('receipts and payments account: opening', rp.opening, 5580000);
  eq('receipts and payments account: receipts', rp.totalReceipts, 75000);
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
  fixture('loaded');
  as('ACCOUNTANT');
  const count = () => S().journals.length + S().receipts.length + S().sanctions.length + S().bills.length + S().collections.length + S().expenses.length;
  const start = count();
  const head = S().receiptHeads.find(h => h.desk === 'COLLEGE' && h.kind === 'other');
  const rc = { fund: 'COLLEGE', headId: head.id, date: S().today, from: 'Canteen contractor', mode: 'Cheque', refNo: 'CHQ-9', description: 'Rent' };
  const r0 = S().saveReceipt({ ...rc, amount: 8000, contra: 0 });
  yes('receipt without its debit side is refused', !r0.ok && /debit side/.test(r0.error));
  const r1 = S().saveReceipt({ ...rc, amount: 8000, contra: 800 });
  yes('receipt whose two sides differ is refused', !r1.ok && /do not agree/.test(r1.error));
  const g = { quarter: 4, refNo: 'HE/TE/DE/0001', date: S().today, department: 'Higher Education Department', remarks: '' };
  yes('government grant without its debit side is refused', !S().saveSanction({ ...g, amount: 500000, contra: 0 }).ok);
  yes('government grant whose two sides differ is refused', !S().saveSanction({ ...g, amount: 500000, contra: 50000 }).ok);
  const room = S().heads.map(h => ({ id: h.id, sub: h.subheads[0] ?? '', ...sel.headRow(S(), h.id) })).find(x => x.available >= 1000);
  yes('a budget head with money is available for the test', !!room);
  const pay = { date: S().today, headId: room.id, subhead: room.sub, vendor: 'Double Entry Traders', invoiceNo: 'DE-1', description: 'Stationery', tax: 0, remarks: '' };
  const p0 = S().saveBill({ ...pay, amount: 1000, contra: 0 });
  yes('payment without its credit side is refused', !p0.ok && /credit side/.test(p0.error));
  yes('payment whose two sides differ is refused', !S().saveBill({ ...pay, amount: 1000, contra: 100 }).ok);
  as('WARDEN');
  const st = S().students[0];
  yes('student receipt without its debit side is refused', !S().recordCollection({ studentId: st.id, amount: 700, contra: 0, mode: 'Cash', description: '' }).ok);
  yes('student receipt whose two sides differ is refused', !S().recordCollection({ studentId: st.id, amount: 700, contra: 70, mode: 'Cash', description: '' }).ok);
  const hx = { category: S().expenseHeads[0], description: 'Vegetables', vendor: 'Market', remarks: '' };
  yes('hostel payment without its credit side is refused', !S().submitExpense({ ...hx, amount: 300, contra: 0 }).ok);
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

// ── all accounts: every bank account has its own receipts, payments and statement ──
{
  S().loadScenario('fresh');
  as('ACCOUNTANT');
  const college = sel.accountsOf(S(), 'COLLEGE'), hostel = sel.accountsOf(S(), 'HOSTEL');
  eq('college has the Block Grant account and 33 others', college.length, 34);
  eq('hostel starts with four accounts', hostel.length, 4);
  yes('every account balance comes from its own ledger', sel.accountRows(S()).every(r => r.balance === sel.accountBalance(S(), r.account.bank)));
  eq('Block Grant heads are the 27 government heads', S().heads.length, 27);
  eq('ten of them are Non Salary I', S().heads.filter(h => h.group === 'Non Salary I').length, 10);
  yes('there is no salary head', !S().heads.some(h => /salary/i.test(h.name) && !/non/i.test(h.name)));

  // a receipt into another account, under a head of the college office
  const fees = S().receiptHeads.find(h => h.id === 'RH-FEE-C');
  const spf = sel.fundSummary(S(), 'A-SPF');
  const r = S().saveReceipt({ fund: 'A-SPF', headId: fees.id, date: S().today, from: 'Students', amount: 90000, contra: 90000, mode: 'Bank transfer', refNo: 'U1', description: 'Special fees' });
  yes('receipt into the Special Fees account', r.ok && S().postReceipt(r.id).ok);
  eq('Special Fees balance rises', sel.fundSummary(S(), 'A-SPF').balance, spf.balance + 90000);
  eq('Block Grant balance is untouched', sel.fundSummary(S(), 'COLLEGE').balance, 5580000);
  yes('the government grant head cannot be used on another account', !sel.receiptHeadsFor(S(), 'A-SPF').some(h => h.kind === 'grant'));
  yes('warden cannot record into a college account', (as('WARDEN'), !S().saveReceipt({ fund: 'A-SPF', headId: fees.id, date: S().today, from: 'x', amount: 1, contra: 1, mode: 'Cash', refNo: '', description: '' }).ok));

  // a payment from another account: same desks, a payment head instead of a budget head, limited by the account's free balance
  as('ACCOUNTANT');
  const pay = { fund: 'A-SPF', category: 'Student activities', date: S().today, headId: '', subhead: '', vendor: 'Sports shop', invoiceNo: 'SP-1', description: 'Sports meet', tax: 0, remarks: '' };
  yes('payment without a payment head refused', !S().saveBill({ ...pay, category: '', amount: 5000, contra: 5000 }).ok);
  const freeSpf = sel.fundSummary(S(), 'A-SPF').available;
  yes('payment above the free balance of the account refused', !S().saveBill({ ...pay, amount: freeSpf + 1, contra: freeSpf + 1 }).ok);
  const p = S().saveBill({ ...pay, amount: 5000, contra: 5000 });
  yes('payment from the Special Fees account saved and submitted', p.ok && S().submitBill(p.id).ok);
  eq('it is set aside from that account', sel.fundSummary(S(), 'A-SPF').pending, 5000);
  as('SUPERINTENDENT');
  yes('superintendent verifies it', S().verifyBill(p.id, 'approve', '').ok);
  as('PRINCIPAL');
  yes('principal approves it', S().decideBill(p.id, 'approve', '').ok);
  as('ACCOUNTANT');
  yes('assistant pays it', S().payBill(p.id, { mode: 'NEFT', ref: 'UTR-SP-1' }).ok);
  eq('Special Fees balance after paying', sel.fundSummary(S(), 'A-SPF').balance, spf.balance + 90000 - 5000);
  eq('its statement shows the payment head', sel.receiptsPaymentsAccount(S(), 'A-SPF').payments.find(x => x.label === 'Student activities')?.amount, 5000);
  yes('no budget head was touched', S().heads.every(h => sel.headRow(S(), h.id).paid === 0));

  // money moved between two accounts: one entry, both statements
  const ctc = sel.fundSummary(S(), 'A-CTC').balance, crp = sel.fundSummary(S(), 'A-CRP').balance;
  const tr = { from: 'A-CTC', to: 'A-CRP', amount: 250000, date: S().today, refNo: 'CHQ-1', description: 'Share of consultancy income' };
  yes('transfer to the same account refused', !S().recordTransfer({ ...tr, to: 'A-CTC' }).ok);
  yes('transfer above the free balance refused', !S().recordTransfer({ ...tr, amount: ctc + 1 }).ok);
  yes('transfer between a college and a hostel account refused', !S().recordTransfer({ ...tr, to: 'HOSTEL' }).ok);
  yes('transfer recorded', S().recordTransfer(tr).ok);
  eq('the giving account goes down', sel.fundSummary(S(), 'A-CTC').balance, ctc - 250000);
  eq('the receiving account goes up', sel.fundSummary(S(), 'A-CRP').balance, crp + 250000);
  eq('shown as a transfer out', sel.receiptsPaymentsAccount(S(), 'A-CTC').payments.find(x => /^Transfer to Corpus Fund/.test(x.label))?.amount, 250000);
  eq('shown as a transfer in', sel.receiptsPaymentsAccount(S(), 'A-CRP').receipts.find(x => /^Transfer from Consulting/.test(x.label))?.amount, 250000);
  eq('listed with the receipts of the receiving account', sel.receiptRows(S(), 'A-CRP').filter(x => x.source === 'transfer').length, 1);

  // accounts can be added and renamed; the hostel's accounts are the Warden's to set up
  yes('assistant cannot add a hostel account', !S().addAccount({ desk: 'HOSTEL', name: 'Mess account', group: 'Hostel', note: '', opening: 0 }).ok);
  const a = S().addAccount({ desk: 'COLLEGE', name: 'Alumni Fund', group: 'Office', note: 'Donations from alumni', opening: 40000 });
  yes('assistant adds a college account with an opening balance', a.ok);
  eq('its opening balance is in the books', sel.fundSummary(S(), a.id).opening, 40000);
  yes('same account name refused', !S().addAccount({ desk: 'COLLEGE', name: 'alumni fund', group: 'Office', note: '', opening: 0 }).ok);
  as('WARDEN');
  const h = S().addAccount({ desk: 'HOSTEL', name: 'Mess account', group: 'Hostel', note: 'Mess charges and provisions', opening: 0 });
  yes('warden adds a hostel account', h.ok);
  yes('warden renames a hostel account', S().updateAccount('H-2', 'Hostel caution deposit account', 'Refundable deposits of hostel students').ok);
  eq('the new name is used', sel.accountLabel(S(), 'H-2'), 'Hostel caution deposit account');
  yes('warden cannot rename a college account', !S().updateAccount('A-SPF', 'x', '').ok);
  const st = S().students[0];
  yes('student receipt into the new hostel account', S().recordCollection({ fund: h.id, studentId: st.id, amount: 1500, contra: 1500, mode: 'Cash', description: 'Mess charges' }).ok);
  eq('it is in that account only', sel.fundSummary(S(), h.id).balance, 1500);
  yes('hostel payment from the new account', S().submitExpense({ fund: h.id, category: S().expenseHeads[0], description: 'Provisions', amount: 1000, contra: 1000, vendor: 'Stores', remarks: '' }).ok);
  yes('it cannot spend more than that account holds', !S().submitExpense({ fund: h.id, category: S().expenseHeads[0], description: 'More', amount: 600, contra: 600, vendor: 'Stores', remarks: '' }).ok);
  as('PRINCIPAL');
  yes('principal approves the hostel payment', S().decideExpense(S().expenses.at(-1).id, 'approve', '').ok);
  eq('it left the account it was paid from', sel.fundSummary(S(), h.id).balance, 500);
  eq('the first hostel account is untouched', sel.fundSummary(S(), 'HOSTEL').balance, 660000);
  allChecks('all accounts');

  fixture('loaded');
  eq('loaded: Block Grant balance', sel.fundSummary(S(), 'COLLEGE').balance, 14080833);
  yes('loaded: other accounts have receipts, payments and transfers', sel.fundSummary(S(), 'A-CTC').moneyIn > 0 && sel.fundSummary(S(), 'A-CTC').spent > 0 && S().transfers.length === 4);
  yes('loaded: every Block Grant payment sits on a real head', S().bills.filter(b => b.fund === 'COLLEGE').every(b => S().heads.some(x => x.id === b.headId)));
  // transfers between the college's own accounts are kept apart from receipts and payments
  const ctcSum = sel.fundSummary(S(), 'A-CTC'), depSum = sel.fundSummary(S(), 'A-DEP');
  eq('loaded: consultancy moved 7.8 lakh out to the funds', ctcSum.transfersOut, 780000);
  eq('loaded: depreciation fund got 1.2 lakh moved in', depSum.transfersIn, 120000);
  eq('loaded: a transfer in is not a receipt (only its bank interest is)', depSum.moneyIn, 2450);
  eq('loaded: balance = opening + receipts − payments + transfers in − transfers out', ctcSum.balance, ctcSum.opening + ctcSum.moneyIn - ctcSum.spent + ctcSum.transfersIn - ctcSum.transfersOut);
  const collegeRows = sel.accountRows(S(), 'COLLEGE');
  const add = k => collegeRows.reduce((a, r) => a + r[k], 0);
  eq('loaded: transfers net to zero across the college', add('transfersIn') - add('transfersOut'), 0);
  eq('loaded: all college accounts, opening + receipts − payments = balance', add('opening') + add('moneyIn') - add('spent'), add('balance'));
  // the receipt form offers the heads that fit the account it is received into
  const offered = id => sel.receiptHeadsToRecord(S(), id).map(h => h.id).join(',');
  eq('form heads: Block Grant account', offered('COLLEGE'), 'RH-GRANT,RH-INT-C,RH-OTH');
  eq('form heads: a fee account, fees first', offered('A-SPF'), 'RH-FEE-C,RH-INT-C,RH-OTH');
  eq('form heads: a deposit account', offered('A-AUE'), 'RH-DEP,RH-INT-C,RH-OTH');
  eq('form heads: a student activity account', offered('A-NSS'), 'RH-SCH,RH-INT-C,RH-OTH');
  // the Block Grant this year: what was released and how it is used, not the bank account
  const gy = det.grantYear(S());
  eq('grant this year: three instalments received', gy.instalments, 3);
  eq('grant this year: received equals posted instalments', gy.received, sel.sanctionTotal(S()));
  eq('grant this year: paid equals paid against the heads', gy.paid, sel.headRows(S()).reduce((a, r) => a + r.paid, 0));
  eq('grant this year: unspent = received − paid', gy.unspent, gy.received - gy.paid);
  eq('grant this year: carry-over is the account opening balance', gy.carried, 5580000);
  // the Superintendent's books: the college office only, and they still balance
  const collegeBooks = sel.booksOf(S(), ['COLLEGE']);
  const ctb = sel.trialBalance(collegeBooks).totals;
  yes('college-only books leave out every hostel account', collegeBooks.accounts.every(a => a.desk === 'COLLEGE') && collegeBooks.journals.every(j => collegeBooks.accounts.some(a => a.id === j.fund)) && collegeBooks.journals.length < S().journals.length);
  yes('college-only trial balance still balances', ctb.closingDebit === ctb.closingCredit && ctb.periodDebit === ctb.periodCredit);
  yes('no hostel bank ledger in the college-only books', !sel.accountCodes(collegeBooks).includes('1010'));
  yes('form heads: every receipt already recorded is under a head its account offers', S().receipts.every(r => sel.receiptHeadsToRecord(S(), r.fund).some(h => h.id === r.headId)));
  allChecks('loaded, all accounts');
}

// ── re-appropriation: budget moved between heads by the Principal's note order ──
{
  fixture('loaded');
  const ordered = S().reappropriations.filter(m => m.status === 'Approved');
  eq('loaded: two note orders already made', ordered.length, 2);
  eq('wages lost what was moved out', sel.headRow(S(), 'H02').allocated, 500000 - 300000);
  eq('contract payment gained it', sel.headRow(S(), 'H3304').allocated, 2000000 + 300000);
  const furniture = sel.headRow(S(), 'H0505');
  eq('budget in a waiting note is set aside', furniture.reservedOut, 150000);
  as('ACCOUNTANT');
  yes('assistant cannot put up a re-appropriation', !S().saveReappropriation({ fromHeadId: 'H0503', toHeadId: 'H6801', amount: 1000, reason: 'x' }).ok);
  as('SUPERINTENDENT');
  const totalBefore = sel.headRows(S()).reduce((a, r) => a + r.allocated, 0);
  const water = sel.headRow(S(), 'H0603');
  yes('same head refused', !S().saveReappropriation({ fromHeadId: 'H0603', toHeadId: 'H0603', amount: 1000, reason: 'x' }).ok);
  yes('more than is left refused', !S().saveReappropriation({ fromHeadId: 'H0603', toHeadId: 'H6801', amount: water.available + 1, reason: 'x' }).ok);
  yes('a reason is needed', !S().saveReappropriation({ fromHeadId: 'H0603', toHeadId: 'H6801', amount: 1000, reason: ' ' }).ok);
  const n = S().saveReappropriation({ fromHeadId: 'H0603', toHeadId: 'H6801', amount: 20000, reason: 'Water charges came in lower than budgeted.' });
  yes('superintendent puts up a note', n.ok);
  eq('the amount is set aside from water at once', sel.headRow(S(), 'H0603').available, water.available - 20000);
  eq('books do not get it until the order', sel.headRow(S(), 'H6801').allocated, sel.headRow(S(), 'H6801').budgeted + sel.headRow(S(), 'H6801').movedIn);
  as('PRINCIPAL');
  yes('principal sees it waiting', sel.principalQueue(S(), S().today).some(x => x.kind === 'reapp' && x.id === n.id));
  yes('return needs remarks', !S().decideReappropriation(n.id, 'return', '').ok);
  yes('principal returns it', S().decideReappropriation(n.id, 'return', 'Attach the water bills of the last three months.').ok);
  eq('returned note frees the amount', sel.headRow(S(), 'H0603').available, water.available);
  as('SUPERINTENDENT');
  yes('corrected and put up again', S().saveReappropriation({ fromHeadId: 'H0603', toHeadId: 'H6801', amount: 20000, reason: 'Water charges came in lower than budgeted.', document: 'water-bills.pdf' }, n.id).ok);
  as('PRINCIPAL');
  const books = sel.headRow(S(), 'H6801');
  yes('principal orders it', S().decideReappropriation(n.id, 'approve', '').ok);
  const m = S().reappropriations.find(x => x.id === n.id);
  eq('the note order number follows the last one', m.noteOrderNo, '1331/A1/' + S().today.slice(0, 4));
  eq('and is dated today', m.orderDate, S().today);
  eq('cost of books gains it', sel.headRow(S(), 'H6801').allocated, books.allocated + 20000);
  eq('water loses it', sel.headRow(S(), 'H0603').allocated, water.allocated - 20000);
  eq('the Block Grant budget total is unchanged', sel.headRows(S()).reduce((a, r) => a + r.allocated, 0), totalBefore);
  yes('an ordered note cannot be ordered again', !S().decideReappropriation(n.id, 'approve', '').ok);
  allChecks('re-appropriation');
}

// ── purchase: need → tender → award (held on the head) → goods → payments against the order ──
{
  fixture('loaded');
  as('ACCOUNTANT');
  const head0 = sel.headRow(S(), 'H7601');
  const r = S().savePurchase({ headId: 'H7601', title: 'Projectors, 3 nos', justification: 'Three classrooms have no projector.', items: [{ name: 'LCD projector, 4000 lumens', qty: 3, rate: 60000 }] });
  yes('requisition drafted', r.ok);
  const P = () => S().purchases.find(x => x.id === r.id);
  yes('a tender cannot be published before the need is approved', !S().publishTender(r.id, { scope: 'x', deadline: '2027-01-30', eligibility: '' }).ok);
  yes('need sent for verification', S().submitPurchase(r.id).ok);
  eq('the need waits for the Superintendent', P().status, 'Need Verification');
  as('SUPERINTENDENT');
  yes('superintendent verifies the need', S().verifyPurchase(r.id, 'approve', '').ok);
  as('PRINCIPAL');
  eq('the need is on the Principal\'s desk', sel.principalQueue(S(), S().today).filter(q => q.id === r.id && q.kindLabel === 'Purchase need').length, 1);
  yes('principal approves the need', S().decidePurchase(r.id, 'approve', '').ok);
  eq('need approved: ready to tender', P().status, 'Ready to Tender');
  eq('an approved need holds nothing on the head', sel.headRow(S(), 'H7601').available, head0.available);

  as('ACCOUNTANT');
  yes('the last date for bids must be after today', !S().publishTender(r.id, { scope: 'Supply of 3 projectors', deadline: S().today, eligibility: '' }).ok);
  yes('tender published', S().publishTender(r.id, { scope: 'Supply of 3 projectors', deadline: '2027-01-30', eligibility: 'Registered suppliers' }).ok);
  eq('the tender gets the next number', P().tender.refNo, 'TPG/TN/26-27/06');
  yes('bid from V6', S().addBid(r.id, { vendorId: 'V6', amount: 172000, technicalScore: 80, qualified: true }).ok);
  yes('a vendor bids only once', !S().addBid(r.id, { vendorId: 'V6', amount: 1, technicalScore: 0, qualified: true }).ok);
  yes('two qualified bids are needed', !S().sendTenderForReview(r.id, 'V6').ok);
  yes('bid from V19', S().addBid(r.id, { vendorId: 'V19', amount: 165000, technicalScore: 78, qualified: true }).ok);
  yes('bid from V20, not qualified', S().addBid(r.id, { vendorId: 'V20', amount: 150000, technicalScore: 40, qualified: false }).ok);
  yes('an unqualified bidder cannot be recommended', !S().sendTenderForReview(r.id, 'V20').ok);
  yes('evaluation sent for review', S().sendTenderForReview(r.id, 'V19').ok);
  as('SUPERINTENDENT');
  yes('superintendent returns the evaluation', S().verifyPurchase(r.id, 'return', 'Add the third bidder\'s technical report.').ok);
  eq('evaluation returned, the requisition stays approved', P().status, 'Evaluation Returned');
  as('ACCOUNTANT');
  yes('evaluation sent again', S().sendTenderForReview(r.id, 'V19').ok);
  as('SUPERINTENDENT');
  yes('superintendent verifies the award', S().verifyPurchase(r.id, 'approve', '').ok);
  as('PRINCIPAL');
  eq('the award is on the Principal\'s desk', sel.principalQueue(S(), S().today).filter(q => q.id === r.id && q.kindLabel === 'Tender award').length, 1);
  yes('principal awards the tender', S().decidePurchase(r.id, 'approve', 'L1 among qualified bids.').ok);
  eq('awarded: on order', P().status, 'Ordered');
  eq('awarded to the recommended bidder', P().award.vendorId, 'V19');
  eq('at the recommended bid', P().award.amount, 165000);
  yes('a purchase order number is issued', /^PO-\d{4}$/.test(P().award.poNo) && S().purchases.filter(x => x.award?.poNo === P().award.poNo).length === 1);
  eq('the order is held on the head', sel.headRow(S(), 'H7601').held, head0.held + 165000);
  eq('available falls by the order', sel.headRow(S(), 'H7601').available, head0.available - 165000);
  allChecks('after the award');

  as('ACCOUNTANT');
  const vendor = sel.vendorName(S(), 'V19');
  const pay = (amount, invoiceNo) => S().saveBill({ purchaseId: r.id, date: S().today, headId: 'H0101', subhead: 'General', vendor: 'Someone else', invoiceNo, description: 'Projectors', amount, contra: amount, tax: 0, remarks: '' });
  yes('a payment above the order is refused', !pay(165001, 'PJ-0').ok);
  const b1 = pay(100000, 'PJ-1');
  yes('first payment against the order', b1.ok);
  const bill1 = S().bills.find(x => x.id === b1.id);
  eq('the vendor comes from the order', bill1.vendor, vendor);
  eq('the head comes from the order', bill1.headId, 'H7601');
  yes('a draft payment does not release the hold', sel.headRow(S(), 'H7601').held === head0.held + 165000);
  yes('second payment beyond what is left is refused', !pay(70000, 'PJ-2').ok);
  const b2 = pay(65000, 'PJ-2');
  yes('second payment for the rest', b2.ok);
  yes('submit first payment', S().submitBill(b1.id).ok);
  eq('a submitted payment moves its share from held to committed', sel.headRow(S(), 'H7601').held, head0.held + 65000);
  eq('available does not change twice', sel.headRow(S(), 'H7601').available, head0.available - 165000);
  yes('goods received', S().receiveGoods(r.id).ok);
  as('SUPERINTENDENT'); yes('payment verified', S().verifyBill(b1.id, 'approve', '').ok);
  as('PRINCIPAL'); yes('payment approved', S().decideBill(b1.id, 'approve', '').ok);
  as('ACCOUNTANT'); yes('payment paid', S().payBill(b1.id, { mode: 'NEFT', ref: 'NEFT-PJ1' }).ok);
  eq('paid against the order', sel.purchasePaid(S(), P()), 100000);
  eq('head paid includes it', sel.headRow(S(), 'H7601').paid, head0.paid + 100000);
  yes('the purchase history notes the payment', P().history.some(h => /^Payment .* paid$/.test(h.action)));
  eq('nothing left to raise on the order', sel.orderLeft(S(), P()), 0);
  allChecks('after paying against the order');

  // a need that comes back, and one that is turned down
  const r2 = S().savePurchase({ headId: 'H4701', title: 'Workshop tool kits', justification: 'Replacement', items: [{ name: 'Tool kit', qty: 10, rate: 4000 }] });
  yes('second need sent', S().submitPurchase(r2.id).ok);
  as('SUPERINTENDENT');
  yes('superintendent returns the need', S().verifyPurchase(r2.id, 'return', 'Give the make and model.').ok);
  eq('returned to the Assistant', S().purchases.find(x => x.id === r2.id).status, 'Returned');
  as('ACCOUNTANT');
  yes('assistant corrects it', S().savePurchase({ headId: 'H4701', title: 'Workshop tool kits', justification: 'Replacement', items: [{ name: 'Tool kit, Taparia 1001', qty: 10, rate: 4000 }] }, r2.id).ok);
  yes('and sends it again', S().submitPurchase(r2.id).ok);
  as('SUPERINTENDENT');
  yes('verified', S().verifyPurchase(r2.id, 'approve', '').ok);
  as('PRINCIPAL');
  yes('principal rejects it', S().decidePurchase(r2.id, 'reject', 'Not this year.').ok);
  eq('rejected', S().purchases.find(x => x.id === r2.id).status, 'Rejected');
  const big = S();
  as('ACCOUNTANT');
  const r3 = S().savePurchase({ headId: 'H7601', title: 'Too big', justification: '', items: [{ name: 'Servers', qty: 1, rate: sel.headRow(big, 'H7601').available + 1 }] });
  S().submitPurchase(r3.id);
  as('SUPERINTENDENT');
  yes('a need above the head\'s available budget cannot be verified', !S().verifyPurchase(r3.id, 'approve', '').ok);
  allChecks('purchases');
}

console.log(failed ? `\n${failed} FAILED` : `\nAll engine tests passed (${inr(14080833)} Block Grant balance confirmed).`);
process.exit(failed ? 1 : 0);
