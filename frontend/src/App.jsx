import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import Layout from './shared/components/Layout';
import AdminLayout from './shared/components/AdminLayout';
import EventList from './features/events/views/event-list';
import EventDetail from './features/events/views/event-detail';
import RegistrationForm from './features/registration/views/registration-form';
import RegistrationConfirmation from './features/registration/views/registration-confirmation';
import ExceptionRequestForm from './features/exceptions/views/exception-request-form';
import TeamLookup from './features/teams-public/views/team-lookup';
import TeamDeposit from './features/teams-public/views/team-deposit';
import CreditsResend from './features/credits-public/views/credits-resend';
import CreditsConfirm from './features/credits-public/views/credits-confirm';
import OnlineJoin from './features/online-join/views/online-join';
import MyEventRequest from './features/my-event/views/my-event-request';
import MyEventPage from './features/my-event/views/my-event-page';
import PasswordReset from './features/my-event/views/password-reset';
import StationPage from './features/my-event/views/station-page';
import ShareCard from './features/share-card/views/share-card';
import CandidatesSheet from './features/admin/hiring/views/candidates-sheet';
import PitchGuestsView from './features/admin/pitch-guests/views/pitch-guests-view';
import Login from './features/admin/auth/views/login';
import DashboardHome from './features/admin/dashboard/views/dashboard-home';
import EventCrud from './features/admin/event-management/views/event-crud';
import EventTypesManagement from './features/admin/event-types/views/event-types-management';
import RegistrationsViewer from './features/admin/registrations/views/registrations-viewer';
import ExceptionQueue from './features/admin/exception-review/views/exception-queue';
import CheckinView from './features/admin/checkin/views/checkin-view';
import HackathonCheckinView from './features/admin/hackathon-checkin/views/hackathon-checkin-view';
import TeamsManagement from './features/admin/teams/views/teams-management';
import AssessmentResponses from './features/admin/assessments/views/assessment-responses';
import QrActionsManager from './features/admin/qr-actions/views/qr-actions-manager';
import FormSubmissions from './features/admin/qr-actions/views/form-submissions';
import ActionScanner from './features/admin/qr-actions/views/action-scanner';
import AttendeeDirectory from './features/admin/attendees/views/attendee-directory';
import AttendeeProfile from './features/admin/attendees/views/attendee-profile';
import TalentPools from './features/admin/attendees/views/talent-pools';
import CreditsDashboard from './features/admin/credits/views/credits-dashboard';
import EventDayAdmin from './features/admin/event-day/views/event-day-admin';
import UsersManagement from './features/admin/users/views/users-management';
import { useCurrentUser } from './features/admin/auth/use-current-user';
import { roleLabel } from './features/admin/auth/roles';

// The rich text editor is heavy: load the page only when an admin opens it.
const EmailTemplatesView = lazy(() => import('./features/admin/email-templates/views/email-templates-view'));

function NoAccessPage() {
  const { role } = useCurrentUser();
  return <NoAccess role={role} />;
}

function NoAccess({ role }) {
  return (
    <div className="ui-card mx-auto mt-10 max-w-md p-6 text-center sm:p-8">
      <h1 className="text-lg font-bold tracking-tight text-slate-900">You do not have access to this page</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Your account is signed in as <strong>{roleLabel(role)}</strong>. Ask a Super Admin if you need
        access to more of the panel.
      </p>
      <Link to="/admin/login" className="ui-btn-secondary mt-6 no-underline">
        Sign in as someone else
      </Link>
    </div>
  );
}

// Guards an admin route: requires a session, and optionally any of `need`
// permissions. The backend checks the same permissions on every request.
function AuthGate({ children, need }) {
  const { user, role, can, home } = useCurrentUser();
  const location = useLocation();

  if (!user) return <Navigate to="/admin/login" replace />;
  if (need && !can(need)) {
    // Never bounce someone back to the page that just rejected them.
    if (home === location.pathname || home === '/admin/no-access') return <NoAccess role={role} />;
    return <Navigate to={home} replace />;
  }
  return children;
}

