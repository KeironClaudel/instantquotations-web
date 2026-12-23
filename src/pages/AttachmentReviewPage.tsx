import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuth } from "@/app/providers/useAuth";
import { apiClient } from "@/lib/api/apiClient";
import { isApiClientError } from "@/lib/api/apiErrors";

type Status = "review" | "kept" | "blocked" | "pending";
type Action = "keep" | "reopen" | "approve";
type ReviewFile = {
  id: string;
  fileName: string;
  companyName?: string | null;
  quoteId?: string | null;
  quoteNumber?: string | null;
  sizeBytes?: number | null;
  createdAt?: string | null;
  firstSeen: string;
  eligibleAt: string;
  canApprove: boolean;
  status: Status;
  origin?: "quotation" | "admin" | null;
  attempts: number;
  lastAttempt?: string | null;
};
type ReviewPage = {
  totals: Record<"count" | "bytes" | "waiting" | "blocked" | "kept" | "pending", number>;
  files: ReviewFile[];
  page: number;
  pageSize: number;
  canAuthorizeDeletion: boolean;
};

const companyEndpoint = "/api/company/attachments";

function Preview({ file }: { file: ReviewFile }) {
  const { t } = useTranslation();
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let url = "";
    apiClient.get<Blob>(companyEndpoint + "/" + file.id + "/preview", {
      responseType: "blob", signal: controller.signal,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(data);
      setSrc(url);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.id]);

  if (failed) return <p role="alert" className="app-feedback-warning">{t("pages.review.previewError")}</p>;
  if (!src) return <p role="status">{t("pages.review.loadingImage")}</p>;
  return <img src={src} alt={file.fileName} className="mx-auto max-h-[65vh] max-w-full rounded-lg object-contain"
    onError={() => setFailed(true)} />;
}

export function AttachmentReviewPage({ admin = false }: { admin?: boolean }) {
  const { user } = useAuth();
  const global = admin && !!user?.isPlatformAdmin;
  return <ReviewList key={[user?.userId, user?.companyId, global].join("/")} global={global} />;
}

