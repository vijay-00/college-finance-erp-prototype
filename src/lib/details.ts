// The "short detail" behind every dashboard tile. Each function reads the live books and returns
// what the pop-up card shows: the figure, three to five lines that explain it, a note and where to go next.
// Words: a college or hostel record of money going out is a "payment", money coming in is a "receipt".
// (Underneath they are still s.bills, s.expenses, s.collections and s.sanctions.)
import type { AuditEvent, Bill, Budget, Collection, Data, Fund, HostelExpense, Journal, Purchase, Role } from './types';
import { ROLE_PATH, isHostelRole } from './types';
import { BLOCK_GRANT, HOSTEL_FEES_HEAD, INSTALMENT, MAIN_HOSTEL } from './seed';
import {
  accountLabel, accountName, accountNote, accountRows, bankAmount, bankOf, budgetTotal, deskOf, fundSummary, fundsOf, headRow, lowestBid, monthlyFlow, netTransfer, purchaseTotal, purchaseValue, recommendedBid,
  receiptHeadName, receiptsByHead, studentPaid, vendorName, type AccountRow, type ApprovalItem, type ApprovalKind, type FundSummary, type HeadRow,
} from './selectors';
import { fmtDate, fyStart, inr, pct } from './format';

export type DetailTone = 'sky' | 'leaf' | 'amber' | 'brand' | 'rose' | 'sun' | 'brandSolid' | 'leafSolid' | 'skySolid' | 'neutral';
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
/** A budget head as it is printed: government code, then name. */
const headLabel = (s: S, id: string) => { const h = s.heads.find(x => x.id === id); return h ? `${h.code} · ${h.name}` : '—'; };
/** The Receipts page, or for a desk that does not work with receipts (Superintendent, Warden, Principal) the account's receipts and payments statement. */
const receiptsPage = (role: Role, q = ''): Go => (role === 'SUPERINTENDENT' || role === 'WARDEN' || role === 'PRINCIPAL' ? to(role, `receipts-payments${q}`, 'Open receipts and payments') : to(role, `receipts${q}`, 'Open receipts'));
/** `?account=<id>` for a page that works on one account. Nothing for the account the page opens on anyway. */
const accountQuery = (fund: Fund, role: Role) => (fund === BLOCK_GRANT || (isHostelRole(role) && fund === MAIN_HOSTEL) ? '' : `?account=${encodeURIComponent(fund)}`);

/** The biggest few as bars, the rest folded into one line. */
function topRows(items: { label: string; amount: number; sub?: string }[], keep: number, restLabel: (n: number) => string): DetailRow[] {
  const sorted = [...items].filter(i => i.amount !== 0).sort((a, b) => b.amount - a.amount);
  const max = sorted[0]?.amount || 1;
  const rows: DetailRow[] = sorted.slice(0, keep).map(i => ({ label: i.label, sub: i.sub, value: inr(i.amount), pct: pct(i.amount, max) }));
  const rest = sorted.slice(keep);
  if (rest.length) rows.push({ label: restLabel(rest.length), value: inr(sum(rest.map(r => r.amount))), pct: pct(sum(rest.map(r => r.amount)), max) });
  return rows;
}

// ───────── several accounts together ─────────
// (Adding accounts up is a calculation, not pop-up text. It is kept here because the dashboards and their pop-up cards share it.)
/** Several accounts added up: the same figures one account has. */
export function accountsTotal(rows: FundSummary[]): FundSummary {
  const t: FundSummary = { fund: '', opening: 0, moneyIn: 0, spent: 0, transfersIn: 0, transfersOut: 0, balance: 0, pending: 0, available: 0, spentPct: 0 };
  for (const r of rows) { t.opening += r.opening; t.moneyIn += r.moneyIn; t.spent += r.spent; t.transfersIn += r.transfersIn; t.transfersOut += r.transfersOut; t.balance += r.balance; t.pending += r.pending; t.available += r.available; }
  const funds = fundsOf(t);
  t.spentPct = funds > 0 ? (t.spent / funds) * 100 : 0;
  return t;
}
/** A short line for a Balance tile when money was moved to or from the college's other accounts; empty when none was. */
export function transferSub(f: FundSummary): string {
  const net = netTransfer(f);
  return net > 0 ? `Includes ${inr(net)} moved in from other accounts` : net < 0 ? `After ${inr(-net)} moved to other accounts` : '';
}
/** Receipts and payments of several accounts, month by month, added up. Same shape as monthlyFlow. */
export function accountsFlow(s: S, ids: Fund[]): ReturnType<typeof monthlyFlow> {
  const flows = ids.map(id => monthlyFlow(s, id, s.today));
  return (flows[0] ?? []).map((m, i) => ({
    month: m.month, received: sum(flows.map(f => f[i].received)), spent: sum(flows.map(f => f[i].spent)), moved: sum(flows.map(f => f[i].moved)),
    inMonth: sum(flows.map(f => f[i].inMonth)), outMonth: sum(flows.map(f => f[i].outMonth)),
  }));
}
/**
 * Groups of accounts shown as one block: every account (college and hostel), every college account,
 * the college accounts other than the Block Grant, and the hostel's accounts.
 */
export type AccountSet = 'ALL' | 'COLLEGE' | 'OTHER_COLLEGE' | 'HOSTEL';
export const SET_LABEL: Record<AccountSet, string> = { ALL: 'All accounts', COLLEGE: 'All college accounts', OTHER_COLLEGE: 'Other college accounts', HOSTEL: 'Hostel accounts' };
export const accountSet = (s: Data, set: AccountSet): AccountRow[] =>
  set === 'ALL' ? accountRows(s) : set === 'COLLEGE' ? accountRows(s, 'COLLEGE') : set === 'HOSTEL' ? accountRows(s, 'HOSTEL') : accountRows(s, 'COLLEGE').filter(r => r.account.id !== BLOCK_GRANT);

