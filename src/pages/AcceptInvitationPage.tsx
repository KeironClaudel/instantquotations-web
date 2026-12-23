import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PasswordPageLayout } from "@/components/layout/PasswordPageLayout";
import { apiClient } from "@/lib/api/apiClient";
import { isApiClientError } from "@/lib/api/apiErrors";

export function AcceptInvitationPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const [token] = useState(() => location.hash.slice(1));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const valid = /^[a-zA-Z0-9_-]{32,256}$/.test(token);
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, "", location.pathname);
  }, [location.pathname]);

  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !valid) return;
    const form = new FormData(event.currentTarget);
    const fullName = String(form.get("name")).trim();
    const password = String(form.get("password"));
    if (!fullName || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)
      || password.length < 8 || new TextEncoder().encode(password).length > 72) return setError("requirements");
    if (password !== form.get("confirm")) return setError("mismatch");
    setBusy(true);
    setError("");
    try {
      await apiClient.post("/api/public/team/accept", { fullName, password, token }, { skipAuthRefresh: true });
      setDone(true);
    } catch (err) {
      const code = isApiClientError(err) ? err.statusCode : null;
      setError(code === 400 ? "expiredLink" : code === 429 ? "limit" : "retry");
    } finally {
      setBusy(false);
    }
  }

  return <PasswordPageLayout title={t("pages.team.join")} description={t("pages.team.joinHelp")}>
    {done ? <p role="status" className="app-feedback-success">{t("pages.team.created")}</p> :
      !valid ? <p role="alert" className="app-feedback-error">{t("pages.team.expiredLink")}</p> :
        <form className="app-auth-form" onSubmit={accept}>
          <div>
            <label className="app-label" htmlFor="invite-name">{t("pages.team.name")}</label>
            <input className="app-input" id="invite-name" name="name" autoComplete="name" maxLength={150} required />
          </div>
          <div>
            <label className="app-label" htmlFor="invite-password">{t("pages.resetPassword.newPassword")}</label>
            <input className="app-input" id="invite-password" type="password" name="password" autoComplete="new-password"
              required minLength={8} aria-describedby="password-requirements" />
            <p id="password-requirements" className="app-helper">{t("pages.team.requirements")}</p>
          </div>
          <div>
            <label className="app-label" htmlFor="invite-confirm">{t("pages.resetPassword.confirmNewPassword")}</label>
            <input className="app-input" id="invite-confirm" type="password" name="confirm" autoComplete="new-password" required />
          </div>
          {error && <p role="alert" className="app-feedback-error">{t("pages.team." + error)}</p>}
          <button className="app-button-primary w-full" disabled={busy}>{t(busy ? "pages.team.loading" : "pages.team.create")}</button>
        </form>}
    <Link className="mt-4 block text-center underline" to="/login">{t("pages.resetPassword.backToSignIn")}</Link>
  </PasswordPageLayout>;
}
