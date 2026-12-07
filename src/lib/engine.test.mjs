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
yes('warden cannot record a sanction', !S().saveSanction({ quarter: 4, refNo: 'X', date: S().today, department: 'd', amount: 1, remarks: '' }).ok);

// ── bill: accountant → superintendent → principal → payment → ledger ──
as('ACCOUNTANT');
const before = sel.headRow(S(), 'H005');
yes('bill over available budget is refused', !S().saveBill({ date: S().today, headId: 'H005', subhead: 'Equipment', vendor: 'Test Vendor', invoiceNo: 'T-1', description: 'Too large', amount: before.available + 1, tax: 0, remarks: '' }).ok);
const r1 = S().saveBill({ date: S().today, headId: 'H005', subhead: 'Equipment', vendor: 'Test Vendor', invoiceNo: 'T-2', description: 'Spectrum analyser', amount: 250000, tax: 38136, remarks: '' });
yes('bill draft saved', r1.ok);
yes('duplicate invoice refused', !S().saveBill({ date: S().today, headId: 'H005', subhead: 'Equipment', vendor: 'Test Vendor', invoiceNo: 'T-2', description: 'dup', amount: 100, tax: 0, remarks: '' }).ok);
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
const s1 = S().saveSanction({ quarter: 4, refNo: 'HE/TE/2027/Q4/0021', date: S().today, department: 'Higher Education Department', amount: 12000000, remarks: '' });
eq('draft sanction not in ledger', sel.fundSummary(S(), 'COLLEGE').moneyIn, 36000000);
yes('duplicate sanction ref refused', !S().saveSanction({ quarter: 4, refNo: 'HE/TE/2027/Q4/0021', date: S().today, department: 'x', amount: 5, remarks: '' }).ok);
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
yes('cannot spend the same balance twice (₹600 refused)', !S().submitExpense({ category: 'Milk', description: 'Milk', amount: 600, vendor: 'Aavin', remarks: '' }).ok);
yes('₹500 is allowed', S().submitExpense({ category: 'Milk', description: 'Milk', amount: 500, vendor: 'Aavin', remarks: '' }).ok);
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
yes('collection recorded', S().recordCollection({ studentId: st.id, amount: 1200, mode: 'UPI', description: 'Mess charges' }).ok);
eq('balance after second collection', sel.fundSummary(S(), 'HOSTEL').balance, 1700);
allChecks('hostel example');

// ── fresh year: no budget means no bills ──
S().loadScenario('fresh');
as('ACCOUNTANT');
yes('fresh year: bill refused without approved budget', !S().saveBill({ date: S().today, headId: 'H001', subhead: '', vendor: 'V', invoiceNo: '1', description: 'x', amount: 100, tax: 0, remarks: '' }).ok);
allChecks('fresh');

console.log(failed ? `\n${failed} FAILED` : `\nAll engine tests passed (${inr(14000000)} college balance confirmed).`);
process.exit(failed ? 1 : 0);