// ───────── one account ─────────
export type FundPart = 'account' | 'opening' | 'in' | 'spent' | 'balance';
function fundAction(s: S, role: Role, fund: Fund, part: FundPart): Go {
  const q = accountQuery(fund, role);
  if (deskOf(s, fund) === 'HOSTEL') {
    if (role === 'PRINCIPAL') return part === 'in' ? receiptsPage(role, q) : to(role, 'hostel', 'Open hostel management');
    if (role === 'HOSTEL_ACCOUNTANT') return part === 'in' ? to(role, `receipts${q}`, 'Open hostel receipts') : part === 'spent' ? to(role, 'payments?tab=paid', 'Open hostel payments') : to(role, `receipts-payments${q}`, 'Open receipts and payments');
    if (role === 'WARDEN') return part === 'in' ? to(role, `receipts-payments${q}`, 'Open receipts and payments') : part === 'spent' ? to(role, 'payments', 'Open payment verification') : to(role, `receipts-payments${q}`, 'Open receipts and payments');
    return role === 'SUPERINTENDENT' ? to(role, 'reports', 'Open reports') : undefined;
  }
  if (isHostelRole(role)) return undefined;
  // a college account other than the Block Grant has no budget: its receipts, or its statement
  if (fund !== BLOCK_GRANT) return part === 'in' ? receiptsPage(role, q) : to(role, `receipts-payments${q}`, 'Open receipts and payments');
  if (part === 'in') return receiptsPage(role);
  if (role === 'PRINCIPAL') return part === 'opening' || part === 'account' ? to(role, 'ledger', 'Open general ledger') : to(role, 'budget', 'Open budget monitoring');
  if (role === 'ACCOUNTANT') return part === 'spent' ? to(role, 'payments?tab=paid', 'Open payments') : part === 'balance' ? to(role, 'budget', 'Open budget overview') : to(role, 'ledger', 'Open general ledger');
  return role === 'SUPERINTENDENT' ? to(role, 'budgets', 'Open budget management') : undefined;
}

