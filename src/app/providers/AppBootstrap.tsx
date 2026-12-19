import { useEffect, useState, type PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAuth } from "@/app/providers/useAuth";
import { PwaManager } from "@/components/pwa/PwaManager";

export function AppBootstrap({ children }: PropsWithChildren) {
  const { hydrateSession } = useAuth();
  const { t } = useTranslation();
  const [offlineStartup, setOfflineStartup] = useState(() => !navigator.onLine);

  useEffect(() => {
    // A cold start without a network is not a logout. Wait to verify the account
    // before mounting the queue manager or showing any local customer data.
    if (offlineStartup) {
      const reconnect = () => setOfflineStartup(false);
      window.addEventListener("online", reconnect);
      return () => window.removeEventListener("online", reconnect);
    }
    void hydrateSession();
  }, [hydrateSession, offlineStartup]);

  if (offlineStartup) {
    return (
      <main className="mx-auto max-w-2xl p-6" role="status">
        <EmptyState
          title={t("components.pwaManager.waiting")}
          description={t("components.pwaManager.reconnect")}
          action={<button className="app-button-secondary" onClick={() => window.location.reload()}>
            {t("common.actions.retryNow")}
          </button>}
        />
      </main>
    );
  }

  return (
    <>
      {children}
      <PwaManager />
    </>
  );
}
