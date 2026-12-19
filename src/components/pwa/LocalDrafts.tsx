import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/app/providers/useAuth";
import { draftId, listDrafts } from "@/lib/offline/quotationDrafts";
import type { AuthUser } from "@/types/auth";

export function LocalDrafts() {
  const { user } = useAuth();
  return user ? <DraftLinks key={draftId(user)} user={user} /> : null;
}

function DraftLinks({ user }: { user: AuthUser }) {
  const { t, i18n } = useTranslation();
  const [entries, setEntries] = useState<Awaited<ReturnType<typeof listDrafts>>>([]);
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
  }, [user]);

  if (!entries.length) return null;
  return (
    <section className="app-card mb-4 p-4">
      <h2 className="app-section-heading">{t("pages.drafts.heading")}</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {entries.map(({ id, number, savedAt }) => (
          <Link key={id ?? "new"} className="app-button-secondary" to={id ? "/app/proforms/" + id + "/edit" : "/app/proforms/new"}>
            {number ? t("pages.drafts.resume", { number }) : t("pages.drafts.resumeNew")}
            <span className="text-xs font-normal">
              {new Date(savedAt).toLocaleString(i18n.resolvedLanguage, { dateStyle: "short", timeStyle: "short" })}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