/** One account: the Block Grant account, any other college account, or a hostel account. */
export function fundDetail(s: S, fund: Fund, part: FundPart, role: Role): Detail {
  const f = fundSummary(s, fund);
  const net = netTransfer(f);
  const total = fundsOf(f);
  const grant = fund === BLOCK_GRANT;
  const hostel = deskOf(s, fund) === 'HOSTEL';
  const inLabel = 'Receipts';
  const solid: DetailTone = hostel ? 'leafSolid' : grant ? 'brandSolid' : 'skySolid';
  const kicker = accountLabel(s, fund);
  const action = fundAction(s, role, fund, part);
  const start = fyStart(s.fy);
  const formula = net === 0 ? `Opening balance + ${inLabel} − Payments = Balance.` : `Opening balance + ${inLabel} − Payments ${net > 0 ? '+' : '−'} Transfers = Balance.`;
  /** Money moved to or from the college's other accounts, as a line of its own. */
  const transferRow = (): DetailRow[] => net === 0 ? [] : [{ label: net > 0 ? '+ Moved in from other accounts' : '− Moved out to other accounts', value: inr(Math.abs(net)), pct: pct(Math.abs(net), total) }];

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
    // Transfers in are not receipts: they are shown under Balance.
    const heads = receiptsByHead(s, fund).filter(h => h.amount > 0 && h.kind !== 'transfer');
    const count = sum(heads.map(h => h.count));
    // Money that reached the account without a receipt, such as interest booked from the bank statement.
    const unlisted = f.moneyIn - sum(heads.map(h => h.amount));
    const extra = unlisted > 0 ? [{ label: 'Booked from the bank statement, such as interest', amount: unlisted }] : [];
    const byHead = () => topRows([...heads.map(h => ({ label: h.name, amount: h.amount, sub: plural(h.count, 'receipt') })), ...extra], heads.length + extra.length <= 5 ? 5 : 4, n => `${n} other receipt ${n === 1 ? 'head' : 'heads'}`);
    if (grant) {
      // The Block Grant is shown instalment by instalment, while everything fits in five lines.
      const posted = s.sanctions.filter(x => x.status === 'Posted').sort((a, b) => a.date.localeCompare(b.date));
      const grantHead = heads.find(h => h.kind === 'grant');
      const others = heads.filter(h => h.kind !== 'grant').sort((a, b) => b.amount - a.amount);
      let rows: DetailRow[];
      if (grantHead && posted.length + others.length + extra.length <= 5) {
        const max = Math.max(1, ...posted.map(x => x.amount), ...others.map(h => h.amount), unlisted);
        rows = [
          ...posted.map(x => ({ label: `Block Grant · ${INSTALMENT[x.quarter]}`, sub: `${fmtDate(x.date)} · ${x.refNo}`, value: inr(x.amount), pct: pct(x.amount, max) })),
          ...others.map(h => ({ label: h.name, sub: plural(h.count, 'receipt'), value: inr(h.amount), pct: pct(h.amount, max) })),
          ...extra.map(x => ({ label: x.label, value: inr(x.amount), pct: pct(x.amount, max) })),
        ];
      } else rows = byHead();
      return {
        kicker, tone: 'leaf', label: inLabel, value: inr(f.moneyIn), sub: count ? `${plural(count, 'receipt')} posted this year` : 'No receipt posted yet',
        title: 'What was received', rows, empty: 'Nothing has been received yet. The Assistant records each receipt, starting with the Block Grant when the order arrives.',
        note: 'A receipt is counted here once the Assistant posts it to the ledger.', action,
      };
    }
    if (!hostel) {
      return {
        kicker, tone: 'leaf', label: inLabel, value: inr(f.moneyIn), sub: count ? `${plural(count, 'receipt')} posted this year` : 'No receipt posted yet',
        title: 'What was received', rows: byHead(), empty: 'Nothing has been received into this account yet. The Assistant records each receipt.',
        note: 'A receipt is counted here once the Assistant posts it to the ledger.', action,
      };
    }
    const students = new Set(s.collections.filter(c => (c.fund ?? MAIN_HOSTEL) === fund).map(c => c.studentId)).size;
    return {
      kicker, tone: 'leaf', label: inLabel, value: inr(f.moneyIn), sub: count ? `${plural(count, 'receipt')} this year${students ? ` · ${plural(students, 'student')} paid` : ''}` : 'No receipt recorded yet',
      title: 'What was received', rows: byHead(), empty: 'Nothing has been received yet. Each receipt the Hostel accountant records is added here.',
      note: 'Hostel money comes from the students and from any other receipt head the Hostel accountant adds. The Block Grant is not for the hostel.', action,
    };
  }
  if (part === 'spent') {
    // Paid from this account: by budget head for the Block Grant, by payment head for every other account.
    const byName = (items: { name: string; amount: number }[]) => {
      const m = new Map<string, number>();
      items.forEach(i => m.set(i.name, (m.get(i.name) ?? 0) + i.amount));
      return [...m.entries()].map(([label, amount]) => ({ label, amount }));
    };
    const lines = grant ? s.heads.map(h => ({ label: `${h.code} · ${h.name}`, amount: headRow(s, h.id).paid })).filter(h => h.amount > 0)
      : hostel ? byName(s.expenses.filter(e => e.fund === fund && e.status === 'Paid').map(e => ({ name: e.category, amount: e.amount })))
      : byName(s.bills.filter(b => b.fund === fund && b.status === 'Paid').map(b => ({ name: b.category || 'Other payments', amount: b.amount })));
    const rows = topRows(lines, 4, n => `${n} other ${n === 1 ? 'head' : 'heads'}`);
    const other = f.spent - sum(lines.map(l => l.amount));
    if (other > 0) rows.push({ label: 'Bank charges and other', value: inr(other) });
    return {
      kicker, tone: 'amber', label: 'Payments', value: inr(f.spent), sub: `${Math.round(f.spentPct)}% of this year's funds`, title: 'Where it went', rows, action,
      empty: hostel ? 'Nothing has been spent yet. Spending appears here once the Hostel accountant pays what the Principal has approved.' : 'Nothing has been spent yet. Spending appears here once the Assistant pays what the Principal has approved.',
      note: (hostel ? 'Every hostel payment is verified by the Warden and approved by the Principal before it is paid and counted here.' : 'Only what has actually been paid is counted here. Payments approved but not yet paid are shown under Balance.')
        + (f.transfersOut > 0 ? ` ${inr(f.transfersOut)} moved to other accounts is not a payment and is not counted here.` : ''),
    };
  }
  if (part === 'balance') {
    const rows: DetailRow[] = [];
    // college and hostel payments go the same way now: verified, approved, then paid
    const approved = hostel ? sum(s.expenses.filter(e => e.fund === fund && e.status === 'Approved').map(e => e.amount)) : sum(s.bills.filter(b => b.fund === fund && b.status === 'Approved').map(b => b.amount));
    const waiting = f.pending - approved;
    rows.push({ label: 'Approved payments, not yet paid', value: inr(approved), pct: pct(approved, f.balance) });
    rows.push({ label: 'Payments waiting for verification or approval', value: inr(waiting), pct: pct(waiting, f.balance) });
    rows.push({ label: hostel ? 'Free to spend' : 'Free to use', value: inr(f.available), pct: pct(f.available, f.balance) });
    return { kicker, tone: solid, label: 'Balance', value: inr(f.balance), sub: `${100 - Math.round(f.spentPct)}% of this year's funds still available`, title: 'What the balance is kept for', rows, note: net === 0 ? formula : `${formula} ${net > 0 ? `${inr(net)} was moved in from other accounts` : `${inr(-net)} was moved out to other accounts`} this year.`, action };
  }
  const bank = bankOf(s, fund);
  const lastEntry = last(s.journals.filter(j => j.lines.some(l => l.account === bank)).sort((a, b) => a.date.localeCompare(b.date)));
  const about = accountNote(s, fund).replace(/\.$/, '');
  return {
    kicker, tone: solid, label: 'Balance today', value: inr(f.balance), sub: `As on ${fmtDate(s.today)}`, title: 'How the balance is made up', action,
    rows: [
      { label: 'Opening balance', value: inr(f.opening), pct: pct(f.opening, total) },
      { label: `+ ${inLabel}`, value: inr(f.moneyIn), pct: pct(f.moneyIn, total) },
      { label: '− Payments', value: inr(f.spent), pct: pct(f.spent, total) },
      ...transferRow(),
      { label: '= Balance', value: inr(f.balance), pct: pct(f.balance, total) },
    ],
    note: `${about ? `${about}. ` : ''}${lastEntry ? `Last entry: ${lastEntry.narration}, on ${fmtDate(lastEntry.date)}.` : 'No entry has been posted to this account yet.'}`,
  };
}

