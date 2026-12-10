import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useResetPasswordPage } from "@/hooks/pages/auth/useResetPasswordPage";
import { PasswordPageLayout } from "@/components/layout/PasswordPageLayout";

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const {
    confirmPassword,
    feedback,
    handleSubmit,
    isSubmitting,
    newPassword,
    setConfirmPassword,
    setNewPassword,
    token,
  } = useResetPasswordPage();

  return (
    <PasswordPageLayout title={t("pages.resetPassword.title")} description={t("pages.resetPassword.description")}>
      <form className="app-auth-form" onSubmit={handleSubmit}>
          <div>
            <label
              className="app-label"
              htmlFor="new-password"
            >
              {t("pages.resetPassword.newPassword")}
            </label>
            <input
              id="new-password"
              aria-describedby="password-requirements"
              type="password"
              className="app-input"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
            <p id="password-requirements" className="app-helper">
              {t("pages.resetPassword.passwordHint")}
            </p>
          </div>

          <div>
            <label
              className="app-label"
              htmlFor="confirm-password"
            >
              {t("pages.resetPassword.confirmNewPassword")}
            </label>
            <input
              id="confirm-password"
              type="password"
              className="app-input"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              required
            />
          </div>

          {!token ? (
            <div className="app-feedback-warning" role="status">
              {t("pages.resetPassword.invalidTokenBanner")}
            </div>
          ) : null}

          {feedback ? (
            <div
              role={feedback.type === "success" ? "status" : "alert"}
              className={`${
                feedback.type === "success"
                  ? "app-feedback-success"
                  : "app-feedback-error"
              }`}
            >
              {feedback.message}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={isSubmitting || !token}
            className="app-button-primary w-full"
          >
            {isSubmitting ? t("pages.resetPassword.updating") : t("pages.resetPassword.updatePassword")}
          </button>

          <div className="text-center text-sm text-[var(--ip-text-soft)]">
            <Link to="/login" className="font-semibold text-[var(--ip-primary)] underline">
              {t("pages.resetPassword.backToSignIn")}
            </Link>
          </div>
        </form>
    </PasswordPageLayout>
  );
}
