import { useRef, useState, type KeyboardEvent } from "react";
import { AttachmentGallery } from "@/components/proforms/QuotationAttachments";
import { Icon } from "@/components/ui/Icon";
import { AttachmentProgressBar } from "@/components/proforms/AttachmentProgressBar";
import { Link, useLocation, useNavigationType, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/PageLoader";
import { ShareLinkField } from "@/components/ui/ShareLinkField";
import { formatMoneyAmount } from "@/lib/utils/numberFormat";
import { getClientIdentificationTypeLabel } from "@/lib/utils/proformCurrency";
import { canEditProform, getProformStatusBadgeClassName, getProformStatusLabel } from "@/lib/utils/proformStatus";
import { useProformDetailsPage } from "@/hooks/pages/proforms/useProformDetailsPage";

type DetailTab = "information" | "products" | "service" | "conditions" | "attachments";

function TextCard({ title, value }: { title: string; value: string | null | undefined }) {
  const { t } = useTranslation();
  return <section className="quote-card app-card">
    <h2 className="quote-card-title"><span className="quote-card-icon"><Icon name="document" /></span>{title}</h2>
    <div className="quote-prose">{value || t("common.defaults.notProvided")}</div>
  </section>;
}

export function ProformDetailsPage() {
  const { id } = useParams();
  return <ProformDetails key={id} />;
}

function ProformDetails() {
  const { i18n, t } = useTranslation();
  const es = i18n.resolvedLanguage?.startsWith("es");
  const location = useLocation();
  const navigation = useNavigationType();
  const attachmentsSaved = navigation === "REPLACE" && location.state?.attachmentsSaved === true;
  const [activeTab, setActiveTab] = useState<DetailTab>(attachmentsSaved ? "attachments" : "information");
  const [pendingAction, setPendingAction] = useState<"send" | "status">("send");
  const confirmation = useRef<HTMLDialogElement>(null);
  const tabs: { id: DetailTab; label: string }[] = [
    { id: "information", label: es ? "Información" : "Information" },
    { id: "products", label: es ? "Productos" : "Products" },
    { id: "service", label: es ? "Servicio" : "Service" },
    { id: "conditions", label: es ? "Condiciones" : "Conditions" },
    { id: "attachments", label: t("pages.photos.heading") },
  ];
  function navigateTabs(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === "ArrowRight" ? (index + 1) % tabs.length
      : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length
      : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    const tab = tabs[next];
    if (tab) {
      setActiveTab(tab.id);
      document.getElementById(`quote-tab-${tab.id}`)?.focus();
    }
  }
  const {
    companySettings,
    currencySymbol,
    editableStatuses,
    feedback,
    handleCopyShareLink,
    handleDownloadPdf,
    handleSendToClientEmail,
    handleShare,
    handleUpdateStatus,
    isCopyingShareLink,
    isDownloading,
    isLoading,
    isSendingToClientEmail,
    isSharing,
    isUpdatingStatus,
    issuedAtLabel,
    proform,
    selectedStatus,
    setSelectedStatus,
    shareLink,
  } = useProformDetailsPage();

  if (isLoading) {
    return <PageLoader variant="details" message={t("pages.proformDetails.loading")} />;
  }

  if (!proform) {
    return (
      <EmptyState
        title={t("pages.proformDetails.proformNotFoundTitle")}
        description={t("pages.proformDetails.proformNotFoundDescription")}
        action={
          <Link
            to="/app/proforms"
            className="app-button-primary"
          >
            {t("pages.proformDetails.backToProforms")}
          </Link>
        }
      />
    );
  }

  function confirm(action: "send" | "status") {
    setPendingAction(action);
    confirmation.current?.showModal();
  }

  const badge = <span className={`quote-status ${getProformStatusBadgeClassName(proform.status)}`}>{getProformStatusLabel(proform.status, t)}</span>;

  return (
    <div className="quote-detail">
      <header className="quote-heading">
        <Link to="/app/proforms" className="quote-back" aria-label={t("common.actions.back")}>←</Link>
        <div><div className="quote-heading-title"><h1>{proform.number}</h1>{badge}</div>
          <p>{t("pages.proformDetails.createdOn", { clientName: proform.clientName, date: issuedAtLabel })}</p>
        </div>
      </header>
      {!canEditProform(proform.status) && <p className="app-helper mb-3">{t("pages.editProform.locked")}</p>}
      {attachmentsSaved && activeTab === "attachments" && (
        <div className="app-card mb-4 p-4"><AttachmentProgressBar stage="saved" percent={100} /></div>
      )}
      <div className="quote-actions">
        {canEditProform(proform.status) && (
          <Link className="app-button-secondary" to={"/app/proforms/" + proform.id + "/edit"}>
            {t("pages.editProform.edit")}
          </Link>
        )}
        <button type="button" onClick={() => void handleDownloadPdf()} disabled={isDownloading} aria-label={t("pages.proformDetails.downloadPdf")}><Icon name="document" /><span>{isDownloading ? t("pages.proformDetails.downloading") : "PDF"}</span></button>
        <button type="button" onClick={() => void handleShare()} disabled={isSharing}><Icon name="share" /><span>{isSharing ? t("pages.proformDetails.sharing") : t("pages.proformDetails.share")}</span></button>
        <button type="button" onClick={() => confirm("send")} disabled={isSendingToClientEmail || !proform.clientEmail} title={!proform.clientEmail ? t("pages.proformDetails.feedback.missingClientEmail") : undefined}><Icon name="send" /><span>{isSendingToClientEmail ? t("pages.proformDetails.sending") : es ? "Enviar al cliente" : "Send to client"}</span></button>
      </div>
      {feedback ? <div role="status" className={feedback.type === "success" ? "app-feedback-success mb-4" : "app-feedback-error mb-4"}>{feedback.message}</div> : null}
      {shareLink ? <ShareLinkField url={shareLink} onCopy={() => void handleCopyShareLink()} copying={isCopyingShareLink} /> : null}
      <dialog ref={confirmation} className="quote-confirmation app-card" aria-labelledby="quote-confirmation-title">
        <form method="dialog">
          <h2 id="quote-confirmation-title" className="app-section-heading">{pendingAction === "send"
            ? (es ? "Enviar cotización por correo" : "Send quotation by email")
            : (es ? "Confirmar cambio de estado" : "Confirm status change")}</h2>
          <p className="app-section-copy">{pendingAction === "send"
            ? (es ? "Se enviará " : "This will send ") + proform.number + (es ? " a " : " to ") + proform.clientEmail + "."
            : getProformStatusLabel(proform.status, t) + " → " + getProformStatusLabel(selectedStatus, t)}</p>
          <div className="quote-confirmation-actions">
            <button type="submit" className="app-button-secondary" autoFocus>{t("common.actions.cancel")}</button>
            <button type="submit" className="app-button-primary" onClick={() => {
              if (pendingAction === "send") void handleSendToClientEmail();
              else void handleUpdateStatus();
            }}>{es ? "Confirmar" : "Confirm"}</button>
          </div>
        </form>
      </dialog>
      <div className="quote-tabs" role="tablist" aria-label={es ? "Detalle de cotización" : "Quotation details"}>
        {tabs.map((tab, index) => <button key={tab.id} id={`quote-tab-${tab.id}`} type="button" role="tab" aria-selected={activeTab === tab.id} aria-controls={`quote-panel-${tab.id}`} tabIndex={activeTab === tab.id ? 0 : -1} onClick={() => setActiveTab(tab.id)} onKeyDown={event => navigateTabs(event, index)}>{tab.label}</button>)}
      </div>
      <div id="quote-panel-information" role="tabpanel" aria-labelledby="quote-tab-information" hidden={activeTab !== "information"} tabIndex={0}>
        <div className="quote-overview">
          <section className="quote-card app-card quote-client">
            <h2 className="quote-card-title"><span className="quote-card-icon"><Icon name="clients" /></span>{t("pages.proformDetails.clientInformation")}</h2>
            <dl className="quote-client-fields">
              <div><dt>{t("common.labels.client")}</dt><dd>{proform.clientName}</dd></div>
              <div><dt>{t("common.labels.status")}</dt><dd>{badge}</dd></div>
              <div><dt>{t("common.labels.email")}</dt><dd>{proform.clientEmail || t("common.defaults.notProvided")}</dd></div>
              <div><dt>{t("common.labels.phone")}</dt><dd>{proform.clientPhone || t("common.defaults.notProvided")}</dd></div>
              <div><dt>{t("pages.proformDetails.identification")}</dt><dd>{proform.clientIdentificationNumber ? `${getClientIdentificationTypeLabel(proform.clientIdentificationType, es ? "es" : "en")} · ${proform.clientIdentificationNumber}` : t("common.defaults.notProvided")}</dd></div>
              <div><dt>{t("pages.proformDetails.location")}</dt><dd>{proform.location || proform.notes || t("common.defaults.notProvided")}</dd></div>
            </dl>
          </section>
          <section className="quote-card app-card quote-financial">
            <h2 className="quote-card-title"><span className="quote-card-icon"><Icon name="wallet" /></span>{t("pages.proformDetails.financialSummary")}</h2>
            <div className="app-card-inset space-y-3 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[var(--ip-text-soft)]">{t("common.finance.subtotal")}</span>
                <span className="font-medium text-[var(--ip-text)]">
                  {currencySymbol}
                  {formatMoneyAmount(proform.subtotal)}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[var(--ip-text-soft)]">
                  {companySettings?.taxLabel ?? t("common.defaults.taxLabel")} ({proform.taxPercentage}%)
                </span>
                <span className="font-medium text-[var(--ip-text)]">
                  {currencySymbol}
                  {formatMoneyAmount(proform.taxAmount)}
                </span>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--ip-border)] pt-4 text-lg font-semibold text-[var(--ip-text)]">
                <span>{t("common.finance.total")}</span>
                <span>
                  {currencySymbol}
                  {formatMoneyAmount(proform.total)}
                </span>
              </div>
            </div>
          </section>
          <div className="quote-notes"><TextCard title={t("pages.proformDetails.internalNotes")} value={proform.internalNotes} /></div>
          <details className="app-card detail-disclosure quote-status-editor">
            <summary className="filters-toggle"><span>{t("pages.proformDetails.updateStatus")}</span><span className="filters-chevron" aria-hidden="true">⌄</span></summary>
            <div className="p-5">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
              <div>
                <label htmlFor="quotation-status" className="app-label">{t("common.labels.status")}</label>
                <select id="quotation-status"
                  className="app-input"
                  value={selectedStatus}
                  onChange={(event) => setSelectedStatus(event.target.value)}
                  disabled={isUpdatingStatus}
                >
                  {editableStatuses.map((status) => (
                    <option key={status} value={status}>
                      {getProformStatusLabel(status, t)}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => confirm("status")}
                disabled={isUpdatingStatus || selectedStatus === proform.status}
                className="app-button-primary"
              >
                {isUpdatingStatus ? t("pages.proformDetails.saving") : t("pages.proformDetails.saveStatus")}
              </button>
            </div>
            </div>
          </details>
        </div>
      </div>
      <div id="quote-panel-products" role="tabpanel" aria-labelledby="quote-tab-products" hidden={activeTab !== "products"} tabIndex={0}>
        <section className="quote-card app-card">
          <h2 className="quote-card-title"><span className="quote-card-icon"><Icon name="document" /></span>{t("pages.proformDetails.items")} <span className="quote-item-count">{proform.items.length}</span></h2>
            <div className="space-y-3">
              {proform.items
                .slice()
                .sort((left, right) => left.sortOrder - right.sortOrder)
                .map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-[var(--ip-border)] bg-[var(--ip-surface-muted)] p-4"
                  >
                    <div className="grid gap-3 lg:grid-cols-[1.8fr_0.6fr_0.8fr_0.8fr]">
                      <div>
                        <div className="text-xs uppercase tracking-wide text-[var(--ip-text-soft)]">
                          {t("common.labels.description")}
                        </div>
                        <div className="mt-1 font-medium text-[var(--ip-text)]">
                          {item.description}
                        </div>
                      </div>

                      <div>
                        <div className="text-xs uppercase tracking-wide text-[var(--ip-text-soft)]">
                          {t("common.labels.quantity")}
                        </div>
                        <div className="mt-1 font-medium text-[var(--ip-text)]">{item.quantity}</div>
                      </div>

                      <div>
                        <div className="text-xs uppercase tracking-wide text-[var(--ip-text-soft)]">
                          {t("common.finance.unitPrice")}
                        </div>
                        <div className="mt-1 font-medium text-[var(--ip-text)]">
                          {currencySymbol}
                          {formatMoneyAmount(item.unitPrice)}
                        </div>
                      </div>

                      <div>
                        <div className="text-xs uppercase tracking-wide text-[var(--ip-text-soft)]">
                          {t("common.finance.total")}
                        </div>
                        <div className="mt-1 font-semibold text-[var(--ip-text)]">
                          {currencySymbol}
                          {formatMoneyAmount(item.total)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
        </section>
      </div>
      <div id="quote-panel-service" role="tabpanel" aria-labelledby="quote-tab-service" hidden={activeTab !== "service"} tabIndex={0}>
        <div className="quote-text-grid"><TextCard title={t("pages.newProform.serviceDescription")} value={proform.serviceDescription} /><TextCard title={t("pages.newProform.scopeOfWork")} value={proform.scopeOfWork} /></div>
      </div>
      <div id="quote-panel-attachments" role="tabpanel" aria-labelledby="quote-tab-attachments" hidden={activeTab !== "attachments"} tabIndex={0}>
        {activeTab === "attachments" && <AttachmentGallery quoteId={proform.id} images={proform.attachments ?? []} />}
      </div>
      <div id="quote-panel-conditions" role="tabpanel" aria-labelledby="quote-tab-conditions" hidden={activeTab !== "conditions"} tabIndex={0}>
        <div className="quote-text-grid"><TextCard title={t("pages.newProform.serviceConditions")} value={proform.serviceConditions} /><TextCard title={t("pages.newProform.paymentConditions")} value={proform.paymentConditions} /></div>
      </div>
    </div>
  );
}