/** A block of accounts (the other college accounts, or the hostel accounts): the figure, then the accounts that make it up. */
export function accountsDetail(s: S, set: AccountSet, part: FundPart, role: Role): Detail {
  const list = accountSet(s, set);
  const f = accountsTotal(list);
  const kicker = SET_LABEL[set];
  const count = plural(list.length, 'account');
  const action = to(role, 'accounts', 'Open all accounts');
  const title = 'Account by account';
  // the largest accounts as bars, the rest folded into one line; accounts with nothing to show are left out
  const by = (pick: (r: AccountRow) => number) => topRows(list.map(r => ({ label: r.account.name, sub: set === 'HOSTEL' ? undefined : r.account.group, amount: pick(r) })), 6, n => `${n} other ${n === 1 ? 'account' : 'accounts'}`);

  if (part === 'opening') {
    return {
      kicker, tone: 'sky', label: 'Opening balance', value: inr(f.opening), sub: `${count} · on ${fmtDate(fyStart(s.fy))}`, title, rows: by(r => r.opening), action,
      empty: 'None of these accounts had a balance when the year began.',
      note: 'What was left in each account when last year closed. It does not change during the year.',
    };
  }
  if (part === 'in') {
    const n = list.filter(r => r.moneyIn > 0).length;
    return {
      kicker, tone: 'leaf', label: 'Receipts', value: inr(f.moneyIn), sub: n ? `Received into ${plural(n, 'account')} this year` : 'Nothing received yet', title, rows: by(r => r.moneyIn), action,
      empty: 'Nothing has been received into these accounts yet.',
      note: f.transfersIn > 0 ? `Money moved between the college's own accounts is not a receipt, so the ${inr(f.transfersIn)} moved in is not counted here.` : 'Money moved between the college\'s own accounts is not a receipt and is not counted here.',
    };
  }
  if (part === 'spent') {
    return {
      kicker, tone: 'amber', label: 'Payments', value: inr(f.spent), sub: `${Math.round(f.spentPct)}% of this year's funds`, title, rows: by(r => r.spent), action,
      empty: 'Nothing has been paid from these accounts yet.',
      note: (set === 'HOSTEL' ? 'Every hostel payment is approved by the Principal before it is counted here.' : 'Only what has actually been paid is counted here.')
        + ' Money moved between the college\'s own accounts is not a payment and is not counted here.',
    };
  }
  return {
    kicker, tone: set === 'HOSTEL' ? 'leafSolid' : set === 'OTHER_COLLEGE' ? 'skySolid' : 'brandSolid', label: part === 'balance' ? 'Balance' : 'Balance today', value: inr(f.balance), sub: `${count} · as on ${fmtDate(s.today)}`, title, rows: by(r => r.balance), action,
    empty: 'These accounts hold no money right now.',
    note: f.pending > 0 ? `${inr(f.pending)} of this is set aside for payments in progress, so ${inr(f.available)} is free to use.` : 'For each account: Opening balance + Receipts − Payments ± Transfers = Balance.',
  };
}

/** Every account of the college and the hostel together. */
export function bothDetail(s: S, role: Role): Detail {
  const g = fundSummary(s, BLOCK_GRANT);
  const others = accountSet(s, 'OTHER_COLLEGE'), hostel = accountSet(s, 'HOSTEL');
  const o = accountsTotal(others), h = accountsTotal(hostel);
  const total = g.balance + o.balance + h.balance;
  return {
    kicker: 'All accounts together', tone: 'brand', label: 'Balance', value: inr(total), sub: `${plural(1 + others.length + hostel.length, 'account')} · as on ${fmtDate(s.today)}`, title: 'Where the money is',
    rows: [
      { label: accountLabel(s, BLOCK_GRANT), sub: 'Spent against the budget heads', value: inr(g.balance), pct: pct(g.balance, total) },
      { label: SET_LABEL.OTHER_COLLEGE, sub: plural(others.length, 'account'), value: inr(o.balance), pct: pct(o.balance, total) },
      { label: SET_LABEL.HOSTEL, sub: `${plural(hostel.length, 'account')} · kept by the Hostel accountant`, value: inr(h.balance), pct: pct(h.balance, total) },
      { label: 'Receipts this year', value: inr(g.moneyIn + o.moneyIn + h.moneyIn) },
      { label: 'Payments this year', value: inr(g.spent + o.spent + h.spent) },
    ],
    note: 'College accounts and hostel accounts are kept apart. Hostel money is never used for college expenses, or the other way round.',
    action: to(role, 'accounts', 'Open all accounts'),
  };
}