function ReviewList({ global }: { global: boolean }) {
  const endpoint = global ? "/api/admin/attachments" : companyEndpoint;
  const [preview, setPreview] = useState<string>();
  const { t: translate, i18n } = useTranslation();
  const t = (key: string, values = {}) => translate("pages.review." + key, values);
  const date = (value?: string | null) => value ? new Date(value).toLocaleString(i18n.language, {
    dateStyle: "medium", timeStyle: "short",
  }) : "—";
  const size = (bytes?: number | null) => {
    if (bytes == null) return "—";
    const unit = bytes >= 1048576 ? 2 : bytes >= 1024 ? 1 : 0;
    return (bytes / 1024 ** unit).toLocaleString(i18n.language, { maximumFractionDigits: 2 }) +
      " " + ["B", "KiB", "MiB"][unit];
  };

  const [data, setData] = useState<ReviewPage>();
  const canAuthorize = global || data?.canAuthorizeDeletion === true;
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiClient.get<ReviewPage>(endpoint, { signal: controller.signal })
      .then(({ data }) => setData(data))
      .catch(() => { if (!controller.signal.aborted) setError("failed"); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [endpoint]);

  async function refresh(page: number, operation?: { file: ReviewFile; action: Action } | "scan") {
    if (busy) return;
    if (!global && operation && (operation === "scan" || operation.action !== "approve" ||
      !canAuthorize || !operation.file.canApprove)) return;
    setPreview(undefined);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (operation === "scan") {
        await apiClient.post(endpoint + "/scan");
        setMessage("scanned");
      } else if (operation) {
        const { file, action } = operation;
        if (global) {
          await apiClient.post(endpoint + "/" + file.id + "/decision", {
            action, confirmId: action === "approve" ? file.id : undefined,
          });
        } else {
          await apiClient.post(companyEndpoint + "/" + file.id + "/approve", { confirmId: file.id });
        }
        setMessage(action + "Done");
      }
      const response = await apiClient.get<ReviewPage>(endpoint, { params: { page } });
      setData(response.data);
    } catch (err) {
      setError(isApiClientError(err) && err.statusCode === 409 ? "changed" : "failed");
      setData(undefined);
    } finally {
      setBusy(false);
    }
  }

  function decide(file: ReviewFile, action: Action) {
    if (action === "approve" && !window.confirm(t("confirm", { file: file.fileName,
      quote: file.quoteNumber ?? file.quoteId ?? "—", company: file.companyName ?? "—" }))) return;
    void refresh(data?.page ?? 1, { file, action });
  }

  return (
    <div className="grid min-w-0 gap-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="app-page-badge">{t(global ? "admin" : "company")}</span>
          <h1 className="app-page-title">{t("title")}</h1>
          <p className="app-page-copy">{t(global ? "intro" : canAuthorize ? "managerIntro" : "companyIntro")}</p>
        </div>
        {global ? <div className="flex flex-wrap gap-2">
          <Link to="/app/attachments" className="app-button-secondary">{t("company")}</Link>
          <button className="app-button-primary" disabled={busy} onClick={() => void refresh(1, "scan")}>{t("scan")}</button>
        </div> : <button className="app-button-secondary" disabled={busy} onClick={() => void refresh(1)}>{t("reload")}</button>}
      </header>
      {error && <div className="app-feedback-error" role="alert">
        {t(error)} <button className="underline" disabled={busy} onClick={() => void refresh(1)}>{t("reload")}</button>
      </div>}
      {(busy || message) && <p role="status" className="app-feedback-success">{t(busy ? "loading" : message)}</p>}
      {data && <>
        <dl className={global ? "grid grid-cols-2 gap-3 lg:grid-cols-5" : "grid grid-cols-2 gap-3 lg:grid-cols-4"}>
          {(["waiting", "pending", "blocked", "kept", "bytes"] as const).filter(key => global || key !== "blocked").map(key => (
            <div key={key} className="app-card p-4">
              <dt className="app-section-copy">{t(key)}</dt>
              <dd className="text-xl font-bold">{key === "bytes" ? size(data.totals.bytes) : data.totals[key]}</dd>
            </div>
          ))}
        </dl>
        {!data.files.length && <p className="app-card p-5">{t("empty")}</p>}
        {data.files.map(file => (
          <article key={file.id} className="app-card grid min-w-0 gap-4 p-5 [overflow-wrap:anywhere]">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="app-section-heading">{file.companyName ?? t("unknown")} · {file.quoteNumber ?? file.quoteId ?? "—"}</h2>
              <span className="app-page-badge">{t(file.status === "review" ? "waiting" : file.status)}</span>
            </header>
            <dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
              <div><dt className="app-helper">{t("file")}</dt><dd>{file.fileName}</dd></div>
              <div><dt className="app-helper">{t("size")}</dt><dd>{size(file.sizeBytes)}</dd></div>
              <div><dt className="app-helper">{t("uploaded")}</dt><dd>{date(file.createdAt)}</dd></div>
              <div><dt className="app-helper">{t("found")}</dt><dd>{date(file.firstSeen)}</dd></div>
            </dl>
            {file.status === "blocked" && <p className="app-feedback-warning">{t("protected")}</p>}
            {file.status === "pending" && <p className="app-section-copy">
              {t(file.origin === "admin" ? "authorized" : "removed")} {t("retry", { date: date(file.eligibleAt), count: file.attempts, last: date(file.lastAttempt) })}
            </p>}
            {!global && <>
              <button className="app-button-secondary justify-self-start" aria-expanded={preview === file.id}
                onClick={() => setPreview(preview === file.id ? undefined : file.id)}>
                {t(preview === file.id ? "hide" : "show")}
              </button>
              {preview === file.id && <Preview file={file} />}
            </>}
            {canAuthorize && file.status === "review" && !file.canApprove && <p className="app-section-copy">{t("until", { date: date(file.eligibleAt) })}</p>}
            {(global || (canAuthorize && file.canApprove)) && (file.status === "review" || file.status === "kept") &&
              <div className="flex flex-wrap gap-3">
              {global && file.status === "kept" &&
                <button className="app-button-secondary" disabled={busy} onClick={() => decide(file, "reopen")}>{t("reopen")}</button>}
              {global && file.status === "review" &&
                <button className="app-button-secondary" disabled={busy} onClick={() => decide(file, "keep")}>{t("keep")}</button>}
              {file.status === "review" && file.canApprove &&
                <button className="app-button-danger" disabled={busy} onClick={() => decide(file, "approve")}>{t("approve")}</button>}
            </div>}
          </article>
        ))}
        {(data.page > 1 || data.totals.count > data.pageSize) && <div className="flex flex-wrap items-center justify-center gap-3">
          <button className="app-button-secondary" disabled={busy || data.page <= 1} onClick={() => void refresh(data.page - 1)}>{t("prev")}</button>
          <span>{data.page} / {Math.ceil(data.totals.count / data.pageSize)}</span>
          <button className="app-button-secondary" disabled={busy || data.page * data.pageSize >= data.totals.count} onClick={() => void refresh(data.page + 1)}>{t("next")}</button>
        </div>}
      </>}
    </div>
  );
}
