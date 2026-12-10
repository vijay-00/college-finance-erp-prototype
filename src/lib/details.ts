// The "short detail" behind every dashboard tile. Each function reads the live books and returns
// what the pop-up card shows: the figure, three to five lines that explain it, a note and where to go next.
// Words: a college or hostel record of money going out is a "payment", money coming in is a "receipt".
// (Underneath they are still s.bills, s.expenses, s.collections and s.sanctions.)
import type { AuditEvent, Bill, Budget, Collection, Data, Fund, HostelExpense, Journal, Purchase, Role, Tender } from './types';
import { ROLE_PATH } from './types';
import { BANK_LABEL, FUND_LABEL, HOSTEL_FEES_HEAD } from './seed';
import {
  accountName, bankAmount, budgetTotal, fundSummary, headName, headRow, hostelByCategory, lowestBid, purchaseQuote,
  receiptHeadName, receiptsByHead, studentPaid, vendorName, type ApprovalItem, type ApprovalKind, type HeadRow,
} from './selectors';
import { fmtDate, fyStart, inr, pct } from './format';

export type DetailTone = 'sky' | 'leaf' | 'amber' | 'brand' | 'rose' | 'sun' | 'brandSolid' | 'leafSolid' | 'neutral';
export interface DetailRow { label: string; value: string; sub?: string; pct?: number }
export interface Detail {
  kicker: string; tone: DetailTone; label: string; value: string; sub?: string;
  title?: string; rows: DetailRow[]; empty?: string; note?: string;
  action?: { label: string; to: string };
  /** Principal only: the pop-up offers Approve and Return for this item. */
  decide?: { kind: ApprovalKind; id: string };
}
type S = Data & { today: string };
type Go = { label: string; to: string } | undefined;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const to = (role: Role, page: string, label: string): Go => ({ label, to: `${ROLE_PATH[role]}/${page}` });
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const last = <T,>(xs: T[]) => xs[xs.length - 1];

/** The biggest few as bars, the rest folded into one line. */
function topRows(items: { label: string; amount: number; sub?: string }[], keep: number, restLabel: (n: number) => string): DetailRow[] {
  const sorted = [...items].filter(i => i.amount !== 0).sort((a, b) => b.amount - a.amount);
  const max = sorted[0]?.amount || 1;
  const rows: DetailRow[] = sorted.slice(0, keep).map(i => ({ label: i.label, sub: i.sub, value: inr(i.amount), pct: pct(i.amount, max) }));
  const rest = sorted.slice(keep);
  if (rest.length) rows.push({ label: restLabel(rest.length), value: inr(sum(rest.map(r => r.amount))), pct: pct(sum(rest.map(r => r.amount)), max) });
  return rows;
}

// ───────── the two accounts ─────────
export type FundPart = 'account' | 'opening' | 'in' | 'spent' | 'balance';
function fundAction(role: Role, fund: Fund, part: FundPart): Go {
  if (fund === 'HOSTEL') {
    if (role === 'PRINCIPAL') return part === 'in' ? to(role, 'receipts', 'Open receipts') : to(role, 'hostel', 'Open hostel management');
    if (role === 'WARDEN') return part === 'in' ? to(role, 'receipts', 'Open hostel receipts') : part === 'spent' ? to(role, 'payments', 'Open hostel payments') : to(role, 'reports', 'Open hostel reports');
    return role === 'SUPERINTENDENT' ? to(role, 'reports', 'Open reports') : undefined;
  }
  if (part === 'in') return role === 'WARDEN' ? undefined : to(role, 'receipts', 'Open receipts');
  if (role === 'PRINCIPAL') return part === 'opening' || part === 'account' ? to(role, 'ledger', 'Open general ledger') : to(role, 'budget', 'Open budget monitoring');
  if (role === 'ACCOUNTANT') return part === 'spent' ? to(role, 'payments?tab=paid', 'Open payments') : part === 'balance' ? to(role, 'budget', 'Open budget overview') : to(role, 'ledger', 'Open general ledger');
  return role === 'SUPERINTENDENT' ? to(role, 'budgets', 'Open budget management') : undefined;
}

