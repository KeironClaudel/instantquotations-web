import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/ui/Icon";
import { copyTextToClipboard } from "@/lib/utils/clipboard";
import { formatApiDiagnostics, type ApiClientError } from "@/lib/api/apiErrors";

type StartupErrorScreenProps = {
  error: ApiClientError;
  onRetry: () => Promise<void> | void;
  onContinue?: () => void;
  showDeveloperDiagnostics?: boolean;
};

function getUserFacingSubtitle(error: ApiClientError): string {
  if (
    error.kind === "network" ||
    error.kind === "timeout" ||
    error.kind === "canceled" ||
    error.kind === "invalid-content-type"
  ) {
    return "components.system.connection";
  }

  if (error.statusCode === 401) {
    return "components.system.session";
  }

  if (error.statusCode === 403) {
    return "components.system.permissions";
  }

  if (error.statusCode === 404) {
    return "components.system.notFound";
  }

  if ((error.statusCode !== null && error.statusCode >= 500) || error.kind === "http") {
    return "components.system.server";
  }

  return "components.system.unavailable";
}

export function StartupErrorScreen({
  error,
  onRetry,
  onContinue,
  showDeveloperDiagnostics = false,
}: StartupErrorScreenProps) {
  const { t } = useTranslation();
  const [isRetrying, setIsRetrying] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "success" | "error">("idle");

  const diagnostics = useMemo(() => formatApiDiagnostics(error), [error]);
  const userFacingSubtitle = t(getUserFacingSubtitle(error));

  async function handleRetry() {
    setIsRetrying(true);

    try {
      await onRetry();
    } finally {
      setIsRetrying(false);
    }
  }

  async function handleCopyDiagnostics() {
    try {
      const copied = await copyTextToClipboard(diagnostics);
      setCopyState(copied ? "success" : "error");
    } catch {
      setCopyState("error");
    }
  }

  return (
    <main className="app-system-screen">
      <section className="app-system-card" aria-labelledby="startup-title">
        <span className="app-system-icon"><Icon name="settings" /></span>
        <h1 id="startup-title" className="app-page-title">{t("components.system.startupTitle")}</h1>

        <p className="app-page-copy">{userFacingSubtitle}</p>

        <p className="app-helper mt-4">
          {t("components.system.startupHelp")}
        </p>

        {showDeveloperDiagnostics ? (
          <div className="app-feedback-warning mt-5">
            <strong className="block text-sm font-semibold">{t("components.system.technicalSummary")}</strong>
            <span className="mt-1 block text-sm">{error.message}</span>
          </div>
        ) : null}

        <div className="app-system-actions">
          <button
            type="button"
            onClick={() => void handleRetry()}
            className="app-button-primary"
            disabled={isRetrying}
          >
            {t(isRetrying ? "components.system.retrying" : "components.system.retry")}
          </button>

          <button
            type="button"
            onClick={() => void handleCopyDiagnostics()}
            className="app-button-secondary"
          >
            {t("components.system.copyDiagnostics")}
          </button>

          {onContinue ? (
            <button
              type="button"
              onClick={onContinue}
              className="app-button-ghost"
            >
              {t("components.system.continueWithDefaults")}
            </button>
          ) : null}
        </div>

        {showDeveloperDiagnostics ? (
          <details className="app-system-dev-panel">
            <summary>{t("components.system.developerDiagnostics")}</summary>
            <pre className="app-system-diagnostics">{diagnostics}</pre>
          </details>
        ) : null}

        {copyState !== "idle" ? (
          <p className="mt-4 text-sm text-[var(--ip-text-soft)]" role="status">
            {copyState === "success"
              ? t("components.system.diagnosticsCopied")
              : t("components.system.diagnosticsCopyFailed")}
          </p>
        ) : null}
      </section>
    </main>
  );
}
