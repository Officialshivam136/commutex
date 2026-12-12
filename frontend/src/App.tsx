import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AppLayout, RedirectIfSignedIn, RequireUser, SiteLayout } from './components/layouts';
import {
  DeletionPending,
  ForgotPassword,
  Login,
  Register,
  ResetPassword,
  VerifyEmail,
  Waiting,
} from './pages/auth/AuthPages';
import { MySafety, Notifications, Sos } from './pages/app/SafetyPages';
import {
  AdminAuditPage,
  AdminOverviewPage,
  AdminPeoplePage,
  AdminPlacesPage,
  AdminReportsPage,
  AdminShell,
  AdminVehiclesPage,
  PlatformCompaniesPage,
} from './pages/admin/AdminPages';
import { Commute, CommuteEditor } from './pages/app/CommutePages';
import { Account, Dashboard, MyRides, ProfileSetup } from './pages/app/HomePages';
import { FindRides, OfferRide, RideDetail } from './pages/app/RidePages';
import { VehicleForm, Vehicles } from './pages/app/VehiclePages';
import InstallPage from './pages/public/InstallPage';
import Landing from './pages/public/Landing';
import { DeleteAccount, ForCompanies, HowItWorks, NotFound, Privacy, Safety, Terms } from './pages/public/InfoPages';

const titles: [RegExp, string][] = [
  [/^\/$/, 'CommuteX: your daily commute, shared with trusted coworkers'],
  [/^\/how-it-works/, 'How it works'],
  [/^\/install/, 'Install the app'],
  [/^\/safety/, 'Safety'],
  [/^\/for-companies/, 'For companies'],
  [/^\/privacy/, 'Privacy'],
  [/^\/terms/, 'Terms of use'],
  [/^\/delete-account/, 'Delete your account'],
  [/^\/deletion-pending/, 'Account deletion'],
  [/^\/app\/notifications/, 'Notifications'],
  [/^\/app\/sos/, 'Emergency'],
  [/^\/app\/safety/, 'Safety'],
  [/^\/admin/, 'Company admin'],
  [/^\/login/, 'Sign in'],
  [/^\/register/, 'Create your account'],
  [/^\/verify-email/, 'Verify your email'],
  [/^\/(forgot|reset)-password/, 'Reset your password'],
  [/^\/app\/find/, 'Find a ride'],
  [/^\/app\/offer/, 'Offer a ride'],
  [/^\/app\/rides\/.+/, 'Ride'],
  [/^\/app\/rides/, 'My rides'],
  [/^\/app\/vehicles/, 'My vehicles'],
  [/^\/app\/commute/, 'My commute'],
  [/^\/app\/account/, 'Account'],
  [/^\/app\/setup/, 'Set up your profile'],
  [/^\/app/, 'Home'],
];

/** Page titles for the browser tab and screen readers, and scroll to the top on navigation. */
function RouteEffects() {
  const { pathname } = useLocation();
  useEffect(() => {
    const t = titles.find(([re]) => re.test(pathname))?.[1] ?? 'CommuteX';
    document.title = t.startsWith('CommuteX') ? t : `${t} · CommuteX`;
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <RouteEffects />
      <Routes>
        <Route element={<SiteLayout />}>
          <Route index element={<Landing />} />
          <Route path="install" element={<InstallPage />} />
          <Route path="how-it-works" element={<HowItWorks />} />
          <Route path="safety" element={<Safety />} />
          <Route path="for-companies" element={<ForCompanies />} />
          <Route path="privacy" element={<Privacy />} />
          <Route path="terms" element={<Terms />} />
          <Route path="delete-account" element={<DeleteAccount />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route element={<RedirectIfSignedIn />}>
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
        </Route>
        <Route path="verify-email" element={<VerifyEmail />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />
        <Route path="waiting" element={<Waiting />} />
        <Route path="deletion-pending" element={<DeletionPending />} />

        <Route path="app" element={<RequireUser allowIncompleteProfile />}>
          <Route path="setup" element={<ProfileSetup />} />
        </Route>
        <Route path="app" element={<RequireUser />}>
          <Route element={<AppLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="find" element={<FindRides />} />
            <Route path="offer" element={<OfferRide />} />
            <Route path="rides" element={<MyRides />} />
            <Route path="rides/:id" element={<RideDetail />} />
            <Route path="vehicles" element={<Vehicles />} />
            <Route path="vehicles/new" element={<VehicleForm />} />
            <Route path="vehicles/:id/edit" element={<VehicleForm />} />
            <Route path="commute" element={<Commute />} />
            <Route path="commute/:direction" element={<CommuteEditor />} />
            <Route path="account" element={<Account />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="sos" element={<Sos />} />
            <Route path="safety" element={<MySafety />} />
          </Route>
        </Route>
        <Route path="admin" element={<RequireUser />}>
          <Route element={<AppLayout />}>
            <Route element={<AdminShell />}>
              <Route index element={<AdminOverviewPage />} />
              <Route path="people" element={<AdminPeoplePage />} />
              <Route path="vehicles" element={<AdminVehiclesPage />} />
              <Route path="places" element={<AdminPlacesPage />} />
              <Route path="reports" element={<AdminReportsPage />} />
              <Route path="audit" element={<AdminAuditPage />} />
              <Route path="companies" element={<PlatformCompaniesPage />} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </>
  );
}