export function fundDetail(s: S, fund: Fund, part: FundPart, role: Role): Detail {
  const f = fundSummary(s, fund);
  const total = f.opening + f.moneyIn;
  const college = fund === 'COLLEGE';
  const inLabel = college ? 'Government sanctioned' : 'Collection';
  const solid: DetailTone = college ? 'brandSolid' : 'leafSolid';
  const kicker = FUND_LABEL[fund];
  const action = fundAction(role, fund, part);
  const start = fyStart(s.fy);
  const formula = `Opening balance + ${inLabel} − Spent = Balance.`;

  if (part === 'opening') {
    const y = +start.slice(0, 4);
    return {
      kicker, tone: 'sky', label: 'Opening balance', value: inr(f.opening), sub: `On ${fmtDate(start)}`, title: 'Where it comes from', action,
      rows: [
        { label: `Closing balance, FY ${y - 1}-${String(y).slice(2)}`, value: inr(f.opening) },
        { label: 'Brought forward on', value: fmtDate(start) },
        { label: "Share of this year's funds", value: `${pct(f.opening, total)}%`, pct: pct(f.opening, total) },
      ],
      note: `This is what was left in the ${kicker} when last year closed. It does not change during the year.`,
    };
  }
  if (part === 'in') {
    // What was received, receipt head by receipt head. Heads with nothing received are left out.
    const heads = receiptsByHead(s, fund).filter(h => h.amount > 0);
    const count = sum(heads.map(h => h.count));
    // Money that reached the account without a receipt, such as interest booked from the bank statement.
    const unlisted = f.moneyIn - sum(heads.map(h => h.amount));
    const extra = unlisted > 0 ? [{ label: 'Booked from the bank statement, such as interest', amount: unlisted }] : [];
    const byHead = () => topRows([...heads.map(h => ({ label: h.name, amount: h.amount, sub: plural(h.count, 'receipt') })), ...extra], heads.length + extra.length <= 5 ? 5 : 4, n => `${n} other receipt ${n === 1 ? 'head' : 'heads'}`);
    if (college) {
      // The government grant is shown sanction by sanction, quarter after quarter, while everything fits in five lines.
      const posted = s.sanctions.filter(x => x.status === 'Posted').sort((a, b) => a.date.localeCompare(b.date));
      const grant = heads.find(h => h.kind === 'grant');
      const others = heads.filter(h => h.kind !== 'grant').sort((a, b) => b.amount - a.amount);
      let rows: DetailRow[];
      if (grant && posted.length + others.length + extra.length <= 5) {
        const max = Math.max(1, ...posted.map(x => x.amount), ...others.map(h => h.amount), unlisted);
        rows = [
          ...posted.map(x => ({ label: `${grant.name} · Quarter ${x.quarter}`, sub: `${fmtDate(x.date)} · ${x.refNo}`, value: inr(x.amount), pct: pct(x.amount, max) })),
          ...others.map(h => ({ label: h.name, sub: plural(h.count, 'receipt'), value: inr(h.amount), pct: pct(h.amount, max) })),
          ...extra.map(x => ({ label: x.label, value: inr(x.amount), pct: pct(x.amount, max) })),
        ];
      } else rows = byHead();
      return {
        kicker, tone: 'leaf', label: inLabel, value: inr(f.moneyIn), sub: count ? `${plural(count, 'receipt')} posted this year` : 'No receipt posted yet',
        title: 'What was received', rows, empty: 'Nothing has been received yet. The Accountant records each receipt, starting with the government grant when the order arrives.',
        note: 'A receipt is counted here once the Accountant posts it to the ledger.', action,
      };
    }
    const students = new Set(s.collections.map(c => c.studentId)).size;
    return {
      kicker, tone: 'leaf', label: inLabel, value: inr(f.moneyIn), sub: count ? `${plural(count, 'receipt')} this year${students ? ` · ${plural(students, 'student')} paid` : ''}` : 'No receipt recorded yet',
      title: 'What was received', rows: byHead(), empty: 'Nothing has been received yet. Each receipt the Warden records is added here.',
      note: 'Hostel money comes from the students and from any other receipt head the Warden adds. There is no government grant for the hostel.', action,
    };
  }
  if (part === 'spent') {
    let rows: DetailRow[];
    if (college) {
      const heads = s.heads.map(h => headRow(s, h.id)).filter(h => h.paid > 0);
      rows = topRows(heads.map(h => ({ label: h.name, amount: h.paid })), 4, n => `${n} other ${n === 1 ? 'head' : 'heads'}`);
      const other = f.spent - sum(heads.map(h => h.paid));
      if (other > 0) rows.push({ label: 'Bank charges and other', value: inr(other) });
    } else {
      const cats = hostelByCategory(s);
      rows = topRows(cats.map(c => ({ label: c.category, amount: c.amount })), 4, n => `${n} other ${n === 1 ? 'category' : 'categories'}`);
      const other = f.spent - sum(cats.map(c => c.amount));
      if (other > 0) rows.push({ label: 'Bank charges and other', value: inr(other) });
    }
    return {
      kicker, tone: 'amber', label: 'Spent', value: inr(f.spent), sub: `${Math.round(f.spentPct)}% of this year's funds`, title: 'Where it went', rows, action,
      empty: college ? 'Nothing has been spent yet. Spending appears here once the Accountant pays what the Principal has approved.' : 'Nothing has been spent yet. Spending appears here when the Principal approves a hostel payment.',
      note: college ? 'Only what has actually been paid is counted here. Payments approved but not yet paid are shown under Balance.' : 'Every hostel payment is approved by the Principal before it is counted here.',
    };
  }
  if (part === 'balance') {
    const rows: DetailRow[] = [];
    if (college) {
      const approved = sum(s.bills.filter(b => b.status === 'Approved').map(b => b.amount));
      const waiting = f.pending - approved;
      rows.push({ label: 'Approved payments, not yet paid', value: inr(approved), pct: pct(approved, f.balance) });
      rows.push({ label: 'Payments waiting for verification or approval', value: inr(waiting), pct: pct(waiting, f.balance) });
      rows.push({ label: 'Free to use', value: inr(f.available), pct: pct(f.available, f.balance) });
    } else {
      rows.push({ label: "Waiting for the Principal's approval", value: inr(f.pending), pct: pct(f.pending, f.balance) });
      rows.push({ label: 'Free to spend', value: inr(f.available), pct: pct(f.available, f.balance) });
    }
    return { kicker, tone: solid, label: 'Balance', value: inr(f.balance), sub: `${100 - Math.round(f.spentPct)}% of this year's funds still available`, title: 'What the balance is kept for', rows, note: formula, action };
  }
  const lastEntry = last(s.journals.filter(j => j.fund === fund).sort((a, b) => a.date.localeCompare(b.date)));
  return {
    kicker, tone: solid, label: 'Balance today', value: inr(f.balance), sub: `${BANK_LABEL[fund]} · as on ${fmtDate(s.today)}`, title: 'How the balance is made up', action,
    rows: [
      { label: 'Opening balance', value: inr(f.opening), pct: pct(f.opening, total) },
      { label: `+ ${inLabel}`, value: inr(f.moneyIn), pct: pct(f.moneyIn, total) },
      { label: '− Spent', value: inr(f.spent), pct: pct(f.spent, total) },
      { label: '= Balance', value: inr(f.balance), pct: pct(f.balance, total) },
    ],
    note: lastEntry ? `Last entry: ${lastEntry.narration}, on ${fmtDate(lastEntry.date)}.` : 'No entry has been posted to this account yet.',
  };
}

