import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useForgotPasswordPage } from "@/hooks/pages/auth/useForgotPasswordPage";
import { PasswordPageLayout } from "@/components/layout/PasswordPageLayout";

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const { email, feedback, handleSubmit, isSubmitting, setEmail } = useForgotPasswordPage();

  return (
    <PasswordPageLayout title={t("pages.forgotPassword.title")} description={t("pages.forgotPassword.description")}>
      <form className="app-auth-form" onSubmit={handleSubmit}>
          <div>
            <label className="app-label" htmlFor="email">
              {t("common.labels.email")}
            </label>
            <input
              id="email"
              type="email"
              className="app-input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />
          </div>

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
            disabled={isSubmitting}
            className="app-button-primary w-full"
          >
            {isSubmitting ? t("pages.forgotPassword.sending") : t("pages.forgotPassword.sendLink")}
          </button>

          <div className="text-center text-sm text-[var(--ip-text-soft)]">
            {t("pages.forgotPassword.remembered")}{" "}
            <Link to="/login" className="font-semibold text-[var(--ip-primary)] underline">
              {t("pages.forgotPassword.backToSignIn")}
            </Link>
          </div>
        </form>
    </PasswordPageLayout>
  );
}
