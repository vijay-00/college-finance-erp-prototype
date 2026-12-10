import {
  Activity, BadgeIndianRupee, BedDouble, BookOpen, BookText, ClipboardCheck, FileBarChart, FileCheck2, FileText, FolderOpen, Gavel,
  HandCoins, History, LayoutDashboard, PieChart, ReceiptIndianRupee, Scale, ShieldCheck, ShoppingCart, Users, type LucideIcon,
} from 'lucide-react';
import type { Role } from '../lib/types';
import type { State } from '../lib/store';
import { principalCounts } from '../lib/selectors';

export interface NavItem { to: string; label: string; icon: LucideIcon; count?: (s: State) => number }
export interface NavGroup { title?: string; items: NavItem[] }

const P = (s: State) => principalCounts(s, s.today);

export const NAV: Record<Role, NavGroup[]> = {
  ACCOUNTANT: [
    { items: [{ to: '', label: 'Dashboard', icon: LayoutDashboard }] },
    { title: 'Money in and out', items: [
      { to: 'receipts', label: 'Receipts', icon: HandCoins, count: s => s.sanctions.filter(x => x.status === 'Draft').length + s.receipts.filter(r => r.fund === 'COLLEGE' && r.status === 'Draft').length },
      { to: 'payments', label: 'Payments', icon: BadgeIndianRupee, count: s => s.bills.filter(b => b.status === 'Approved' || b.status === 'Returned' || b.status === 'Draft').length },
      { to: 'budget', label: 'Budget overview', icon: PieChart },
    ] },
    { title: 'Procurement', items: [
      { to: 'purchases', label: 'Purchase management', icon: ShoppingCart, count: s => s.purchases.filter(p => p.status === 'Approved' || p.status === 'Returned').length },
      { to: 'tenders', label: 'Tender management', icon: Gavel, count: s => s.tenders.filter(t => t.status === 'Returned').length },
    ] },
    { title: 'Accounts', items: [
      { to: 'receipts-payments', label: 'Receipts and payments', icon: FileText },
      { to: 'ledger', label: 'General ledger', icon: BookOpen },
      { to: 'daybook', label: 'Day book', icon: BookText },
      { to: 'trial-balance', label: 'Trial balance', icon: Scale },
      { to: 'bank', label: 'Bank reconciliation', icon: ClipboardCheck, count: s => s.bankLines.filter(l => !l.matchedJournalId).length },
    ] },
    { title: 'Records', items: [
      { to: 'documents', label: 'Documents', icon: FolderOpen },
      { to: 'reports', label: 'Reports', icon: FileBarChart },
    ] },
  ],
  SUPERINTENDENT: [
    { items: [{ to: '', label: 'Dashboard', icon: LayoutDashboard }] },
    { title: 'Budget', items: [
      { to: 'receipts', label: 'Receipts', icon: HandCoins },
      { to: 'budgets', label: 'Budget management', icon: PieChart, count: s => s.budgets.filter(b => b.status === 'Draft' || b.status === 'Returned').length },
    ] },
    { title: 'Verification', items: [
      { to: 'payments', label: 'Payment verification', icon: FileCheck2, count: s => s.bills.filter(b => b.status === 'Pending Verification').length },
      { to: 'purchases', label: 'Purchase verification', icon: ShoppingCart, count: s => s.purchases.filter(p => p.status === 'Pending Verification').length },
      { to: 'tenders', label: 'Tender review', icon: Gavel, count: s => s.tenders.filter(t => t.status === 'Pending Verification').length },
      { to: 'history', label: 'Approval history', icon: History },
    ] },
    { title: 'Records', items: [
      { to: 'receipts-payments', label: 'Receipts and payments', icon: FileText },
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
      { to: 'receipts', label: 'Receipts', icon: HandCoins },
      { to: 'budget', label: 'Budget monitoring', icon: Activity },
      { to: 'hostel', label: 'Hostel management', icon: BedDouble },
      { to: 'bank', label: 'Bank reconciliation', icon: ClipboardCheck },
    ] },
    { title: 'Accounts', items: [
      { to: 'receipts-payments', label: 'Receipts and payments', icon: FileText },
      { to: 'ledger', label: 'General ledger', icon: BookOpen },
      { to: 'daybook', label: 'Day book', icon: BookText },
      { to: 'trial-balance', label: 'Trial balance', icon: Scale },
    ] },
    { title: 'Records', items: [
      { to: 'reports', label: 'Reports', icon: FileBarChart },
      { to: 'documents', label: 'Documents', icon: FolderOpen },
      { to: 'audit', label: 'Audit trail', icon: ShieldCheck },
    ] },
  ],
  WARDEN: [
    { items: [{ to: '', label: 'Dashboard', icon: LayoutDashboard }] },
    { title: 'Hostel', items: [
      { to: 'students', label: 'Student management', icon: Users },
      { to: 'receipts', label: 'Receipts', icon: HandCoins, count: s => s.receipts.filter(r => r.fund === 'HOSTEL' && r.status === 'Draft').length },
      { to: 'payments', label: 'Payments', icon: ReceiptIndianRupee, count: s => s.expenses.filter(e => e.status === 'Returned').length },
    ] },
    { title: 'Records', items: [
      { to: 'receipts-payments', label: 'Receipts and payments', icon: FileText },
      { to: 'reports', label: 'Hostel reports', icon: FileBarChart },
      { to: 'documents', label: 'Documents', icon: FolderOpen },
    ] },
  ],
};