export function bothDetail(s: S, role: Role): Detail {
  const c = fundSummary(s, 'COLLEGE'), h = fundSummary(s, 'HOSTEL');
  const total = c.balance + h.balance;
  return {
    kicker: 'Both accounts together', tone: 'brand', label: 'Balance', value: inr(total), sub: `As on ${fmtDate(s.today)}`, title: 'Account by account',
    rows: [
      { label: 'College account', sub: BANK_LABEL.COLLEGE, value: inr(c.balance), pct: pct(c.balance, total) },
      { label: 'Hostel account', sub: BANK_LABEL.HOSTEL, value: inr(h.balance), pct: pct(h.balance, total) },
      { label: 'Money in this year', value: inr(c.moneyIn + h.moneyIn) },
      { label: 'Spent this year', value: inr(c.spent + h.spent) },
    ],
    note: 'The two accounts are kept apart. Hostel money is never used for college expenses, or the other way round.',
    action: role === 'PRINCIPAL' || role === 'ACCOUNTANT' ? to(role, 'trial-balance', 'Open trial balance') : to(role, 'reports', 'Open reports'),
  };
}

// ───────── budget heads and budgets ─────────
const budgetPage = (role: Role): Go => role === 'PRINCIPAL' ? to(role, 'budget', 'Open budget monitoring') : role === 'ACCOUNTANT' ? to(role, 'budget', 'Open budget overview') : role === 'SUPERINTENDENT' ? to(role, 'budgets', 'Open budget management') : undefined;

