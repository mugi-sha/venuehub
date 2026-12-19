import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ScrollToTop from './components/ScrollToTop';
import BackToTop from './components/BackToTop';
import CommandPalette from './components/CommandPalette';
import ProtectedRoute from './components/ProtectedRoute';
import PageLoader from './components/PageLoader';
import NotFound from './components/NotFound';
import Home from './pages/Home';

const Venues = lazy(() => import('./pages/Venues'));
const VenueDetails = lazy(() => import('./pages/VenueDetails'));
const Compare = lazy(() => import('./pages/Compare'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const MyQuotations = lazy(() => import('./pages/MyQuotations'));
const MyBookings = lazy(() => import('./pages/MyBookings'));
const MyWishlist = lazy(() => import('./pages/MyWishlist'));
const Notifications = lazy(() => import('./pages/Notifications'));
const OwnerDashboard = lazy(() => import('./pages/OwnerDashboard'));
const OwnerVenues = lazy(() => import('./pages/OwnerVenues'));
const OwnerVenueManage = lazy(() => import('./pages/OwnerVenueManage'));
const OwnerAvailability = lazy(() => import('./pages/OwnerAvailability'));
const OwnerQuotations = lazy(() => import('./pages/OwnerQuotations'));
const OwnerBookings = lazy(() => import('./pages/OwnerBookings'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const AdminUsers = lazy(() => import('./pages/AdminUsers'));
const AdminVenues = lazy(() => import('./pages/AdminVenues'));
const AdminBookings = lazy(() => import('./pages/AdminBookings'));
const AdminQuotations = lazy(() => import('./pages/AdminQuotations'));
const AdminReviews = lazy(() => import('./pages/AdminReviews'));
const AdminInviteAccept = lazy(() => import('./pages/AdminInviteAccept'));
const AdminOwners = lazy(() => import('./pages/AdminOwners'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const OwnerApply = lazy(() => import('./pages/OwnerApply'));
const OwnerActivation = lazy(() => import('./pages/OwnerActivation'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));

const STANDALONE_AUTH_ROUTES = ['/login', '/forgot-password'];

function AppShell() {
  const location = useLocation();
  const standaloneAuth = STANDALONE_AUTH_ROUTES.includes(location.pathname);

  return (
    <>
      <ScrollToTop />
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      {!standaloneAuth && <Navbar />}
      {!standaloneAuth && <CommandPalette />}
      <main id="main-content" style={{ flex: 1 }}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/venues" element={<Venues />} />
            <Route path="/venues/:venueId" element={<VenueDetails />} />
            <Route path="/compare" element={<Compare />} />
            <Route path="/owner/apply" element={<OwnerApply />} />
            <Route path="/owner/activate" element={<OwnerActivation />} />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute roles={['customer']}>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/quotations"
              element={
                <ProtectedRoute roles={['customer']}>
                  <MyQuotations />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/bookings"
              element={
                <ProtectedRoute roles={['customer']}>
                  <MyBookings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/wishlist"
              element={
                <ProtectedRoute roles={['customer']}>
                  <MyWishlist />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard/notifications"
              element={
                <ProtectedRoute>
                  <Notifications />
                </ProtectedRoute>
              }
            />

            <Route
              path="/owner/dashboard"
              element={
                <ProtectedRoute roles={['venue_owner']}>
                  <OwnerDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/venues"
              element={
                <ProtectedRoute roles={['venue_owner']}>
                  <OwnerVenues />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/venues/:venueId/manage"
              element={
                <ProtectedRoute roles={['venue_owner']}>
                  <OwnerVenueManage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/venues/:venueId/availability"
              element={
                <ProtectedRoute roles={['venue_owner']}>
                  <OwnerAvailability />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/quotations"
              element={
                <ProtectedRoute roles={['venue_owner']}>
                  <OwnerQuotations />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/bookings"
              element={
                <ProtectedRoute roles={['venue_owner']}>
                  <OwnerBookings />
                </ProtectedRoute>
              }
            />

            <Route
              path="/admin/dashboard"
              element={
                <ProtectedRoute roles={['admin']}>
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/users"
              element={
                <ProtectedRoute roles={['admin']}>
                  <AdminUsers />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/owners"
              element={
                <ProtectedRoute roles={['admin']}>
                  <AdminOwners />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/venues"
              element={
                <ProtectedRoute roles={['admin']}>
                  <AdminVenues />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/bookings"
              element={
                <ProtectedRoute roles={['admin']}>
                  <AdminBookings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/quotations"
              element={
                <ProtectedRoute roles={['admin']}>
                  <AdminQuotations />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/reviews"
              element={
                <ProtectedRoute roles={['admin']}>
                  <AdminReviews />
                </ProtectedRoute>
              }
            />

            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/register" element={<Register />} />
            <Route path="/admin/invite" element={<AdminInviteAccept />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      {!standaloneAuth && <BackToTop />}
      {!standaloneAuth && <Footer />}
    </>
  );
}

function App() {
  return (
    <Router>
      <AppShell />
    </Router>
  );
}

export default App;

