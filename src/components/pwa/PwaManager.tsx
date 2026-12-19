import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRegisterSW } from "virtual:pwa-register/react";
import { prepareDraftForReload } from "@/hooks/pages/proforms/useDraftAutosave";
import { useAuth } from "@/app/providers/useAuth";
import {
  getQueuedRequestCount,
  processQueue,
  REQUEST_QUEUE_UPDATED_EVENT,
  syncQueueSessionContext,
} from "@/lib/offline/requestQueue";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
};

export function PwaManager() {
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [isUpdatingApp, setIsUpdatingApp] = useState(false);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) {
        return;
      }

      window.setInterval(() => {
        void registration.update();
      }, 60 * 60_000);
    },
  });

  const refreshQueuedCount = useCallback(async () => {
    if (!user) {
      setQueuedCount(0);
      return;
    }

    const count = await getQueuedRequestCount({
      companyId: user.companyId,
      kind: "create-proform",
    });

    setQueuedCount(count);
  }, [user]);

  const handleQueueProcessing = useCallback(async () => {
    if (!user || isLoading) {
      return;
    }

    try {
      setIsProcessingQueue(true);
      await processQueue({ force: true });
      await refreshQueuedCount();
    } finally {
      setIsProcessingQueue(false);
    }
  }, [isLoading, refreshQueuedCount, user]);

  async function handleInstall() {
    if (!deferredInstallPrompt) {
      return;
    }

    try {
      setIsInstalling(true);
      await deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
    } finally {
      setDeferredInstallPrompt(null);
      setIsInstalling(false);
    }
  }

  async function handleAppUpdate() {
    try {
      setIsUpdatingApp(true);
      if (!await prepareDraftForReload() && !window.confirm(t("pages.drafts.reloadWarning"))) {
        setIsUpdatingApp(false);
        return;
      }
      await updateServiceWorker(true);
      setNeedRefresh(false);

      window.setTimeout(() => {
        window.location.reload();
      }, 250);
    } catch {
      setIsUpdatingApp(false);
    }
  }

  useEffect(() => {
    // Until hydration finishes, a missing user is still an unknown session.
    if (isLoading) return;

    async function syncSessionContext() {
      if (!user) {
        await syncQueueSessionContext(null);
        setQueuedCount(0);
        return;
      }

      await syncQueueSessionContext({
        companyId: user.companyId,
        userId: user.userId,
        syncedAt: Date.now(),
      });

      await refreshQueuedCount();

      if (navigator.onLine) {
        await processQueue();
        await refreshQueuedCount();
      }
    }

    void syncSessionContext();
  }, [isLoading, refreshQueuedCount, user]);

  useEffect(() => {
    function handleBeforeInstallPrompt(event: Event) {
      event.preventDefault();
      setDeferredInstallPrompt(event as BeforeInstallPromptEvent);
    }

    function handleAppInstalled() {
      setDeferredInstallPrompt(null);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    function handleOnline() {
      void handleQueueProcessing();
    }

    function handleQueueUpdated() {
      void refreshQueuedCount();
    }

    function handleServiceWorkerMessage(event: MessageEvent<{ type?: string }>) {
      if (event.data?.type !== "REQUEST_QUEUE_UPDATED") {
        return;
      }

      void refreshQueuedCount();
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener(REQUEST_QUEUE_UPDATED_EVENT, handleQueueUpdated);
    navigator.serviceWorker?.addEventListener("message", handleServiceWorkerMessage);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener(REQUEST_QUEUE_UPDATED_EVENT, handleQueueUpdated);
      navigator.serviceWorker?.removeEventListener("message", handleServiceWorkerMessage);
    };
  }, [handleQueueProcessing, refreshQueuedCount]);

  const hasVisibleState = useMemo(
    () => needRefresh || offlineReady || deferredInstallPrompt !== null || queuedCount > 0,
    [deferredInstallPrompt, needRefresh, offlineReady, queuedCount],
  );

  if (!hasVisibleState) {
    return null;
  }

  return (
    <div className="pwa-notices pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-end">
      <div className="app-card pointer-events-auto w-full max-w-sm p-4 shadow-xl">
        <div className="flex flex-col gap-3 text-sm text-[var(--ip-text)]">
          {needRefresh ? (
            <div className="app-card-inset px-4 py-3">
              <div className="font-semibold">
                {t("components.pwaManager.update.title")}
              </div>
              <p className="mt-1 text-[var(--ip-text-soft)]">
                {t("components.pwaManager.update.body")}
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleAppUpdate()}
                  disabled={isUpdatingApp}
                  className="app-button-primary"
                >
                  {isUpdatingApp
                    ? t("components.pwaManager.update.updating")
                    : t("components.pwaManager.update.button")}
                </button>
                <button
                  type="button"
                  onClick={() => setNeedRefresh(false)}
                  disabled={isUpdatingApp}
                  className="app-button-secondary"
                >
                  {t("common.actions.later")}
                </button>
              </div>
            </div>
          ) : null}

          {offlineReady ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <div className="font-semibold text-emerald-900">
                {t("components.pwaManager.offline.title")}
              </div>
              <p className="mt-1 text-emerald-800">
                {t("components.pwaManager.offline.body")}
              </p>
              <button
                type="button"
                onClick={() => setOfflineReady(false)}
                className="mt-3 rounded-2xl border border-emerald-200 bg-white px-3 py-2 font-medium text-emerald-800 transition hover:bg-emerald-100"
              >
                {t("common.actions.dismiss")}
              </button>
            </div>
          ) : null}

          {deferredInstallPrompt ? (
            <div className="app-card-inset px-4 py-3">
              <div className="font-semibold">
                {t("components.pwaManager.install.title")}
              </div>
              <p className="mt-1 text-[var(--ip-text-soft)]">
                {t("components.pwaManager.install.body")}
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleInstall()}
                  disabled={isInstalling}
                  className="app-button-primary"
                >
                  {isInstalling
                    ? t("components.pwaManager.install.preparing")
                    : t("components.pwaManager.install.button")}
                </button>
                <button
                  type="button"
                  onClick={() => setDeferredInstallPrompt(null)}
                  className="app-button-secondary"
                >
                  {t("common.actions.notNow")}
                </button>
              </div>
            </div>
          ) : null}

          {queuedCount > 0 ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
              <div className="font-semibold text-amber-900">
                {queuedCount === 1
                  ? t("components.pwaManager.queue.one", { count: queuedCount })
                  : t("components.pwaManager.queue.other", { count: queuedCount })}
              </div>
              <p className="mt-1 text-amber-800">
                {t("components.pwaManager.queue.body")}
              </p>
              <button
                type="button"
                onClick={() => void handleQueueProcessing()}
                disabled={isProcessingQueue}
                className="mt-3 rounded-2xl border border-amber-200 bg-white px-3 py-2 font-medium text-amber-900 transition hover:bg-amber-100 disabled:opacity-60"
              >
                {isProcessingQueue
                  ? t("components.pwaManager.queue.retrying")
                  : t("common.actions.retryNow")}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