export function headDetail(s: S, h: HeadRow, role: Role): Detail {
  const paidBills = s.bills.filter(b => b.headId === h.headId && b.status === 'Paid' && b.payment).sort((a, b) => a.payment!.date.localeCompare(b.payment!.date));
  const lastPaid = last(paidBills);
  const used = pct(h.paid + h.committed, h.allocated);
  return {
    kicker: `Budget head ${h.code}`, tone: h.available < 0 ? 'rose' : 'brand', label: h.name, value: inr(h.available), sub: `left to use · ${used}% of the budget is paid or reserved`, title: 'This head so far',
    rows: [
      { label: 'Budget approved', value: inr(h.allocated), pct: 100 },
      { label: 'Paid', value: inr(h.paid), pct: pct(h.paid, h.allocated) },
      { label: 'Reserved for payments in progress', value: inr(h.committed), pct: pct(h.committed, h.allocated) },
      { label: 'Left to use', value: inr(h.available), pct: pct(Math.max(0, h.available), h.allocated) },
    ],
    note: lastPaid ? `Last payment: ${inr(lastPaid.amount)} to ${lastPaid.vendor} on ${fmtDate(lastPaid.payment!.date)}.` : h.committed > 0 ? 'Payments are in progress under this head, but none has been paid yet.' : 'No payment has been entered under this head yet.',
    action: budgetPage(role),
  };
}

export function budgetDetail(s: S, b: Budget, role: Role): Detail {
  const ev = last(b.history);
  return {
    kicker: `Budget · ${b.status}`, tone: b.status === 'Approved' ? 'leaf' : b.status === 'Returned' || b.status === 'Rejected' ? 'rose' : b.status === 'Submitted' ? 'amber' : 'brand',
    label: b.title, value: inr(budgetTotal(b)), sub: `Quarter ${b.quarter} · ${b.kind} · ${plural(b.lines.length, 'head')}`, title: 'Largest heads',
    rows: topRows(b.lines.map(l => ({ label: headName(s, l.headId), amount: l.amount })), 4, n => `${n} other ${n === 1 ? 'head' : 'heads'}`),
    empty: 'No amount has been entered in this budget yet.',
    note: ev ? `${ev.action} on ${fmtDate(ev.at)}${ev.remarks ? `: ${ev.remarks}` : '.'}` : undefined,
    action: budgetPage(role),
  };
}

/** A set of budgets behind one figure on the Superintendent's desk. */
export function budgetsDetail(s: S, label: string, sub: string, tone: DetailTone, list: Budget[], empty: string, note: string, role: Role): Detail {
  return {
    kicker: 'Budget', tone, label, value: inr(sum(list.map(budgetTotal))), sub, title: 'Budgets counted here',
    rows: list.slice(-5).reverse().map(b => ({ label: b.title, sub: `Quarter ${b.quarter} · ${b.status}`, value: inr(budgetTotal(b)) })),
    empty, note, action: budgetPage(role),
  };
}

