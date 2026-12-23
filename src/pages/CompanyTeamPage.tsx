import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/app/providers/useAuth";
import { apiClient } from "@/lib/api/apiClient";
import { isApiClientError } from "@/lib/api/apiErrors";

type Member = { id: string; email: string; fullName: string; role: string; isActive: boolean };
type Invitation = { id: string; email: string; role: string; expiresAtUtc: string };
type Directory = { members: Member[]; invitations: Invitation[] };
const endpoint = "/api/company/team";

export function CompanyTeamPage() {
  const { user } = useAuth();
  if (user?.role !== "Owner" && user?.role !== "Admin") return <Navigate to="/app/settings" replace />;
  return <Team key={user.companyId + user.userId + user.role} actor={user.userId} owner={user.role === "Owner"} />;
}

function Team({ actor, owner }: { actor: string; owner: boolean }) {
  const { t, i18n } = useTranslation("translation", { keyPrefix: "pages.team" });
  const { companySettings } = useAuth();
  const [directory, setDirectory] = useState<Directory>();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Employee");
  const [busy, setBusy] = useState(true);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const roles = ["Employee", "Admin"];
  const roleOptions = roles.map(value => <option key={value} value={value}>{t(value)}</option>);

  useEffect(() => {
    const controller = new AbortController();
    apiClient.get<Directory>(endpoint, { signal: controller.signal })
      .then(({ data }) => setDirectory(data))
      .catch(() => { if (!controller.signal.aborted) setFeedback({ error: true, text: "failed" }); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, []);

  async function run(action?: () => Promise<unknown>, success = "loaded") {
    if (busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      await action?.();
      if (success === "sent") {
        setEmail("");
        setRole("Employee");
      }
      setFeedback({ error: false, text: success });
    } catch (error) {
      const code = isApiClientError(error) ? error.statusCode : null;
      const text = code === 409 ? "duplicate" : code === 502 ? "delivery" : code === 429 ? "limit"
        : code === 400 ? "invalid" : code === 403 ? "denied" : "failed";
      setFeedback({ error: true, text });
    }
    try {
      const response = await apiClient.get<Directory>(endpoint);
      setDirectory(response.data);
    } catch {
      setFeedback({ error: true, text: "failed" });
      setDirectory(undefined);
    } finally {
      setBusy(false);
    }
  }

  function invite(event: FormEvent) {
    event.preventDefault();
    void run(() => apiClient.post(endpoint + "/invitations", { email: email.trim(), role }), "sent");
  }

  function changeRole(person: Member, next: string) {
    if (next === person.role || !window.confirm(t("confirmRole", { name: person.fullName, role: t(next) }))) return;
    void run(() => apiClient.patch(endpoint + "/members/" + person.id, { role: next }), "changed");
  }

  function toggle(person: Member) {
    if (person.isActive && !window.confirm(t("confirmDisable", { name: person.fullName }))) return;
    void run(() => apiClient.patch(endpoint + "/members/" + person.id, { isActive: !person.isActive }),
      person.isActive ? "disabled" : "enabled");
  }

  return <div className="mx-auto grid max-w-5xl min-w-0 gap-5">
    <header>
      <Link className="app-section-copy underline" to="/app/settings">← {t("settings")}</Link>
      <h1 className="app-page-title">{t("title")}</h1>
      <p className="app-page-copy">{t("intro")}</p>
    </header>
    <form onSubmit={invite} className="app-card grid min-w-0 gap-4 p-5 sm:p-6">
      <h2 className="app-section-heading">{t("invite")}</h2>
      {!companySettings.isResendEmailDeliveryConfigured &&
        <p className="app-feedback-warning">{owner ? <>{t("mailHint")} <Link to="/app/settings#email-delivery" className="underline">{t("configure")}</Link></> : t("askOwner")}</p>}
      <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_12rem_auto]">
        <div>
          <label className="app-label" htmlFor="invite-email">{t("email")}</label>
          <input className="app-input" type="email" id="invite-email" maxLength={200} required disabled={busy}
            autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="app-label" htmlFor="invite-role">{t("role")}</label>
          <select className="app-select" id="invite-role" disabled={busy} value={role} onChange={e => setRole(e.target.value)}>
            {roleOptions}
          </select>
        </div>
        <button className="app-button-primary" disabled={busy || !directory || !companySettings.isResendEmailDeliveryConfigured}>
          {t("send")}
        </button>
      </div>
      <p className="app-section-copy">{t(role === "Admin" ? "adminHelp" : "employeeHelp")} {t("expires")}</p>
    </form>
    {feedback && <div role={feedback.error ? "alert" : "status"}
      className={feedback.error ? "app-feedback-error" : "app-feedback-success"}>
      {t(feedback.text)}
      {feedback.error && <button className="ml-2 underline" disabled={busy} onClick={() => void run()}>{t("reload")}</button>}
    </div>}
    {busy && <p role="status" className="app-section-copy">{t("loading")}</p>}
    {directory && <>
      <section className="app-card min-w-0 p-5 sm:p-6">
        <h2 className="app-section-heading">{t("members")} · {directory.members.length}</h2>
        <div className="mt-3 divide-y divide-[var(--ip-border)]">
          {directory.members.map(person => <article key={person.id}
            className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <strong>{person.fullName}</strong>
              <span className={"ml-2 inline-block rounded-full px-2 py-1 text-xs font-medium " +
                (person.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700")}>
                {t(person.isActive ? "active" : "inactive")}
              </span>
              <p className="app-section-copy">{person.email}</p>
            </div>
            {person.role === "Owner" || person.id === actor ? <span className="app-page-badge">{t(person.role)}</span> :
              <div className="flex flex-wrap items-center gap-2">
                <select className="app-select max-w-44" aria-label={t("memberRole", { name: person.fullName })}
                  value={person.role} disabled={busy} onChange={e => changeRole(person, e.target.value)}>
                  {roleOptions}
                </select>
                <button className="app-button-secondary" disabled={busy} onClick={() => toggle(person)}>
                  {t(person.isActive ? "disable" : "enable")}
                </button>
              </div>}
          </article>)}
        </div>
      </section>
      <section className="app-card min-w-0 p-5 sm:p-6">
        <h2 className="app-section-heading">{t("pending")} · {directory.invitations.length}</h2>
        {!directory.invitations.length && <p className="app-section-copy mt-3">{t("empty")}</p>}
        {directory.invitations.map(item => {
          const url = endpoint + "/invitations/" + item.id;
          const expiry = new Date(item.expiresAtUtc);
          return <article key={item.id} className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <strong>{item.email}</strong>
              <p className="app-section-copy">{t(item.role)} · {t(expiry < new Date() ? "expired" : "until",
                { date: expiry.toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" }) })}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="app-button-secondary" disabled={busy || !companySettings.isResendEmailDeliveryConfigured}
                onClick={() => void run(() => apiClient.post(url + "/resend"), "resent")}>{t("resend")}</button>
              <button className="app-button-secondary" disabled={busy} onClick={() => {
                if (window.confirm(t("confirmCancel", { email: item.email }))) void run(() => apiClient.delete(url), "canceled");
              }}>{t("cancel")}</button>
            </div>
          </article>;
        })}
      </section>
    </>}
  </div>;
}