function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<EventList />} />
        <Route path="/im-attending" element={<ShareCard />} />
        <Route path="/events/:id" element={<EventDetail />} />
        <Route path="/workshops/:id" element={<EventDetail />} />
        <Route path="/register/:eventId" element={<RegistrationForm />} />
        <Route path="/register/workshop/:workshopId" element={<RegistrationForm />} />
        <Route path="/registration/confirmation" element={<RegistrationConfirmation />} />
        <Route path="/exception-request/:eventId" element={<ExceptionRequestForm />} />
        <Route path="/exception-request/workshop/:workshopId" element={<ExceptionRequestForm />} />
        <Route path="/my-team" element={<TeamLookup />} />
        <Route path="/teams/:teamId/deposit" element={<TeamDeposit />} />
        {/* `resend` is a literal segment; keep it before the :token route. */}
        <Route path="/credits/resend" element={<CreditsResend />} />
        <Route path="/credits/:token" element={<CreditsConfirm />} />
        <Route path="/join/:token" element={<OnlineJoin />} />
        <Route path="/me" element={<MyEventRequest />} />
        <Route path="/me/reset/:token" element={<PasswordReset />} />
        <Route path="/me/:token" element={<MyEventPage />} />
        <Route path="/station/:code" element={<StationPage />} />
      </Route>
      <Route path="/admin/login" element={<Login />} />
      {/* QR Scan and Mobile Check-in were folded into the Action Scanner. */}
      <Route path="/admin/mobile-checkin" element={<Navigate to="/admin/action-scan" replace />} />
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<AuthGate need={['dashboard.view']}><DashboardHome /></AuthGate>} />
        <Route path="events" element={<AuthGate need={['events.manage']}><EventCrud /></AuthGate>} />
        <Route path="workshops" element={<AuthGate need={['events.manage']}><EventCrud /></AuthGate>} />
        <Route path="event-types" element={<AuthGate need={['events.manage']}><EventTypesManagement /></AuthGate>} />
        <Route path="registrations" element={<AuthGate need={['registrations.view']}><RegistrationsViewer /></AuthGate>} />
        <Route path="exceptions" element={<AuthGate need={['registrations.manage']}><ExceptionQueue /></AuthGate>} />
        <Route path="checkin" element={<AuthGate need={['checkin.scan']}><CheckinView /></AuthGate>} />
        <Route path="hackathon-checkin" element={<AuthGate need={['checkin.scan']}><HackathonCheckinView /></AuthGate>} />
        <Route path="hackathon-checkin/:eventId" element={<AuthGate need={['checkin.scan']}><HackathonCheckinView /></AuthGate>} />
        <Route path="teams/:eventId" element={<AuthGate need={['teams.manage']}><TeamsManagement /></AuthGate>} />
        <Route path="assessments/:eventId" element={<AuthGate need={['registrations.view']}><AssessmentResponses /></AuthGate>} />
        <Route path="hiring" element={<AuthGate need={['hiring.view']}><CandidatesSheet /></AuthGate>} />
        <Route path="hiring/:eventId" element={<AuthGate need={['hiring.view']}><CandidatesSheet /></AuthGate>} />
        <Route path="qr-scan" element={<Navigate to="/admin/action-scan" replace />} />
        <Route path="event-day" element={<AuthGate need={['events.manage', 'communications.send']}><EventDayAdmin /></AuthGate>} />
        <Route path="qr-actions" element={<AuthGate need={['qr_actions.manage']}><QrActionsManager /></AuthGate>} />
        <Route path="action-scan" element={<AuthGate need={['checkin.scan']}><ActionScanner /></AuthGate>} />
        <Route path="pitch-guests" element={<AuthGate need={['checkin.scan']}><PitchGuestsView /></AuthGate>} />
        <Route path="submissions" element={<AuthGate need={['qr_actions.manage', 'attendees.view']}><FormSubmissions /></AuthGate>} />
        <Route path="attendees" element={<AuthGate need={['attendees.view']}><AttendeeDirectory /></AuthGate>} />
        <Route path="attendees/:id" element={<AuthGate need={['attendees.view']}><AttendeeProfile /></AuthGate>} />
        <Route path="talent-pools" element={<AuthGate need={['attendees.view']}><TalentPools /></AuthGate>} />
        <Route path="credits" element={<AuthGate need={['checkin.scan', 'credits.manage']}><CreditsDashboard /></AuthGate>} />
        <Route path="email-templates" element={<AuthGate need={['communications.send']}><Suspense fallback={<p className="py-24 text-center text-sm text-slate-500">Loading email templates…</p>}><EmailTemplatesView /></Suspense></AuthGate>} />
        <Route path="no-access" element={<AuthGate><NoAccessPage /></AuthGate>} />
        <Route path="users" element={<AuthGate need={['users.manage']}><UsersManagement /></AuthGate>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