export function availableBudgetDetail(s: S, role: Role): Detail {
  const rows = s.heads.map(h => headRow(s, h.id));
  const approved = sum(rows.map(r => r.allocated)), paid = sum(rows.map(r => r.paid)), committed = sum(rows.map(r => r.committed));
  const available = approved - paid - committed;
  return {
    kicker: 'Budget', tone: available < 0 ? 'rose' : 'leaf', label: 'Available budget', value: inr(available), sub: approved > 0 ? `${pct(available, approved)}% of the approved budget` : 'No budget approved yet', title: 'How it is worked out',
    rows: [
      { label: 'Approved budget', value: inr(approved), pct: approved > 0 ? 100 : 0 },
      { label: '− Paid', value: inr(paid), pct: pct(paid, approved) },
      { label: '− Reserved for payments in progress', value: inr(committed), pct: pct(committed, approved) },
      { label: '= Available', value: inr(available), pct: pct(Math.max(0, available), approved) },
    ],
    note: 'A payment reserves budget as soon as it is submitted, so the same money cannot be promised twice.', action: budgetPage(role),
  };
}

// ───────── payments, purchases, tenders, hostel payments ─────────
export function billDetail(s: S, b: Bill, action: Go): Detail {
  const ev = last(b.history);
  const head = headRow(s, b.headId, b.id);
  const rows: DetailRow[] = [
    { label: 'Budget head', value: headName(s, b.headId) },
    { label: 'Invoice number', value: b.invoiceNo || '—' },
    { label: 'Payment date', value: fmtDate(b.date) },
    { label: 'Tax included', value: inr(b.tax) },
  ];
  if (b.status !== 'Paid') rows.push({ label: 'Left in this head after this payment', value: inr(head.available - b.amount) });
  return {
    kicker: `Payment · ${b.status}`, tone: b.status === 'Returned' || b.status === 'Rejected' ? 'rose' : b.status === 'Approved' ? 'sky' : b.status === 'Paid' ? 'leaf' : 'amber',
    label: b.vendor, value: inr(b.amount), sub: `${b.billNo} · ${b.description}`, title: 'About this payment', rows,
    note: ev ? `${ev.action} on ${fmtDate(ev.at)}${ev.remarks ? `: ${ev.remarks}` : '.'}` : undefined, action,
  };
}

/** A stage of the payment pipeline, or a queue of payments at a desk. */
export function billsDetail(kicker: string, label: string, sub: string, tone: DetailTone, list: Bill[], empty: string, note: string | undefined, action: Go): Detail {
  const rows: DetailRow[] = list.slice(0, 5).map(b => ({ label: b.vendor, sub: `${b.billNo} · ${b.description}`, value: inr(b.amount) }));
  if (list.length > 5) rows.push({ label: `and ${list.length - 5} more`, value: inr(sum(list.slice(5).map(b => b.amount))) });
  return { kicker, tone, label, value: inr(sum(list.map(b => b.amount))), sub: `${plural(list.length, 'payment')} · ${sub}`, title: 'Payments here now', rows, empty, note, action };
}

export function purchasesDetail(s: S, list: Purchase[], role: Role): Detail {
  return {
    kicker: 'Waiting at your desk', tone: list.length ? 'amber' : 'neutral', label: 'Purchases awaiting verification', value: inr(sum(list.map(purchaseQuote))), sub: plural(list.length, 'requisition'), title: 'Requisitions here now',
    rows: list.slice(0, 5).map(p => ({ label: p.title, sub: `${p.reqNo} · ${plural(p.quotations.length, 'quotation')} · ${vendorName(s, p.selectedVendorId)}`, value: inr(purchaseQuote(p)) })),
    empty: 'No purchase request is waiting. They arrive here when the Accountant submits a requisition.',
    note: list.length ? 'Check the quotations and the recommended vendor, then forward to the Principal.' : undefined, action: to(role, 'purchases', 'Open purchase verification'),
  };
}
export function tendersDetail(s: S, list: Tender[], role: Role): Detail {
  return {
    kicker: 'Waiting at your desk', tone: list.length ? 'amber' : 'neutral', label: 'Tenders awaiting review', value: inr(sum(list.map(t => t.estimate))), sub: `${plural(list.length, 'tender')} · estimated value`, title: 'Tenders here now',
    rows: list.slice(0, 5).map(t => ({ label: t.title, sub: `${t.refNo} · ${plural(t.bids.length, 'bid')}`, value: inr(lowestBid(t)?.amount ?? t.estimate) })),
    empty: 'No tender is waiting. They arrive here when the Accountant sends a tender for review.',
    note: list.length ? 'The figure on each line is the lowest qualified bid.' : undefined, action: to(role, 'tenders', 'Open tender review'),
  };
}