// ───────── the Block Grant this year ─────────
// The grant is money the government releases in instalments into the Block Grant account. These figures are about the
// grant (what was released this year, the budget made against it, what was paid from it), not about the bank account,
// whose opening balance, receipts and payments are counted with all the other accounts.
export interface GrantYear { received: number; instalments: number; carried: number; approved: number; paid: number; unspent: number }
export function grantYear(s: Data): GrantYear {
  const posted = s.sanctions.filter(x => x.status === 'Posted');
  const rows = s.heads.map(h => headRow(s, h.id));
  const received = sum(posted.map(x => x.amount));
  const paid = sum(rows.map(r => r.paid));
  return {
    received, instalments: new Set(posted.map(x => x.quarter)).size, carried: fundSummary(s, BLOCK_GRANT).opening,
    approved: sum(rows.map(r => r.allocated)), paid, unspent: received - paid,
  };
}
export type GrantPart = 'received' | 'approved' | 'paid' | 'unspent';
export function grantDetail(s: S, part: GrantPart, role: Role): Detail {
  const g = grantYear(s);
  const kicker = 'Block Grant this year';
  const carriedNote = g.carried > 0 ? `The Block Grant account also holds ${inr(g.carried)} carried over from last year; it is counted with the opening balance of all accounts, not here.` : '';
  if (part === 'received') {
    const posted = s.sanctions.filter(x => x.status === 'Posted').sort((a, b) => a.date.localeCompare(b.date));
    const max = Math.max(1, ...posted.map(x => x.amount));
    return {
      kicker, tone: 'leaf', label: 'Grant received', value: inr(g.received), sub: `${g.instalments} of 4 instalments received`, title: 'Instalment by instalment',
      rows: posted.map(x => ({ label: INSTALMENT[x.quarter], sub: `${fmtDate(x.date)} · ${x.refNo}`, value: inr(x.amount), pct: pct(x.amount, max) })),
      empty: 'No instalment has been received yet. The Assistant records each one, with its sanction order, when the money reaches the Block Grant account.',
      note: carriedNote || undefined, action: receiptsPage(role),
    };
  }
  if (part === 'approved') {
    const list = s.budgets.filter(b => b.status === 'Approved');
    return { ...budgetsDetail(s, 'Approved budget', g.received > 0 ? `${pct(g.approved, g.received)}% of the grant received` : `${plural(list.length, 'budget')} approved`, 'sky', list, 'No budget has been approved yet. The Superintendent prepares it against the grant received and the Principal approves it.', 'Budget moved between heads by the Principal\'s note orders is included.', role), kicker };
  }
  if (part === 'paid') {
    const rows = s.heads.map(h => headRow(s, h.id)).filter(r => r.paid > 0).map(r => ({ label: `${r.code} · ${r.name}`, amount: r.paid }));
    return {
      kicker, tone: 'amber', label: 'Paid against budget', value: inr(g.paid), sub: g.approved > 0 ? `${pct(g.paid, g.approved)}% of the approved budget` : 'No budget approved yet', title: 'By budget head',
      rows: topRows(rows, 5, n => `${n} other ${n === 1 ? 'head' : 'heads'}`),
      empty: 'Nothing has been paid against the budget yet. A payment counts here once the Assistant pays what the Principal approved.',
      note: 'Only payments actually made are counted. Payments still with the Superintendent or the Principal reserve budget but are not paid yet.', action: budgetPage(role),
    };
  }
  return {
    kicker, tone: g.unspent < 0 ? 'rose' : 'brandSolid', label: g.unspent < 0 ? 'Paid beyond this year\'s grant' : 'Unspent grant', value: inr(Math.abs(g.unspent)),
    sub: g.received > 0 ? `${pct(Math.max(0, g.unspent), g.received)}% of the grant received` : 'No grant received yet', title: 'How it is worked out',
    rows: [
      { label: 'Grant received this year', value: inr(g.received), pct: g.received > 0 ? 100 : 0 },
      { label: '− Paid against budget', value: inr(g.paid), pct: pct(g.paid, g.received) },
      { label: g.unspent < 0 ? '= Paid from last year\'s carry-over' : '= Unspent grant', value: inr(Math.abs(g.unspent)), pct: pct(Math.abs(g.unspent), g.received) },
    ],
    note: carriedNote || undefined, action: budgetPage(role),
  };
}

// ───────── budget heads and budgets ─────────
const budgetPage = (role: Role): Go => role === 'PRINCIPAL' ? to(role, 'budget', 'Open budget monitoring') : role === 'ACCOUNTANT' ? to(role, 'budget', 'Open budget overview') : role === 'SUPERINTENDENT' ? to(role, 'budgets', 'Open budget management') : undefined;

