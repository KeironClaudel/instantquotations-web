import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/app/providers/useAuth";
import { DraftConflict, draftId, listDrafts } from "@/lib/offline/quotationDrafts";
import type { AuthUser } from "@/types/auth";

export function LocalDrafts() {
  const { user } = useAuth();
  return user ? <DraftLinks key={draftId(user)} user={user} /> : null;
}

function DraftLinks({ user }: { user: AuthUser }) {
  const { t, i18n } = useTranslation();
  const [entries, setEntries] = useState<Awaited<ReturnType<typeof listDrafts>>>([]);
  const [discarding, setDiscarding] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void listDrafts(user).then((data) => { if (active) setEntries(data); }).catch(() => {
        // IndexedDB may be unavailable. The editor displays a storage warning.
      });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, [user, reload]);

  async function discard(entry: (typeof entries)[number]) {
    if (discarding || !window.confirm(t("pages.drafts.confirmDiscard"))) return;
    setError("");
    setDiscarding(true);
    try {
      await entry.discard();
      setEntries(current => current.filter(item => item.id !== entry.id));
    } catch (err) {
      setError(err instanceof DraftConflict ? "discardConflict" : "discardFailed");
    } finally {
      setDiscarding(false);
      setReload(value => value + 1);
    }
  }

  if (!entries.length) return null;
  return (
    <section className="app-card mb-4 p-4">
      <h2 className="app-section-heading">{t("pages.drafts.heading")}</h2>
      {error && <p role="alert" className="app-feedback-warning mt-2">{t("pages.drafts." + error)}</p>}
      <ul className="mt-3 grid gap-3">
        {entries.map(entry => (
          <li key={entry.id ?? "new"} className="flex flex-wrap items-stretch gap-2">
            <Link className="app-button-secondary min-w-0 flex-1 flex-wrap sm:flex-none"
              to={entry.id ? "/app/proforms/" + entry.id + "/edit" : "/app/proforms/new"}>
              <span className="[overflow-wrap:anywhere]">{entry.number
                ? t("pages.drafts.resume", { number: entry.number }) : t("pages.drafts.resumeNew")}</span>
              <time className="text-xs font-normal" dateTime={new Date(entry.savedAt).toISOString()}>
                {new Date(entry.savedAt).toLocaleString(i18n.resolvedLanguage, { dateStyle: "short", timeStyle: "short" })}
              </time>
            </Link>
            <button type="button" className="app-button-danger dark:text-rose-200" disabled={discarding}
              aria-label={entry.number ? t("pages.drafts.discardNamed", { number: entry.number }) : t("pages.drafts.discardNew")}
              onClick={() => void discard(entry)}>
              {t("pages.drafts.discardShort")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
