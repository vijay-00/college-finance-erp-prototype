import { Navigate, Route, Routes } from 'react-router-dom';
import { useStore } from './lib/store';
import { ROLE_PATH } from './lib/types';
import { RoleArea } from './layout/Shell';
import Login from './pages/Login';

import AccountantDashboard from './pages/accountant/Dashboard';
import Sanctions from './pages/accountant/Sanctions';
import BudgetOverview from './pages/accountant/BudgetOverview';
import Bills from './pages/accountant/Bills';
import Payments from './pages/accountant/Payments';
import Purchases from './pages/accountant/Purchases';
import Tenders from './pages/accountant/Tenders';

import SuperintendentDashboard from './pages/superintendent/Dashboard';
import SanctionOverview from './pages/superintendent/SanctionOverview';
import Budgets from './pages/superintendent/Budgets';
import BillVerification from './pages/superintendent/BillVerification';
import PurchaseVerification from './pages/superintendent/PurchaseVerification';
import TenderReview from './pages/superintendent/TenderReview';
import ApprovalHistory from './pages/superintendent/ApprovalHistory';

import PrincipalDashboard from './pages/principal/Dashboard';
import Approvals from './pages/principal/Approvals';
import BudgetMonitoring from './pages/principal/BudgetMonitoring';
import HostelOverview from './pages/principal/HostelOverview';
import AuditTrail from './pages/principal/AuditTrail';

import WardenDashboard from './pages/warden/Dashboard';
import Students from './pages/warden/Students';
import Collections from './pages/warden/Collections';
import Expenses from './pages/warden/Expenses';
import HostelReports from './pages/warden/HostelReports';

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
        <Route path="sanctions" element={<Sanctions />} />
        <Route path="budget" element={<BudgetOverview />} />
        <Route path="bills" element={<Bills />} />
        <Route path="payments" element={<Payments />} />
        <Route path="purchases" element={<Purchases />} />
        <Route path="tenders" element={<Tenders />} />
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
        <Route path="sanctions" element={<SanctionOverview />} />
        <Route path="budgets" element={<Budgets />} />
        <Route path="bills" element={<BillVerification />} />
        <Route path="purchases" element={<PurchaseVerification />} />
        <Route path="tenders" element={<TenderReview />} />
        <Route path="history" element={<ApprovalHistory />} />
        <Route path="documents" element={<Documents />} />
        <Route path="reports" element={<Reports />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="*" element={<Navigate to="/superintendent" replace />} />
      </Route>

      <Route path="/principal" element={<RoleArea role="PRINCIPAL" />}>
        <Route index element={<PrincipalDashboard />} />
        <Route path="approvals" element={<Approvals />} />
        <Route path="sanctions" element={<SanctionOverview />} />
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

      <Route path="/warden" element={<RoleArea role="WARDEN" />}>
        <Route index element={<WardenDashboard />} />
        <Route path="students" element={<Students />} />
        <Route path="collections" element={<Collections />} />
        <Route path="expenses" element={<Expenses />} />
        <Route path="reports" element={<HostelReports />} />
        <Route path="documents" element={<Documents />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="*" element={<Navigate to="/warden" replace />} />
      </Route>

      <Route path="*" element={<Home />} />
    </Routes>
  );
}