export function headDetail(s: S, h: HeadRow, role: Role): Detail {
  const paidBills = s.bills.filter(b => b.headId === h.headId && b.status === 'Paid' && b.payment).sort((a, b) => a.payment!.date.localeCompare(b.payment!.date));
  const lastPaid = last(paidBills);
  const used = pct(h.paid + h.committed + h.reservedOut, h.allocated);
  const moved = h.movedIn - h.movedOut;
  return {
    kicker: `Budget head ${h.code}`, tone: h.available < 0 ? 'rose' : 'brand', label: h.name, value: inr(h.available), sub: `left to use · ${used}% of the budget is paid or reserved`, title: 'This head so far',
    rows: [
      { label: 'Budget approved', value: inr(h.allocated), pct: 100, ...(moved !== 0 ? { sub: `${moved > 0 ? 'includes ' : 'after '}${inr(Math.abs(moved))} moved ${moved > 0 ? 'in' : 'out'} by note orders` } : {}) },
      { label: 'Paid', value: inr(h.paid), pct: pct(h.paid, h.allocated) },
      { label: 'Reserved for payments in progress', value: inr(h.committed), pct: pct(h.committed, h.allocated) },
      ...(h.reservedOut > 0 ? [{ label: 'Held in a note waiting for the Principal', value: inr(h.reservedOut), pct: pct(h.reservedOut, h.allocated) }] : []),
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
    label: b.title, value: inr(budgetTotal(b)), sub: `${INSTALMENT[b.quarter]} · ${b.kind} · ${plural(b.lines.length, 'head')}`, title: 'Largest heads',
    rows: topRows(b.lines.map(l => ({ label: headLabel(s, l.headId), amount: l.amount })), 4, n => `${n} other ${n === 1 ? 'head' : 'heads'}`),
    empty: 'No amount has been entered in this budget yet.',
    note: ev ? `${ev.action} on ${fmtDate(ev.at)}${ev.remarks ? `: ${ev.remarks}` : '.'}` : undefined,
    action: budgetPage(role),
  };
}

/** A set of budgets behind one figure on the Superintendent's desk. */
export function budgetsDetail(s: S, label: string, sub: string, tone: DetailTone, list: Budget[], empty: string, note: string, role: Role): Detail {
  return {
    kicker: 'Budget', tone, label, value: inr(sum(list.map(budgetTotal))), sub, title: 'Budgets counted here',
    rows: list.slice(-5).reverse().map(b => ({ label: b.title, sub: `${INSTALMENT[b.quarter]} · ${b.status}`, value: inr(budgetTotal(b)) })),
    empty, note, action: budgetPage(role),
  };
}

export function availableBudgetDetail(s: S, role: Role): Detail {
  const rows = s.heads.map(h => headRow(s, h.id));
  const approved = sum(rows.map(r => r.allocated)), paid = sum(rows.map(r => r.paid)), committed = sum(rows.map(r => r.committed)), held = sum(rows.map(r => r.reservedOut));
  const available = approved - paid - committed - held;
  return {
    kicker: 'Budget', tone: available < 0 ? 'rose' : 'leaf', label: 'Available budget', value: inr(available), sub: approved > 0 ? `${pct(available, approved)}% of the approved budget` : 'No budget approved yet', title: 'How it is worked out',
    rows: [
      { label: 'Approved budget', value: inr(approved), pct: approved > 0 ? 100 : 0 },
      { label: '− Paid', value: inr(paid), pct: pct(paid, approved) },
      { label: '− Reserved for payments in progress', value: inr(committed), pct: pct(committed, approved) },
      ...(held > 0 ? [{ label: '− Held in re-appropriation notes waiting for the Principal', value: inr(held), pct: pct(held, approved) }] : []),
      { label: '= Available', value: inr(available), pct: pct(Math.max(0, available), approved) },
    ],
    note: 'A payment reserves budget as soon as it is submitted, so the same money cannot be promised twice.', action: budgetPage(role),
  };
}

// ───────── payments, purchases, tenders, hostel payments ─────────
export function billDetail(s: S, b: Bill, action: Go): Detail {
  const ev = last(b.history);
  // from the Block Grant account a payment sits on a budget head; from any other account, on a payment head
  const budgeted = b.fund === BLOCK_GRANT;
  const rows: DetailRow[] = [
    ...(budgeted ? [{ label: 'Budget head', value: headLabel(s, b.headId) }] : [{ label: 'Paid from', value: accountLabel(s, b.fund) }, { label: 'Payment head', value: b.category || '—' }]),
    { label: 'Invoice number', value: b.invoiceNo || '—' },
    { label: 'Payment date', value: fmtDate(b.date) },
    { label: 'Tax included', value: inr(b.tax) },
  ];
  if (budgeted && b.status !== 'Paid') rows.push({ label: 'Left in this head after this payment', value: inr(headRow(s, b.headId, b.id).available - b.amount) });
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

/** Purchases whose need waits for the Superintendent: the requisition at its estimate, before any tender. */
export function purchasesDetail(s: S, list: Purchase[], role: Role): Detail {
  return {
    kicker: 'Waiting at your desk', tone: list.length ? 'amber' : 'neutral', label: 'Purchase needs to verify', value: inr(sum(list.map(purchaseTotal))), sub: `${plural(list.length, 'requisition')} · estimated value`, title: 'Requisitions here now',
    rows: list.slice(0, 5).map(p => ({ label: p.title, sub: `${p.reqNo} · ${plural(p.items.length, 'item')} · ${headLabel(s, p.headId)}`, value: inr(purchaseTotal(p)) })),
    empty: 'No purchase need is waiting. They arrive here when the Assistant submits a requisition.',
    note: list.length ? 'Check the need and that the head has budget for the estimate. Once the Principal approves it, the tender is published.' : undefined, action: to(role, 'purchases', 'Open purchase verification'),
  };
}
/** Purchases whose tender evaluation waits for the Superintendent: the recommended bid that the award would hold on the head. */
export function tendersDetail(s: S, list: Purchase[], role: Role): Detail {
  return {
    kicker: 'Waiting at your desk', tone: list.length ? 'amber' : 'neutral', label: 'Tender awards to verify', value: inr(sum(list.map(purchaseValue))), sub: `${plural(list.length, 'tender')} · recommended bids`, title: 'Tenders here now',
    rows: list.slice(0, 5).map(p => ({ label: p.title, sub: `${p.tender?.refNo ?? p.reqNo} · ${plural(p.tender?.bids.length ?? 0, 'bid')} · ${vendorName(s, p.tender?.recommendedVendorId)}`, value: inr(purchaseValue(p)) })),
    empty: 'No tender is waiting. They arrive here when the Assistant sends a bid evaluation for review.',
    note: list.length ? 'The figure on each line is the recommended bid. On award it is held against the budget head.' : undefined, action: to(role, 'purchases', 'Open purchase verification'),
  };
}

/** One hostel payment. It is paid from one hostel account, so the balance shown is that account's. */
export function expenseDetail(s: S, e: HostelExpense, action: Go): Detail {
  const f = fundSummary(s, e.fund);
  const ev = last(e.history);
  const pending = e.status === 'Pending Verification' || e.status === 'Pending Principal Approval' || e.status === 'Approved';
  const where = e.status === 'Pending Verification' ? 'with the Warden' : e.status === 'Pending Principal Approval' ? 'with the Principal' : e.status === 'Approved' ? 'ready to pay' : e.status;
  const rows: DetailRow[] = [
    { label: 'Paid from', value: accountLabel(s, e.fund) },
    { label: 'Payment head', value: e.category },
    { label: 'Paid to', value: e.vendor || '—' },
  ];
  if (pending) rows.push({ label: 'Balance of this account now', value: inr(f.balance) }, { label: 'Balance after this payment', value: inr(f.balance - e.amount) });
  else rows.push({ label: e.payment ? 'Paid on' : 'Payment date', value: fmtDate(e.payment?.date ?? e.date) }, ...(e.payment ? [{ label: 'Voucher', value: `${e.payment.voucherNo} · ${e.payment.mode} · ${e.payment.ref}` }] : []));
  return {
    kicker: `Hostel payment · ${where}`, tone: e.status === 'Returned' || e.status === 'Rejected' ? 'rose' : e.status === 'Paid' ? 'leaf' : e.status === 'Approved' ? 'sky' : 'amber',
    label: e.description, value: inr(e.amount), sub: `${e.expNo} · ${fmtDate(e.date)}`, title: 'About this payment', rows,
    note: ev ? `${ev.action} on ${fmtDate(ev.at)}${ev.remarks ? `: ${ev.remarks}` : '.'}` : undefined, action,
  };
}
/** Hostel payments on their way (with the Warden, with the Principal, or approved and not yet paid), whichever hostel account they are paid from. */
export function expensesDetail(s: S, list: HostelExpense[], role: Role): Detail {
  const where = (e: HostelExpense) => (e.status === 'Pending Verification' ? 'with the Warden' : e.status === 'Pending Principal Approval' ? 'with the Principal' : 'ready to pay');
  const rows: DetailRow[] = list.slice(0, 5).map(e => ({ label: e.description, sub: `${e.expNo} · ${e.category} · ${where(e)}`, value: inr(e.amount) }));
  if (list.length > 5) rows.push({ label: `and ${list.length - 5} more`, value: inr(sum(list.slice(5).map(e => e.amount))) });
  return {
    kicker: 'Hostel accounts', tone: 'amber', label: 'Set aside for payments', value: inr(sum(list.map(e => e.amount))), sub: list.length ? `${plural(list.length, 'payment')} on their way` : 'Nothing is on its way', title: 'Payments not yet paid',
    rows, empty: 'Nothing is on its way. A payment stays here from when it is entered until it is paid, returned or rejected.',
    note: 'This money is set aside from the balance of the account it is paid from until each payment is paid, returned or rejected.', action: to(role, 'payments', role === 'WARDEN' ? 'Open payment verification' : 'Open hostel payments'),
  };
}
/** What can still be spent from the hostel accounts: all of them together, then account by account. */
export function freeToSpendDetail(s: S, role: Role): Detail {
  const list = accountRows(s, 'HOSTEL');
  const f = accountsTotal(list);
  const max = Math.max(1, ...list.map(r => r.available));
  return {
    kicker: 'Hostel accounts', tone: f.available < 0 ? 'rose' : 'leaf', label: 'Free to spend', value: inr(f.available), sub: `Balance ${inr(f.balance)} less ${inr(f.pending)} set aside for payments`, title: 'Account by account',
    rows: list.map(r => ({ label: r.account.name, sub: r.pending > 0 ? `Balance ${inr(r.balance)} · ${inr(r.pending)} set aside` : undefined, value: inr(r.available), pct: pct(Math.max(0, r.available), max) })),
    empty: 'There is no hostel account yet.',
    note: 'A new payment cannot be more than what is free in the account it is paid from.', action: to(role, 'payments', role === 'WARDEN' ? 'Open payment verification' : 'Open hostel payments'),
  };
}
export function studentsDetail(s: S, role: Role): Detail {
  const active = s.students.filter(x => x.active);
  const paid = active.filter(x => studentPaid(s, x.id) > 0).length;
  const rows: DetailRow[] = ([1, 2, 3, 4] as const).map(y => ({ label: `Year ${y}`, value: String(active.filter(x => x.year === y).length), pct: pct(active.filter(x => x.year === y).length, active.length) }));
  rows.push({ label: 'Have paid something this year', value: `${paid} of ${active.length}` });
  return {
    kicker: 'Hostel register', tone: 'sky', label: 'Hostel students', value: String(active.length), sub: s.students.length === active.length ? 'All on the register are active' : `${s.students.length - active.length} inactive on the register`,
    title: 'Active students by year', rows, empty: 'No student is on the register yet.', action: to(role, 'students', role === 'WARDEN' ? 'Open student management' : 'Open hostel students'),
  };
}
/** Paid hostel payments under one payment head, from every hostel account. */
export function categoryDetail(s: S, category: string, role: Role): Detail {
  const list = s.expenses.filter(e => e.status === 'Paid' && e.category === category).sort((a, b) => b.date.localeCompare(a.date));
  const all = sum(s.expenses.filter(e => e.status === 'Paid').map(e => e.amount));
  const rows: DetailRow[] = list.slice(0, 5).map(e => ({ label: e.description, sub: `${e.expNo} · ${fmtDate(e.date)} · ${accountLabel(s, e.fund)}`, value: inr(e.amount) }));
  if (list.length > 5) rows.push({ label: `and ${list.length - 5} more`, value: inr(sum(list.slice(5).map(e => e.amount))) });
  return {
    kicker: 'Paid hostel payments', tone: 'amber', label: category, value: inr(sum(list.map(e => e.amount))), sub: `${plural(list.length, 'payment')} · ${pct(sum(list.map(e => e.amount)), all)}% of hostel spending`,
    title: 'Latest under this head', rows, action: to(role, 'payments', 'Open hostel payments'),
  };
}
export function collectionDetail(s: S, c: Collection, role: Role): Detail {
  const st = s.students.find(x => x.id === c.studentId);
  const fund = c.fund ?? MAIN_HOSTEL;
  return {
    kicker: `Receipt ${c.receiptNo}`, tone: 'leaf', label: st?.name ?? 'Student', value: inr(c.amount), sub: `${fmtDate(c.date)} · ${c.mode} · into ${accountLabel(s, fund)}`, title: 'About this receipt',
    rows: [
      { label: 'Receipt head', value: receiptHeadName(s, c.headId ?? HOSTEL_FEES_HEAD) },
      { label: 'Received for', value: c.description || '—' },
      { label: 'Roll number', value: st?.roll ?? '—' },
      { label: 'Room', value: st ? `${st.hostel} · ${st.room}` : '—' },
      { label: 'Paid by this student this year', value: inr(studentPaid(s, c.studentId)) },
    ],
    action: to(role, `receipts${accountQuery(fund, role)}`, 'Open hostel receipts'),
  };
}

// ───────── ledger and audit ─────────
export function journalDetail(s: S, j: Journal, role: Role): Detail {
  const amt = bankAmount(s, j);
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
      const verified = [...b.history].reverse().find(e => e.action.startsWith('Verified'));
      // Block Grant: what is left in the budget head. Any other account: what is left in that account.
      const h = headRow(s, b.headId, b.id);
      const f = fundSummary(s, b.fund);
      return {
        ...base, label: b.vendor, sub: `${b.billNo} · ${b.description}`,
        rows: [
          ...(b.fund === BLOCK_GRANT ? [
            { label: 'Budget head', value: headLabel(s, b.headId) },
            { label: 'Left in this head now', value: inr(h.available) },
            { label: 'Left after this payment', value: inr(h.available - b.amount) },
          ] : [
            { label: 'Paid from', value: accountLabel(s, b.fund) },
            { label: 'Payment head', value: b.category || '—' },
            { label: 'Balance of this account now', value: inr(f.balance) },
            { label: 'Balance after this payment', value: inr(f.balance - b.amount) },
          ]),
          { label: 'Verified by the Superintendent', value: verified ? fmtDate(verified.at) : '—' },
        ],
        note: `Invoice ${b.invoiceNo || 'not given'}. Tax of ${inr(b.tax)} is included.${verified?.remarks ? ` Superintendent's remarks: ${verified.remarks}` : ''}`,
      };
    }
  }
  if (item.kind === 'budgets') {
    const b = s.budgets.find(x => x.id === item.id);
    if (b) {
      const received = sum(s.sanctions.filter(x => x.status === 'Posted').map(x => x.amount));
      return {
        ...base, sub: `${INSTALMENT[b.quarter]} · ${b.kind} · ${plural(b.lines.length, 'head')} · ${waiting}`, title: 'Largest heads',
        rows: topRows(b.lines.map(l => ({ label: headLabel(s, l.headId), amount: l.amount })), 4, n => `${n} other ${n === 1 ? 'head' : 'heads'}`),
        note: `Block Grant received so far this year: ${inr(received)}.${b.remarks ? ` Superintendent's remarks: ${b.remarks}` : ''}`,
      };
    }
  }
  if (item.kind === 'reapp') {
    const m = (s.reappropriations ?? []).find(x => x.id === item.id);
    if (m) {
      // the note's own amount is held under the From head while it waits, so it is left out to show the head as it stands
      const from = headRow(s, m.fromHeadId, undefined, m.id), toRow = headRow(s, m.toHeadId);
      return {
        ...base, label: `${headLabel(s, m.fromHeadId)} to ${headLabel(s, m.toHeadId)}`, sub: `Note from the Superintendent · ${waiting}`, title: 'Before you order it',
        rows: [
          { label: 'From head', value: headLabel(s, m.fromHeadId) },
          { label: 'Left in it now', value: inr(from.available) },
          { label: 'Left after the order', value: inr(from.available - m.amount) },
          { label: 'To head', value: headLabel(s, m.toHeadId) },
          { label: 'Its budget now', value: inr(toRow.allocated) },
          { label: 'Its budget after the order', value: inr(toRow.allocated + m.amount) },
        ],
        note: `Reason: ${m.reason.trim().replace(/\.?$/, '.')} Ordering moves the budget at once and gives the note order a number. The total Block Grant budget does not change.`,
      };
    }
  }
  if (item.kind === 'purchases') {
    const p = s.purchases.find(x => x.id === item.id);
    if (p?.status === 'Need Approval') {
      const row = headRow(s, p.headId);
      return {
        ...base, kicker: 'Purchase need · waiting for you', sub: `${p.reqNo} · ${headLabel(s, p.headId)} · ${waiting}`, title: 'Items needed',
        rows: [...p.items.map(i => ({ label: i.name, sub: `${i.qty} × ${inr(i.rate)}`, value: inr(i.qty * i.rate) })), { label: `Available under ${row.name}`, value: inr(row.available) }],
        note: `${p.justification ? `${p.justification.trim().replace(/\.?$/, '.')} ` : ''}Approving lets the Assistant publish the tender. Nothing is held on the head until the award.`,
      };
    }
    if (p?.tender) {
      const max = Math.max(1, ...p.tender.bids.map(b => b.amount));
      const l1 = lowestBid(p), rec = recommendedBid(p);
      return {
        ...base, kicker: 'Tender award · waiting for you', sub: `${p.tender.refNo} · ${headLabel(s, p.headId)} · ${waiting}`, title: 'Bids received',
        rows: [...p.tender.bids].sort((a, b) => a.amount - b.amount).slice(0, 5).map(b => ({ label: vendorName(s, b.vendorId), sub: `${b.vendorId === p.tender?.recommendedVendorId ? 'Recommended · ' : ''}${b.qualified ? 'qualified' : 'not qualified'}${b.technicalScore ? ` · technical score ${b.technicalScore}` : ''}`, value: inr(b.amount), pct: pct(b.amount, max) })),
        note: `Estimate ${inr(purchaseTotal(p))}.${rec && l1 && rec.vendorId !== l1.vendorId ? ` The recommended bid is not the lowest qualified one (${inr(l1.amount)}).` : ''} Approving awards the tender, issues the purchase order and holds ${inr(rec?.amount ?? 0)} on the head.`,
      };
    }
  }
  const e = item.kind === 'hostel' ? s.expenses.find(x => x.id === item.id) : undefined;
  if (e) {
    const f = fundSummary(s, e.fund);
    return {
      ...base, kicker: 'Hostel payment · waiting for you', sub: `${e.expNo} · verified by the Warden · ${waiting}`,
      rows: [
        { label: 'Paid from', value: accountLabel(s, e.fund) },
        { label: 'Payment head', value: e.category },
        { label: 'Paid to', value: e.vendor || '—' },
        { label: 'Balance of this account now', value: inr(f.balance) },
        { label: 'Balance after this payment', value: inr(f.balance - e.amount) },
      ],
      note: `Approving sends it to the Hostel accountant to pay from ${accountLabel(s, e.fund)}.` + (e.remarks ? ` Hostel accountant's remarks: ${e.remarks}` : ''),
    };
  }
  return { ...base, sub: item.sub, rows: [] };
}
