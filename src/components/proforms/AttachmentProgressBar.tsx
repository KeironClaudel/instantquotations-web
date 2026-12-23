import { useTranslation } from "react-i18next";
import type { AttachmentProgress } from "@/types/quotationAttachment";

export function AttachmentProgressBar({ stage, percent }: AttachmentProgress) {
  const { t } = useTranslation();
  const label = t("pages.photos.progress." + stage);
  return (
    <div className="min-w-0 space-y-2 text-sm">
      <div className="flex items-center justify-between gap-3 font-semibold">
        <span role="status">{label}</span>
        <span aria-hidden="true" className="tabular-nums">{percent}%</span>
      </div>
      <div role="progressbar" data-stage={stage} aria-label={label} aria-valuenow={percent}
        aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-[var(--ip-border)]">
        <div className="h-full rounded-full bg-[var(--ip-primary)] motion-safe:transition-[width]"
          style={{ width: percent + "%" }} />
      </div>
      {stage === "ready" && <p className="app-helper">{t("pages.photos.pending")}</p>}
    </div>
  );
}
