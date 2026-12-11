import { Navigate, Route, Routes } from 'react-router-dom';
import { useStore } from './lib/store';
import { ROLE_PATH } from './lib/types';
import { RoleArea } from './layout/Shell';
import Login from './pages/Login';

import AccountantDashboard from './pages/accountant/Dashboard';
import BudgetOverview from './pages/accountant/BudgetOverview';
import Payments from './pages/accountant/Payments';
import Purchases from './pages/accountant/Purchases';

import SuperintendentDashboard from './pages/superintendent/Dashboard';
import Budgets from './pages/superintendent/Budgets';
import BillVerification from './pages/superintendent/BillVerification';
import PurchaseVerification from './pages/superintendent/PurchaseVerification';
import ApprovalHistory from './pages/superintendent/ApprovalHistory';

import PrincipalDashboard from './pages/principal/Dashboard';
import Approvals from './pages/principal/Approvals';
import BudgetMonitoring from './pages/principal/BudgetMonitoring';
import HostelOverview from './pages/principal/HostelOverview';
import AuditTrail from './pages/principal/AuditTrail';

import WardenDashboard from './pages/warden/Dashboard';
import Students from './pages/warden/Students';
import PaymentVerification from './pages/warden/PaymentVerification';
import HostelReports from './pages/warden/HostelReports';

import HostelDashboard from './pages/hostel/Dashboard';
import HostelPayments from './pages/hostel/Payments';

import Accounts from './pages/shared/Accounts';
import Receipts from './pages/shared/Receipts';
import ReceiptsPayments from './pages/shared/ReceiptsPayments';
import AuditStatements from './pages/shared/AuditStatements';
import GeneralLedger from './pages/shared/GeneralLedger';
import DayBook from './pages/shared/DayBook';
import TrialBalance from './pages/shared/TrialBalance';
import BankReconciliation from './pages/shared/BankReconciliation';
import Documents from './pages/shared/Documents';
import Reports from './pages/shared/Reports';
import Notifications from './pages/shared/Notifications';

