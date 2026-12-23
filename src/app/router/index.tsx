import { createBrowserRouter, Navigate } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { ProtectedRoute } from "@/app/router/ProtectedRoute";
import { PlatformAdminRoute } from "@/app/router/PlatformAdminRoute";
import { AttachmentReviewPage } from "@/pages/AttachmentReviewPage";
import { LoginPage } from "@/pages/LoginPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { ForgotPasswordPage } from "@/pages/ForgotPasswordPage";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { CompanyTeamPage } from "@/pages/CompanyTeamPage";
import { AcceptInvitationPage } from "@/pages/AcceptInvitationPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { QuotationEditorPage } from "@/pages/EditProformPage";
import { OnboardingCompanyPage } from "@/pages/OnboardingCompanyPage";
import { ProformsListPage } from "@/pages/ProformsListPage";
import { ProformDetailsPage } from "@/pages/ProformDetailsPage";
import { NewClientPage } from "@/pages/NewClientPage";
import { ClientsPage } from "@/pages/ClientsPage";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <Navigate to="/login" replace />,
  },
  {
    path: "/login",
    element: <LoginPage />,
  },
  {
    path: "/register",
    element: <Navigate to="/login" replace />,
  },
  {
    path: "/forgot-password",
    element: <ForgotPasswordPage />,
  },
  {
    path: "/accept-invitation",
    element: <AcceptInvitationPage />,
  },
  {
    path: "/reset-password",
    element: <ResetPasswordPage />,
  },
  {
    path: "/app",
    element: (
      <ProtectedRoute>
        <AppShell />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: <DashboardPage />,
      },
      {
        path: "onboarding/company",
        element: <OnboardingCompanyPage />,
      },
      {
        path: "proforms/new",
        element: <QuotationEditorPage />,
      },
      {
        path: "proforms",
        element: <ProformsListPage />,
      },
      {
        path: "proforms/:id/edit",
        element: <QuotationEditorPage />,
      },
      {
        path: "proforms/:id",
        element: <ProformDetailsPage />,
      },
      {
        path: "clients/new",
        element: <NewClientPage />,
      },
      {
        path: "clients",
        element: <ClientsPage />,
      },
      {
        path: "settings/team",
        element: <CompanyTeamPage />,
      },
      {
        path: "settings",
        element: <SettingsPage />,
      },
      {
        path: "attachments",
        element: <AttachmentReviewPage />,
      },
      {
        path: "admin/attachments",
        element: (
          <PlatformAdminRoute>
            <AttachmentReviewPage admin />
          </PlatformAdminRoute>
        ),
      },
      {
        path: "admin/companies/new",
        element: (
          <PlatformAdminRoute>
            <RegisterPage mode="admin" />
          </PlatformAdminRoute>
        ),
      },
    ],
  },
]);
