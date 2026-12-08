import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { FirebaseConfigError } from './components/common/FirebaseConfigError';
import { LoadingSpinner } from './components/common/LoadingSpinner';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { ToastContainer } from './components/common/ToastContainer';
import { AppShell } from './components/layout/AppShell';
import { isFirebaseConfigured } from './config/firebase';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { UnsavedChangesProvider } from './contexts/UnsavedChangesContext';

// Lazy-loaded route modules
const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const ForgotPasswordPage = lazy(() =>
  import('./pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const OwnerSetupPage = lazy(() =>
  import('./pages/auth/OwnerSetupPage').then((m) => ({ default: m.OwnerSetupPage }))
);
const UnauthorizedPage = lazy(() =>
  import('./pages/auth/UnauthorizedPage').then((m) => ({ default: m.UnauthorizedPage }))
);

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const VehiclesPage = lazy(() => import('./pages/VehiclesPage').then((m) => ({ default: m.VehiclesPage })));
const VehicleDetailsPage = lazy(() =>
  import('./pages/VehicleDetailsPage').then((m) => ({ default: m.VehicleDetailsPage }))
);
const InspectionsPage = lazy(() => import('./pages/InspectionsPage').then((m) => ({ default: m.InspectionsPage })));
const InspectionWorkspacePage = lazy(() =>
  import('./pages/InspectionWorkspacePage').then((m) => ({ default: m.InspectionWorkspacePage }))
);
const InspectionHistoryPage = lazy(() =>
  import('./pages/InspectionHistoryPage').then((m) => ({ default: m.InspectionHistoryPage }))
);
const DefectsPage = lazy(() => import('./pages/DefectsPage').then((m) => ({ default: m.DefectsPage })));
const MaintenancePage = lazy(() => import('./pages/MaintenancePage').then((m) => ({ default: m.MaintenancePage })));
const CustomersPage = lazy(() => import('./pages/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const CustomerDetailsPage = lazy(() =>
  import('./pages/CustomerDetailsPage').then((m) => ({ default: m.CustomerDetailsPage }))
);
const EmployeesPage = lazy(() => import('./pages/EmployeesPage').then((m) => ({ default: m.EmployeesPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const BookAppointmentPage = lazy(() =>
  import('./pages/public/BookAppointmentPage').then((m) => ({ default: m.BookAppointmentPage }))
);
const AppointmentsPage = lazy(() =>
  import('./pages/AppointmentsPage').then((m) => ({ default: m.AppointmentsPage }))
);
const BookingSettingsPage = lazy(() =>
  import('./pages/BookingSettingsPage').then((m) => ({ default: m.BookingSettingsPage }))
);

export const App: React.FC = () => {
  if (!isFirebaseConfigured) {
    return (
      <ThemeProvider>
        <FirebaseConfigError />
      </ThemeProvider>
    );
  }

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <UnsavedChangesProvider>
            <AuthProvider>
              <BrowserRouter>
                <Suspense fallback={<LoadingSpinner label="Loading module..." fullPage />}>
                  <Routes>
                    {/* Public Customer Booking Portal */}
                    <Route path="/book-appointment" element={<BookAppointmentPage />} />

                    {/* Public Auth Routes */}
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/setup-owner" element={<OwnerSetupPage />} />
                    <Route path="/unauthorized" element={<UnauthorizedPage />} />

                    {/* Authenticated App Shell */}
                    <Route
                      element={
                        <ProtectedRoute>
                          <AppShell />
                        </ProtectedRoute>
                      }
                    >
                      <Route path="/dashboard" element={<DashboardPage />} />
                      <Route path="/vehicles" element={<VehiclesPage />} />
                      <Route path="/vehicles/:vehicleId" element={<VehicleDetailsPage />} />
                      <Route path="/inspections" element={<InspectionsPage />} />
                      <Route path="/inspections/:inspectionId" element={<InspectionWorkspacePage />} />
                      <Route
                        path="/appointments"
                        element={
                          <ProtectedRoute
                            allowedRoles={[
                              'OWNER',
                              'ADMINISTRATOR',
                              'INSPECTION_MANAGER',
                              'INSPECTION_TECHNICIAN',
                            ]}
                          >
                            <AppointmentsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/booking-settings"
                        element={
                          <ProtectedRoute requiredPermission="manageSettings">
                            <BookingSettingsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route path="/inspection-history" element={<InspectionHistoryPage />} />
                      <Route path="/defects" element={<DefectsPage />} />
                      <Route path="/maintenance" element={<MaintenancePage />} />
                      <Route path="/customers" element={<CustomersPage />} />
                      <Route path="/customers/:customerId" element={<CustomerDetailsPage />} />
                      <Route
                        path="/employees"
                        element={
                          <ProtectedRoute allowedRoles={['OWNER', 'ADMINISTRATOR', 'INSPECTION_MANAGER']}>
                            <EmployeesPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/analytics"
                        element={
                          <ProtectedRoute requiredPermission="viewAnalytics">
                            <AnalyticsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route path="/notifications" element={<NotificationsPage />} />
                      <Route
                        path="/settings"
                        element={
                          <ProtectedRoute requiredPermission="manageSettings">
                            <SettingsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route path="/profile" element={<ProfilePage />} />
                    </Route>

                    <Route path="/" element={<Navigate to="/dashboard" replace />} />
                    <Route path="*" element={<Navigate to="/dashboard" replace />} />
                  </Routes>
                </Suspense>
              </BrowserRouter>
              <ToastContainer />
            </AuthProvider>
          </UnsavedChangesProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
};

export default App;