function Home() {
  const role = useStore(s => s.role);
  return <Navigate to={role ? ROLE_PATH[role] : '/login'} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route path="/accountant" element={<RoleArea role="ACCOUNTANT" />}>
        <Route index element={<AccountantDashboard />} />
        <Route path="accounts" element={<Accounts />} />
        <Route path="receipts" element={<Receipts />} />
        <Route path="payments" element={<Payments />} />
        <Route path="receipts-payments" element={<ReceiptsPayments />} />
        <Route path="statements" element={<AuditStatements />} />
        <Route path="budget" element={<BudgetOverview />} />
        {/* old addresses, kept so saved links and old notices still land somewhere sensible */}
        <Route path="sanctions" element={<Navigate to="/accountant/receipts" replace />} />
        <Route path="bills" element={<Navigate to="/accountant/payments" replace />} />
        <Route path="purchases" element={<Purchases />} />
        {/* tenders are now a stage of each purchase */}
        <Route path="tenders" element={<Navigate to="/accountant/purchases" replace />} />
        <Route path="ledger" element={<GeneralLedger />} />
        <Route path="daybook" element={<DayBook />} />
        <Route path="trial-balance" element={<TrialBalance />} />
        <Route path="bank" element={<BankReconciliation />} />
        <Route path="documents" element={<Documents />} />
        <Route path="reports" element={<Reports />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="*" element={<Navigate to="/accountant" replace />} />
      </Route>

      <Route path="/superintendent" element={<RoleArea role="SUPERINTENDENT" />}>
        <Route index element={<SuperintendentDashboard />} />
        <Route path="accounts" element={<Accounts />} />
        {/* the Superintendent does not work with receipts */}
        <Route path="receipts" element={<Navigate to="/superintendent" replace />} />
        <Route path="budgets" element={<Budgets />} />
        <Route path="payments" element={<BillVerification />} />
        <Route path="receipts-payments" element={<ReceiptsPayments />} />
        <Route path="statements" element={<AuditStatements />} />
        <Route path="ledger" element={<GeneralLedger />} />
        <Route path="daybook" element={<DayBook />} />
        <Route path="trial-balance" element={<TrialBalance />} />
        <Route path="bank" element={<BankReconciliation />} />
        <Route path="sanctions" element={<Navigate to="/superintendent" replace />} />
        <Route path="bills" element={<Navigate to="/superintendent/payments" replace />} />
        <Route path="purchases" element={<PurchaseVerification />} />
        <Route path="tenders" element={<Navigate to="/superintendent/purchases" replace />} />
        <Route path="history" element={<ApprovalHistory />} />
        <Route path="documents" element={<Documents />} />
        <Route path="reports" element={<Reports />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="*" element={<Navigate to="/superintendent" replace />} />
      </Route>

      <Route path="/principal" element={<RoleArea role="PRINCIPAL" />}>
        <Route index element={<PrincipalDashboard />} />
        <Route path="approvals" element={<Approvals />} />
        <Route path="accounts" element={<Accounts />} />
        {/* the Principal does not work with receipts; each account's receipts are in its receipts and payments statement */}
        <Route path="receipts" element={<Navigate to="/principal/receipts-payments" replace />} />
        <Route path="receipts-payments" element={<ReceiptsPayments />} />
        <Route path="statements" element={<AuditStatements />} />
        <Route path="sanctions" element={<Navigate to="/principal/receipts-payments" replace />} />
        <Route path="budget" element={<BudgetMonitoring />} />
        <Route path="hostel" element={<HostelOverview />} />
        <Route path="bank" element={<BankReconciliation />} />
        <Route path="ledger" element={<GeneralLedger />} />
        <Route path="daybook" element={<DayBook />} />
        <Route path="trial-balance" element={<TrialBalance />} />
        <Route path="reports" element={<Reports />} />
        <Route path="documents" element={<Documents />} />
        <Route path="audit" element={<AuditTrail />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="*" element={<Navigate to="/principal" replace />} />
      </Route>

      {/* the hostel's Superintendent: the student register, verifying hostel payments, the hostel's books */}
      <Route path="/warden" element={<RoleArea role="WARDEN" />}>
        <Route index element={<WardenDashboard />} />
        <Route path="students" element={<Students />} />
        <Route path="accounts" element={<Accounts />} />
        {/* the Warden does not work with receipts; the Hostel accountant records them */}
        <Route path="receipts" element={<Navigate to="/warden" replace />} />
        <Route path="payments" element={<PaymentVerification />} />
        <Route path="receipts-payments" element={<ReceiptsPayments />} />
        <Route path="statements" element={<AuditStatements />} />
        <Route path="ledger" element={<GeneralLedger />} />
        <Route path="daybook" element={<DayBook />} />
        <Route path="trial-balance" element={<TrialBalance />} />
        <Route path="bank" element={<BankReconciliation />} />
        <Route path="collections" element={<Navigate to="/warden" replace />} />
        <Route path="expenses" element={<Navigate to="/warden/payments" replace />} />
        <Route path="reports" element={<HostelReports />} />
        <Route path="documents" element={<Documents />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="*" element={<Navigate to="/warden" replace />} />
      </Route>

      {/* the hostel's Assistant: the hostel accounts, receipts and payments */}
      <Route path="/hostel-accountant" element={<RoleArea role="HOSTEL_ACCOUNTANT" />}>
        <Route index element={<HostelDashboard />} />
        <Route path="accounts" element={<Accounts />} />
        <Route path="receipts" element={<Receipts />} />
        <Route path="payments" element={<HostelPayments />} />
        <Route path="students" element={<Students />} />
        <Route path="receipts-payments" element={<ReceiptsPayments />} />
        <Route path="statements" element={<AuditStatements />} />
        <Route path="ledger" element={<GeneralLedger />} />
        <Route path="daybook" element={<DayBook />} />
        <Route path="trial-balance" element={<TrialBalance />} />
        <Route path="bank" element={<BankReconciliation />} />
        <Route path="reports" element={<HostelReports />} />
        <Route path="documents" element={<Documents />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="*" element={<Navigate to="/hostel-accountant" replace />} />
      </Route>

      <Route path="*" element={<Home />} />
    </Routes>
  );
}
