import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from './admin/AdminLayout';
import { DialogHost } from './components/dialogs';
import { Loading } from './components/ui';
import './index.css';
import { HomeRedirect, RequireRole } from './lib/auth';
import { GoToApp, IS_CANDIDATE_APP } from './lib/portal';
import { PanelHome } from './components/BackToPanel';
import { ChangePasswordPage } from './pages/AccessPages';
import { CandidateLoginPage, InvitePage } from './pages/CandidatePage';
import { LoginPage } from './pages/LoginPage';

/**
 * Pages other than sign-in load on demand, so each app downloads only the screens
 * a person actually opens (the presenter engine, the admin editors and the charts
 * stay out of the first download).
 */
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(() => load().then((m): { default: ComponentType } => ({ default: m[name] })));
}
const AgentsPage = page(() => import('./admin/AgentsPage'), 'AgentsPage');
const GovernancePage = page(() => import('./admin/AgentPanels'), 'GovernancePage');
const BusinessUnitsPage = page(() => import('./admin/SetupPages'), 'BusinessUnitsPage');
const AuditPage = page(() => import('./admin/AuditPage'), 'AuditPage');
const AiPage = page(() => import('./admin/AiPage'), 'AiPage');
const AvatarsPage = page(() => import('./admin/AvatarsPage'), 'AvatarsPage');
const ContentPage = page(() => import('./admin/ContentPage'), 'ContentPage');
const DashboardPage = page(() => import('./admin/DashboardPage'), 'DashboardPage');
const EmployeesPage = page(() => import('./admin/EmployeesPage'), 'EmployeesPage');
const FeedbackPage = page(() => import('./admin/InsightsPages'), 'FeedbackPage');
const ReviewPage = page(() => import('./admin/SetupPages'), 'ReviewPage');
const UsersPage = page(() => import('./admin/SetupPages'), 'UsersPage');
const CandidatesPage = page(() => import('./hr/CandidatesPage'), 'CandidatesPage');
const CompletePage = page(() => import('./pages/CompletePage'), 'CompletePage');
const PlayerPage = page(() => import('./pages/PlayerPage'), 'PlayerPage');
const PolicyChatPage = page(() => import('./pages/PolicyChatPage'), 'PolicyChatPage');
const WelcomePage = page(() => import('./pages/WelcomePage'), 'WelcomePage');
/** Dev-only test bench for the realistic 3D avatar; not part of production builds. */
const AvatarLabPage = import.meta.env.DEV
  ? page(() => import('./pages/AvatarLabPage'), 'AvatarLabPage')
  : null;
/** Dev-only test bench for the 3D cartoon presenter; not part of production builds. */
const ToonLabPage = import.meta.env.DEV
  ? page(() => import('./pages/ToonLabPage'), 'ToonLabPage')
  : null;

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});
const root = document.getElementById('root');
if (!root) throw new Error('Root element not found');

const admin = (page: React.ReactElement) => <RequireRole roles={['ADMIN']}>{page}</RequireRole>;
const learner = (page: React.ReactElement) => <RequireRole roles={['LEARNER']}>{page}</RequireRole>;
/** Staff taking the induction or using the policy chatbot for themselves (from their panel). */
const staffSelf = (page: React.ReactElement) => (
  <RequireRole roles={['ADMIN', 'HR_ADMIN', 'LEGAL_REVIEWER']}>{page}</RequireRole>
);

/** The reporting screens, shared by the admin panel and the HR panel. */
const reportRoutes = (
  <>
    <Route index element={<DashboardPage />} />
    <Route path="candidates" element={<CandidatesPage />} />
    <Route path="employees" element={<EmployeesPage />} />
    <Route path="feedback" element={<FeedbackPage />} />
    <Route path="audit" element={<AuditPage />} />
  </>
);

/** Candidate app (its own port): sign-in, invitation links and the induction itself. */
const candidateRoutes = (
  <Routes>
    <Route path="/" element={<HomeRedirect />} />
    <Route path="/candidate" element={<CandidateLoginPage />} />
    <Route path="/invite/:token" element={<InvitePage />} />
    <Route path="/change-password" element={<ChangePasswordPage />} />
    <Route path="/welcome" element={learner(<WelcomePage />)} />
    <Route path="/induction" element={learner(<PlayerPage />)} />
    <Route path="/complete" element={learner(<CompletePage />)} />
    <Route path="/policy-chat" element={learner(<PolicyChatPage />)} />
    {/* Staff pages live in the staff app. */}
    <Route path="/login" element={<GoToApp app="staff" />} />
    <Route path="/admin/*" element={<GoToApp app="staff" />} />
    <Route path="/hr/*" element={<GoToApp app="staff" />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);

/** Staff app: Admin, HR and Legal. */
const staffRoutes = (
  <Routes>
    <Route path="/" element={<HomeRedirect />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/change-password" element={<ChangePasswordPage />} />
    {AvatarLabPage ? <Route path="/dev/avatar3d" element={<AvatarLabPage />} /> : null}
    {ToonLabPage ? <Route path="/dev/toon3d" element={<ToonLabPage />} /> : null}

    {/* HR panel */}
    <Route
      path="/hr"
      element={
        <RequireRole roles={['HR_ADMIN']}>
          <AdminLayout />
        </RequireRole>
      }
    >
      {reportRoutes}
    </Route>

    {/* Admin panel (Legal reviewers see only the review screens) */}
    <Route
      path="/admin"
      element={
        <RequireRole roles={['ADMIN', 'LEGAL_REVIEWER']}>
          <AdminLayout />
        </RequireRole>
      }
    >
      <Route element={<RequireRole roles={['ADMIN']} outlet />}>{reportRoutes}</Route>
      <Route path="content" element={<ContentPage />} />
      <Route path="review" element={<ReviewPage />} />
      <Route path="governance" element={<GovernancePage />} />
      <Route path="avatars" element={admin(<AvatarsPage />)} />
      <Route path="ai" element={admin(<AiPage />)} />
      <Route path="users" element={admin(<UsersPage />)} />
      <Route path="business-units" element={admin(<BusinessUnitsPage />)} />
      <Route path="agents" element={admin(<AgentsPage />)} />
    </Route>

    {/* Staff's own induction session and policy chatbot, opened from the panel's sidebar. */}
    {/* Staff have no welcome page: "home" from the player and the chatbot is their panel. */}
    <Route path="/welcome" element={staffSelf(<PanelHome />)} />
    <Route path="/induction" element={staffSelf(<PlayerPage />)} />
    <Route path="/complete" element={staffSelf(<CompletePage />)} />
    <Route path="/policy-chat" element={staffSelf(<PolicyChatPage />)} />

    {/* Candidate sign-in and invitation links open in the candidate app. */}
    <Route path="/candidate" element={<GoToApp app="candidate" />} />
    <Route path="/invite/:token" element={<GoToApp app="candidate" />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<Loading />}>
          {IS_CANDIDATE_APP ? candidateRoutes : staffRoutes}
        </Suspense>
        <DialogHost />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
