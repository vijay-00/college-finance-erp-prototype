import {
  Activity, BadgeIndianRupee, BedDouble, BookOpen, BookText, ClipboardCheck, FileBarChart, FileCheck2, FileText, FolderOpen,
  HandCoins, History, Landmark, LayoutDashboard, PieChart, ReceiptIndianRupee, Scale, ScrollText, ShieldCheck, ShoppingCart, Users, type LucideIcon,
} from 'lucide-react';
import type { Desk, Role } from '../lib/types';
import type { State } from '../lib/store';
import { principalCounts } from '../lib/selectors';

export interface NavItem { to: string; label: string; icon: LucideIcon; count?: (s: State) => number }
export interface NavGroup { title?: string; items: NavItem[] }

const P = (s: State) => principalCounts(s, s.today);
/** Receipts still in draft in any account of one office. */
const draftReceipts = (s: State, desk: Desk) => s.receipts.filter(r => r.status === 'Draft' && s.accounts.some(a => a.id === r.fund && a.desk === desk)).length;
const ACCOUNTS: NavItem = { to: 'accounts', label: 'Accounts', icon: Landmark };
/** The statements the office prepares for the yearly audit. Sits right after "Receipts and payments" on every desk. */
const STATEMENTS: NavItem = { to: 'statements', label: 'Audit statements', icon: ScrollText };
/**
 * The college's books, the same six on the Assistant's, the Superintendent's and the Principal's desks.
 * Only the Assistant matches bank statement lines; the other desks see the reconciliation read-only.
 */
const books = (bankCount?: NavItem['count']): NavGroup => ({ title: 'Books', items: [
  { to: 'receipts-payments', label: 'Receipts and payments', icon: FileText },
  STATEMENTS,
  { to: 'ledger', label: 'General ledger', icon: BookOpen },
  { to: 'daybook', label: 'Day book', icon: BookText },
  { to: 'trial-balance', label: 'Trial balance', icon: Scale },
  { to: 'bank', label: 'Bank reconciliation', icon: ClipboardCheck, count: bankCount },
] });

export const NAV: Record<Role, NavGroup[]> = {
  ACCOUNTANT: [
    { items: [{ to: '', label: 'Dashboard', icon: LayoutDashboard }] },
    { title: 'Money in and out', items: [
      ACCOUNTS,
      { to: 'receipts', label: 'Receipts', icon: HandCoins, count: s => s.sanctions.filter(x => x.status === 'Draft').length + draftReceipts(s, 'COLLEGE') },
      { to: 'payments', label: 'Payments', icon: BadgeIndianRupee, count: s => s.bills.filter(b => b.status === 'Approved' || b.status === 'Returned' || b.status === 'Draft').length },
      { to: 'budget', label: 'Budget overview', icon: PieChart },
    ] },
    { title: 'Procurement', items: [
      // one purchase from need to payment; the count is what waits for the Assistant: returned work, tenders to publish, goods to record
      { to: 'purchases', label: 'Purchases and tenders', icon: ShoppingCart, count: s => s.purchases.filter(p => p.status === 'Returned' || p.status === 'Ready to Tender' || p.status === 'Evaluation Returned' || p.status === 'Ordered').length },
    ] },
    books(s => s.bankLines.filter(l => !l.matchedJournalId).length),
    { title: 'Records', items: [
      { to: 'documents', label: 'Documents', icon: FolderOpen },
      { to: 'reports', label: 'Reports', icon: FileBarChart },
    ] },
  ],
  SUPERINTENDENT: [
    { items: [{ to: '', label: 'Dashboard', icon: LayoutDashboard }] },
    { title: 'Budget', items: [
      ACCOUNTS,
      { to: 'budgets', label: 'Budget management', icon: PieChart, count: s => s.budgets.filter(b => b.status === 'Draft' || b.status === 'Returned').length },
    ] },
    { title: 'Verification', items: [
      { to: 'payments', label: 'Payment verification', icon: FileCheck2, count: s => s.bills.filter(b => b.status === 'Pending Verification').length },
      { to: 'purchases', label: 'Purchase verification', icon: ShoppingCart, count: s => s.purchases.filter(p => p.status === 'Need Verification' || p.status === 'Award Verification').length },
      { to: 'history', label: 'Approval history', icon: History },
    ] },
    books(),
    { title: 'Records', items: [
      { to: 'documents', label: 'Documents', icon: FolderOpen },
      { to: 'reports', label: 'Reports', icon: FileBarChart },
    ] },
  ],
  PRINCIPAL: [
    { items: [
      { to: '', label: 'Executive dashboard', icon: LayoutDashboard },
      { to: 'approvals', label: 'Approval centre', icon: FileCheck2, count: s => P(s).total },
    ] },
    { title: 'Finance', items: [
      ACCOUNTS,
      { to: 'budget', label: 'Budget monitoring', icon: Activity },
      { to: 'hostel', label: 'Hostel management', icon: BedDouble },
    ] },
    books(),
    { title: 'Records', items: [
      { to: 'reports', label: 'Reports', icon: FileBarChart },
      { to: 'documents', label: 'Documents', icon: FolderOpen },
      { to: 'audit', label: 'Audit trail', icon: ShieldCheck },
    ] },
  ],
  // The hostel's Superintendent: keeps the student register and verifies hostel payments; reads the hostel's books.
  WARDEN: [
    { items: [{ to: '', label: 'Dashboard', icon: LayoutDashboard }] },
    { title: 'Hostel', items: [
      ACCOUNTS,
      { to: 'students', label: 'Student management', icon: Users },
    ] },
    { title: 'Verification', items: [
      { to: 'payments', label: 'Payment verification', icon: FileCheck2, count: s => s.expenses.filter(e => e.status === 'Pending Verification').length },
    ] },
    books(),
    { title: 'Records', items: [
      { to: 'reports', label: 'Hostel reports', icon: FileBarChart },
      { to: 'documents', label: 'Documents', icon: FolderOpen },
    ] },
  ],
  // The hostel's Assistant: keeps the hostel accounts, records every hostel receipt, enters hostel payments and pays them once approved.
  HOSTEL_ACCOUNTANT: [
    { items: [{ to: '', label: 'Dashboard', icon: LayoutDashboard }] },
    { title: 'Money in and out', items: [
      ACCOUNTS,
      { to: 'receipts', label: 'Receipts', icon: HandCoins, count: s => draftReceipts(s, 'HOSTEL') },
      { to: 'payments', label: 'Payments', icon: ReceiptIndianRupee, count: s => s.expenses.filter(e => e.status === 'Approved' || e.status === 'Returned').length },
      { to: 'students', label: 'Hostel students', icon: Users },
    ] },
    books(s => s.bankLines.filter(l => !l.matchedJournalId && s.accounts.some(a => a.id === l.fund && a.desk === 'HOSTEL')).length),
    { title: 'Records', items: [
      { to: 'reports', label: 'Hostel reports', icon: FileBarChart },
      { to: 'documents', label: 'Documents', icon: FolderOpen },
    ] },
  ],
};