export function expenseDetail(s: S, e: HostelExpense, action: Go): Detail {
  const f = fundSummary(s, 'HOSTEL');
  const ev = last(e.history);
  const pending = e.status === 'Pending Principal Approval';
  const rows: DetailRow[] = [
    { label: 'Category', value: e.category },
    { label: 'Paid to', value: e.vendor || '—' },
    { label: 'Payment date', value: fmtDate(e.date) },
  ];
  if (pending) rows.push({ label: 'Hostel balance now', value: inr(f.balance) }, { label: 'Balance after this payment', value: inr(f.balance - e.amount) });
  return {
    kicker: `Hostel payment · ${pending ? 'with the Principal' : e.status}`, tone: e.status === 'Returned' || e.status === 'Rejected' ? 'rose' : e.status === 'Approved' ? 'leaf' : 'amber',
    label: e.description, value: inr(e.amount), sub: e.expNo, title: 'About this payment', rows,
    note: ev ? `${ev.action} on ${fmtDate(ev.at)}${ev.remarks ? `: ${ev.remarks}` : '.'}` : undefined, action,
  };
}
export function expensesDetail(s: S, list: HostelExpense[], role: Role): Detail {
  const f = fundSummary(s, 'HOSTEL');
  return {
    kicker: 'Hostel account', tone: 'amber', label: 'Waiting for Principal approval', value: inr(f.pending), sub: list.length ? `${plural(list.length, 'payment')} submitted` : 'Nothing is waiting', title: 'Payments with the Principal',
    rows: list.slice(0, 5).map(e => ({ label: e.description, sub: `${e.expNo} · ${e.category}`, value: inr(e.amount) })),
    empty: 'Nothing is waiting. Payments you submit stay here until the Principal decides.',
    note: 'This money is set aside from the balance until each payment is approved, returned or rejected.', action: to(role, 'payments', 'Open hostel payments'),
  };
}
export function freeToSpendDetail(s: S, role: Role): Detail {
  const f = fundSummary(s, 'HOSTEL');
  return {
    kicker: 'Hostel account', tone: f.available < 0 ? 'rose' : 'leaf', label: 'Free to spend', value: inr(f.available), sub: 'Balance less what is waiting for approval', title: 'How it is worked out',
    rows: [
      { label: 'Balance', value: inr(f.balance), pct: 100 },
      { label: "− Waiting for the Principal's approval", value: inr(f.pending), pct: pct(f.pending, f.balance) },
      { label: '= Free to spend', value: inr(f.available), pct: pct(Math.max(0, f.available), f.balance) },
    ],
    note: 'A new payment cannot be more than this figure.', action: to(role, 'payments', 'Open hostel payments'),
  };
}
export function studentsDetail(s: S, role: Role): Detail {
  const active = s.students.filter(x => x.active);
  const paid = active.filter(x => studentPaid(s, x.id) > 0).length;
  const rows: DetailRow[] = ([1, 2, 3, 4] as const).map(y => ({ label: `Year ${y}`, value: String(active.filter(x => x.year === y).length), pct: pct(active.filter(x => x.year === y).length, active.length) }));
  rows.push({ label: 'Have paid something this year', value: `${paid} of ${active.length}` });
  return {
    kicker: 'Hostel register', tone: 'sky', label: 'Hostel students', value: String(active.length), sub: s.students.length === active.length ? 'All on the register are active' : `${s.students.length - active.length} inactive on the register`,
    title: 'Active students by year', rows, empty: 'No student is on the register yet.', action: to(role, 'students', 'Open student management'),
  };
}
export function categoryDetail(s: S, category: string, role: Role): Detail {
  const list = s.expenses.filter(e => e.status === 'Approved' && e.category === category).sort((a, b) => b.date.localeCompare(a.date));
  const all = sum(s.expenses.filter(e => e.status === 'Approved').map(e => e.amount));
  const rows: DetailRow[] = list.slice(0, 5).map(e => ({ label: e.description, sub: `${e.expNo} · ${fmtDate(e.date)}`, value: inr(e.amount) }));
  if (list.length > 5) rows.push({ label: `and ${list.length - 5} more`, value: inr(sum(list.slice(5).map(e => e.amount))) });
  return {
    kicker: 'Approved hostel payments', tone: 'amber', label: category, value: inr(sum(list.map(e => e.amount))), sub: `${plural(list.length, 'payment')} · ${pct(sum(list.map(e => e.amount)), all)}% of hostel spending`,
    title: 'Latest in this category', rows, action: to(role, 'payments', 'Open hostel payments'),
  };
}
export function collectionDetail(s: S, c: Collection, role: Role): Detail {
  const st = s.students.find(x => x.id === c.studentId);
  return {
    kicker: `Receipt ${c.receiptNo}`, tone: 'leaf', label: st?.name ?? 'Student', value: inr(c.amount), sub: `${fmtDate(c.date)} · ${c.mode}`, title: 'About this receipt',
    rows: [
      { label: 'Receipt head', value: receiptHeadName(s, c.headId ?? HOSTEL_FEES_HEAD) },
      { label: 'Received for', value: c.description || '—' },
      { label: 'Roll number', value: st?.roll ?? '—' },
      { label: 'Room', value: st ? `${st.hostel} · ${st.room}` : '—' },
      { label: 'Paid by this student this year', value: inr(studentPaid(s, c.studentId)) },
    ],
    action: to(role, 'receipts', 'Open hostel receipts'),
  };
}

// ───────── ledger and audit ─────────
export function journalDetail(s: S, j: Journal, role: Role): Detail {
  const amt = bankAmount(j);
  return {
    kicker: `${j.kind} · ${j.voucherNo}`, tone: amt >= 0 ? 'leaf' : 'amber', label: j.narration, value: inr(Math.abs(amt)), sub: `${amt >= 0 ? 'Money in' : 'Money out'} · ${fmtDate(j.date)}`, title: 'How it was entered in the books',
    rows: j.lines.map(l => ({ label: accountName(s, l.account), sub: l.debit ? 'Debit' : 'Credit', value: inr(l.debit || l.credit) })),
    note: 'Debits and credits of every entry are equal, which is what keeps the books balanced.', action: to(role, 'ledger', 'Open general ledger'),
  };
}
export function auditDetail(label: string, sub: string, tone: DetailTone, events: AuditEvent[], empty: string, role: Role): Detail {
  return {
    kicker: 'Your payment verification', tone, label, value: String(events.length), sub, title: 'Most recent',
    rows: events.slice(-5).reverse().map(a => ({ label: a.detail || a.entityId, sub: a.action, value: fmtDate(a.at) })), empty,
    action: to(role, 'history', 'Open approval history'),
  };
}

// ───────── the Principal's approvals ─────────
export function approvalDetail(s: S, item: ApprovalItem): Detail {
  const base = {
    kicker: `${item.kindLabel} · waiting for you`, tone: 'sun' as DetailTone, label: item.title, value: inr(item.amount), title: 'Before you decide',
    decide: { kind: item.kind, id: item.id }, action: { label: 'Open in approval centre', to: `/principal/approvals?tab=${item.kind}` },
  };
  const waiting = item.daysWaiting === 0 ? 'came in today' : `waiting ${plural(item.daysWaiting, 'day')}`;
  if (item.kind === 'bills') {
    const b = s.bills.find(x => x.id === item.id);
    if (b) {
      const h = headRow(s, b.headId, b.id);
      const verified = [...b.history].reverse().find(e => e.action.startsWith('Verified'));
      return {
        ...base, label: b.vendor, sub: `${b.billNo} · ${b.description}`,
        rows: [
          { label: 'Budget head', value: headName(s, b.headId) },
          { label: 'Left in this head now', value: inr(h.available) },
          { label: 'Left after this payment', value: inr(h.available - b.amount) },
          { label: 'Verified by the Superintendent', value: verified ? fmtDate(verified.at) : '—' },
        ],
        note: `Invoice ${b.invoiceNo || 'not given'}. Tax of ${inr(b.tax)} is included.${verified?.remarks ? ` Superintendent's remarks: ${verified.remarks}` : ''}`,
      };
    }
  }
  if (item.kind === 'budgets') {
    const b = s.budgets.find(x => x.id === item.id);
    if (b) {
      const sanctioned = sum(s.sanctions.filter(x => x.status === 'Posted').map(x => x.amount));
      return {
        ...base, sub: `Quarter ${b.quarter} · ${b.kind} · ${plural(b.lines.length, 'head')} · ${waiting}`, title: 'Largest heads',
        rows: topRows(b.lines.map(l => ({ label: headName(s, l.headId), amount: l.amount })), 4, n => `${n} other ${n === 1 ? 'head' : 'heads'}`),
        note: `Government sanctioned so far this year: ${inr(sanctioned)}.${b.remarks ? ` Superintendent's remarks: ${b.remarks}` : ''}`,
      };
    }
  }
  if (item.kind === 'purchases') {
    const p = s.purchases.find(x => x.id === item.id);
    if (p) {
      const max = Math.max(1, ...p.quotations.map(q => q.amount));
      return {
        ...base, sub: `${p.reqNo} · ${headName(s, p.headId)} · ${waiting}`, title: 'Quotations compared',
        rows: [...p.quotations].sort((a, b) => a.amount - b.amount).map(q => ({ label: vendorName(s, q.vendorId), sub: `${q.vendorId === p.selectedVendorId ? 'Recommended · ' : ''}delivery in ${plural(q.deliveryDays, 'day')}`, value: inr(q.amount), pct: pct(q.amount, max) })),
        note: p.justification || undefined,
      };
    }
  }
  if (item.kind === 'tenders') {
    const t = s.tenders.find(x => x.id === item.id);
    if (t) {
      const max = Math.max(1, ...t.bids.map(b => b.amount));
      return {
        ...base, sub: `${t.refNo} · ${headName(s, t.headId)} · ${waiting}`, title: 'Bids received',
        rows: [...t.bids].sort((a, b) => a.amount - b.amount).slice(0, 5).map(b => ({ label: vendorName(s, b.vendorId), sub: `${b.vendorId === t.recommendedVendorId ? 'Recommended · ' : ''}${b.qualified ? 'qualified' : 'not qualified'} · technical score ${b.technicalScore}`, value: inr(b.amount), pct: pct(b.amount, max) })),
        note: `Estimated value ${inr(t.estimate)}. Approving awards the tender and creates the work order.`,
      };
    }
  }
  const e = s.expenses.find(x => x.id === item.id);
  if (e) {
    const f = fundSummary(s, 'HOSTEL');
    return {
      ...base, kicker: 'Hostel payment · waiting for you', sub: `${e.expNo} · from the Warden · ${waiting}`,
      rows: [
        { label: 'Category', value: e.category },
        { label: 'Paid to', value: e.vendor || '—' },
        { label: 'Hostel balance now', value: inr(f.balance) },
        { label: 'Balance after this payment', value: inr(f.balance - e.amount) },
      ],
      note: 'Approving pays this from the Hostel account straight away.' + (e.remarks ? ` Warden's remarks: ${e.remarks}` : ''),
    };
  }
  return { ...base, sub: item.sub, rows: [] };
}
