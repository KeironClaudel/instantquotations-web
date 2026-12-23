import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/app/providers/useAuth";
import { getClients } from "@/lib/api/clientApi";
import axios, { type AxiosProgressEvent } from "axios";
import { useNavigate } from "react-router-dom";
import { useDraftAutosave } from "@/hooks/pages/proforms/useDraftAutosave";
import type { AttachmentDraft, AttachmentProgress } from "@/types/quotationAttachment";
import type { DraftStore, DraftForm } from "@/lib/offline/quotationDrafts";
import type { ProformDetails } from "@/types/proformHistory";
import { createProform, updateProform } from "@/lib/api/proformApi";
import { createProformShareLink, downloadProformPdf, sendProformByEmail } from "@/lib/api/proformActionsApi";
import { copyTextToClipboard } from "@/lib/utils/clipboard";
import { downloadBlobFile } from "@/lib/utils/fileDownload";
import { createErrorFeedback, createSuccessFeedback } from "@/lib/utils/feedback";
import { isCompanySetupComplete } from "@/lib/utils/companySetup";
import {
  calculateSubtotal,
  calculateTaxAmount,
  calculateTotal,
} from "@/lib/utils/proformCalculations";
import { getProformCurrencySymbol } from "@/lib/utils/proformCurrency";
import { shareFile, shareUrl } from "@/lib/utils/share";
import type { ClientRecord } from "@/types/client";
import type { CreatedProformSummary } from "@/types/proformActions";
import type { CreateProformRequest, ProformItemDraft } from "@/types/proform";

type FeedbackState = {
  type: "success" | "error";
  message: string;
} | null;

type QueueNotice = {
  queueId: string;
  clientName: string;
} | null;

function createEmptyItem(): ProformItemDraft {
  return {
    description: "",
    id: crypto.randomUUID(),
    quantity: "1",
    unitPrice: "",
  };
}

function normalizeClientText(value: string): string {
  return value.trim().toLowerCase();
}

function initialForm(initial?: ProformDetails): DraftForm {
  return {
    attachments: initial?.attachments?.map((a) => ({ ...a, key: a.id, description: a.description ?? "" })) ?? [],
    selectedClientId: initial?.clientId ?? null,
    clientName: initial?.clientName ?? "",
    clientEmail: initial?.clientEmail ?? "",
    clientPhone: initial?.clientPhone ?? "",
    clientIdentificationType: initial?.clientIdentificationType ?? "",
    clientIdentificationNumber: initial?.clientIdentificationNumber ?? "",
    currency: initial?.currency ?? "Colones",
    location: initial?.location ?? initial?.notes ?? "",
    internalNotes: initial?.internalNotes ?? "",
    serviceDescription: initial?.serviceDescription ?? "",
    scopeOfWork: initial?.scopeOfWork ?? "",
    serviceConditions: initial?.serviceConditions ?? "",
    paymentConditions: initial?.paymentConditions ?? "",
    items: initial?.items.map(({ id, description, quantity, unitPrice }) => ({
      id, description, quantity: String(quantity), unitPrice: String(unitPrice),
    })) ?? [createEmptyItem()],
  };
}

export function useNewProformPage(store: DraftStore | null, initial?: ProformDetails) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { companySettings, companySettingsSource, user } = useAuth();

  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [base] = useState(() => initialForm(initial));
  const [form, setForm] = useState(store?.data?.form ?? base);
  const draft = useDraftAutosave(store, initial, base, form);
  const {
    selectedClientId, clientName, clientEmail, clientPhone, clientIdentificationType, clientIdentificationNumber,
    currency, location, internalNotes, serviceDescription, scopeOfWork, serviceConditions, paymentConditions, items,
  } = form;

  function change<K extends keyof DraftForm>(field: K) {
    return (value: DraftForm[K]) => setForm((current) => ({ ...current, [field]: value }));
  }

  function setItems(transform: (items: ProformItemDraft[]) => ProformItemDraft[]) {
    setForm((current) => ({ ...current, items: transform(current.items) }));
  }

  const [attachmentProgress, setAttachmentProgress] = useState<AttachmentProgress>();
  const [imageBusy, setImageBusy] = useState(false);
  const attachments = form.attachments ?? base.attachments ?? [];
  function updateAttachments(update: (items: AttachmentDraft[]) => AttachmentDraft[]) {
    setForm((current) => ({ ...current, attachments: update(current.attachments ?? base.attachments ?? []) }));
  }
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [createdProform, setCreatedProform] = useState<CreatedProformSummary | null>(null);
  const [shareUrlValue, setShareUrlValue] = useState<string | null>(null);
  const [emailTo, setEmailTo] = useState("");
  const [customEmailSubject, setEmailSubject] = useState<string | null>(null);
  const [emailMessage, setEmailMessage] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [isCreatingShareLink, setIsCreatingShareLink] = useState(false);
  const [isCopyingShareLink, setIsCopyingShareLink] = useState(false);
  const [queuedNotice, setQueuedNotice] = useState<QueueNotice>(null);

  const defaultEmailSubject = createdProform
    ? t("common.quotationEmailSubject", { number: createdProform.number })
    : "";
  const emailSubject = customEmailSubject ?? defaultEmailSubject;

  useEffect(() => {
    async function loadClients() {
      try {
        const data = await getClients();
        setClients(data);
      } catch {
        setClients([]);
      }
    }

    void loadClients();
  }, []);

  const taxPercentage = initial?.taxPercentage ?? companySettings?.taxPercentage ?? 0;
  const subtotal = useMemo(() => calculateSubtotal(items), [items]);
  const taxAmount = useMemo(() => calculateTaxAmount(subtotal, taxPercentage), [subtotal, taxPercentage]);
  const total = useMemo(() => calculateTotal(subtotal, taxAmount), [subtotal, taxAmount]);
  const currencySymbol = getProformCurrencySymbol(currency);

  const filteredClients = useMemo(() => {
    const normalizedQuery = normalizeClientText(clientName);

    if (normalizedQuery.length < 2) {
      return [];
    }

    return clients
      .filter((client) => normalizeClientText(client.name).includes(normalizedQuery))
      .slice(0, 6);
  }, [clientName, clients]);

  const selectedClient = useMemo(
    () => clients.find((client) => client.id === selectedClientId) ?? null,
    [clients, selectedClientId],
  );

  const showClientSuggestions =
    selectedClientId === null &&
    filteredClients.length > 0 &&
    normalizeClientText(clientName).length >= 2;
  const canPerformQuotationActions =
    companySettingsSource === "remote" && isCompanySetupComplete(companySettings);

  function clearFeedback() {
    setFeedback(null);
  }

  function updateItem(itemId: string, field: keyof Omit<ProformItemDraft, "id">, value: string) {
    setItems((current) =>
      current.map((item) =>
        item.id === itemId
          ? {
              ...item,
              [field]: value,
            }
          : item,
      ),
    );
  }

  function addItem() {
    setItems((current) => [...current, createEmptyItem()]);
  }

  function moveItem(index: number, direction: -1 | 1) {
    setItems((current) => {
      const target = index + direction;
      const item = current[index];
      if (!item || target < 0 || target >= current.length) return current;
      const copy = [...current];
      copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }

  function removeItem(itemId: string) {
    setItems((current) => (current.length === 1 ? current : current.filter((item) => item.id !== itemId)));
  }

  function applyClientSnapshot(client: ClientRecord) {
    setForm((current) => ({
      ...current,
      selectedClientId: client.id,
      clientName: client.name,
      clientEmail: client.email ?? "",
      clientPhone: client.phone ?? "",
      clientIdentificationType: client.identificationType ?? "",
      clientIdentificationNumber: client.identificationNumber ?? "",
    }));
  }

  function clearSelectedClient() {
    change("selectedClientId")(null);
  }

  async function discardDraft() {
    if (!window.confirm(t("pages.drafts.confirmDiscard"))) return;
    setIsSubmitting(true);
    if (await draft.clear()) setForm(base);
    setIsSubmitting(false);
  }

  function resetCreatedProform() {
    setAttachmentProgress(undefined);
    setCreatedProform(null);
    setShareUrlValue(null);
    clearFeedback();
  }

  async function handleCopyShareLink() {
    clearFeedback();
    setQueuedNotice(null);

    if (!shareUrlValue) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.noShareLink")));
      return;
    }

    try {
      setIsCopyingShareLink(true);

      const copied = await copyTextToClipboard(shareUrlValue);

      if (!copied) {
        setFeedback(createErrorFeedback(t("pages.newProform.feedback.copyLinkFailed")));
        return;
      }

      setFeedback(createSuccessFeedback(t("pages.newProform.feedback.copyLinkSuccess")));
    } catch {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.copyLinkFailed")));
    } finally {
      setIsCopyingShareLink(false);
    }
  }

  async function handleDownloadPdf() {
    clearFeedback();

    if (!canPerformQuotationActions) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.realSettingsRequired")));
      return;
    }

    if (!createdProform?.id) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.missingProformId")));
      return;
    }

    setIsDownloading(true);

    try {
      const blob = await downloadProformPdf(createdProform.id);
      downloadBlobFile(blob, `${createdProform.number}.pdf`);
      setFeedback(createSuccessFeedback(t("pages.newProform.feedback.downloadSuccess")));
    } catch {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.downloadFailed")));
    } finally {
      setIsDownloading(false);
    }
  }

  async function handleCreateShareLink() {
    clearFeedback();

    if (!canPerformQuotationActions) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.realSettingsRequired")));
      return;
    }

    if (!createdProform?.id) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.missingProformId")));
      return;
    }

    setIsCreatingShareLink(true);

    try {
      const response = await createProformShareLink(createdProform.id);
      setShareUrlValue(response.shareUrl);
      setFeedback(createSuccessFeedback(t("pages.newProform.feedback.createLinkSuccess")));
    } catch {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.createLinkFailed")));
    } finally {
      setIsCreatingShareLink(false);
    }
  }

  async function handleNativeShare() {
    clearFeedback();

    if (!canPerformQuotationActions) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.realSettingsRequired")));
      return;
    }

    if (!createdProform?.id) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.missingProformId")));
      return;
    }

    try {
      setIsSharing(true);

      const pdfBlob = await downloadProformPdf(createdProform.id);
      const pdfFile = new File([pdfBlob], `${createdProform.number}.pdf`, {
        type: pdfBlob.type || "application/pdf",
      });
      const sharedAsFile = await shareFile(pdfFile, {
        text: `Quotation ${createdProform.number}`,
        title: `Quotation ${createdProform.number}`,
      });

      if (sharedAsFile) {
        setFeedback(createSuccessFeedback(t("pages.newProform.feedback.sharePdfSuccess")));
        return;
      }

      let finalUrl = shareUrlValue;

      if (!finalUrl) {
        const response = await createProformShareLink(createdProform.id);
        finalUrl = response.shareUrl;
        setShareUrlValue(finalUrl);
      }

      const shared = await shareUrl(`Quotation ${createdProform.number}`, finalUrl);

      if (!shared) {
        setFeedback(createErrorFeedback(t("pages.newProform.feedback.nativeShareUnavailable")));
        return;
      }

      setFeedback(createSuccessFeedback(t("pages.newProform.feedback.shareSuccess")));
    } catch {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.shareFailed")));
    } finally {
      setIsSharing(false);
    }
  }

  async function handleSendByEmail() {
    clearFeedback();

    if (!canPerformQuotationActions) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.realSettingsRequired")));
      return;
    }

    if (!createdProform?.id) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.missingProformId")));
      return;
    }

    if (!emailTo.trim()) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.recipientRequired")));
      return;
    }

    setIsSendingEmail(true);

    try {
      const response = await sendProformByEmail({
        message: emailMessage.trim() || null,
        proformId: createdProform.id,
        subject: emailSubject.trim() || defaultEmailSubject,
        toEmail: emailTo.trim(),
      });

      setCreatedProform((current) =>
        current
          ? {
              ...current,
              status: response.status,
            }
          : current,
      );
      setFeedback(
        createSuccessFeedback(
          t("pages.newProform.feedback.sendSuccess", { number: createdProform.number }),
        ),
      );
    } catch {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.sendFailed")));
    } finally {
      setIsSendingEmail(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || draft.status === "stale" || draft.status === "conflict") return;

    clearFeedback();

    if (!canPerformQuotationActions) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.realSettingsRequired")));
      return;
    }

    if (imageBusy) return;
    setAttachmentProgress(undefined);
    const changedImages = !initial ? attachments.length > 0 : initial.canAddAttachments &&
      (attachments.some((item) => item.image) || JSON.stringify(attachments) !== JSON.stringify(base.attachments));
    if (changedImages && attachments.some((a) => !a.title.trim() || (!a.image && !a.id))) {
      setFeedback(createErrorFeedback(t("pages.photos.incomplete")));
      return;
    }
    const existingIds = new Set(initial?.items.map((item) => item.id));
    const normalizedItems = items
      .map((item) => ({
        id: existingIds.has(item.id) ? item.id : undefined,
        description: item.description.trim(),
        quantity: Number(item.quantity.trim()),
        unitPrice: Number(item.unitPrice.trim()),
      }))
      .filter(
        (item) =>
          item.description.length > 0 &&
          Number.isFinite(item.quantity) &&
          Number.isFinite(item.unitPrice),
      );

    if (clientName.trim().length === 0) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.clientNameRequired")));
      return;
    }

    if ((clientIdentificationType && !clientIdentificationNumber.trim()) || (!clientIdentificationType && clientIdentificationNumber.trim())) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.clientIdentificationRequired")));
      return;
    }

    if (normalizedItems.length !== items.length || items.some((item) => !item.unitPrice.trim())) {
      setFeedback(createErrorFeedback(t("pages.editProform.incomplete")));
      return;
    }

    if (normalizedItems.some(({ quantity, unitPrice }) =>
      [quantity, unitPrice].some((value) => Number(value.toFixed(2)) !== value),
    )) {
      setFeedback(createErrorFeedback(t("pages.editProform.precision")));
      return;
    }

    if (normalizedItems.length === 0) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.atLeastOneItem")));
      return;
    }

    const hasInvalidNumbers = normalizedItems.some((item) => item.quantity <= 0 || item.unitPrice < 0);

    if (hasInvalidNumbers) {
      setFeedback(createErrorFeedback(t("pages.newProform.feedback.invalidItemNumbers")));
      return;
    }

    setIsSubmitting(true);

    try {
      if (!await draft.prepareSubmit()) return;
      const quotation: CreateProformRequest = {
        clientId: selectedClientId,
        clientEmail: clientEmail.trim() || null,
        clientIdentificationNumber: clientIdentificationNumber.trim() || null,
        clientIdentificationType: clientIdentificationType || null,
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim() || null,
        currency,
        internalNotes: internalNotes.trim() || null,
        items: normalizedItems,
        location: location.trim() || null,
        paymentConditions: paymentConditions.trim() || null,
        scopeOfWork: scopeOfWork.trim() || null,
        serviceConditions: serviceConditions.trim() || null,
        serviceDescription: serviceDescription.trim() || null,
      };

      const uploading = changedImages && attachments.some(item => item.image);
      if (changedImages) setAttachmentProgress({ stage: uploading ? "uploading" : "saving", percent: 0 });
      // Upload events measure the request body only. Reserve the last 10% for the API commit.
      const onUploadProgress = ({ loaded, total }: AxiosProgressEvent) => {
        if (!total) return;
        const percent = Math.min(90, Math.floor(90 * loaded / total));
        setAttachmentProgress(current => {
          if (!current || current.percent >= percent) return current;
          return { stage: uploading ? (percent === 90 ? "attaching" : "uploading") : "saving", percent };
        });
      };
      if (initial) {
        await updateProform(initial.id, initial.version, quotation, changedImages ? attachments : undefined, onUploadProgress);
        await draft.clear();
        await navigate("/app/proforms/" + initial.id, { replace: true, state: { attachmentsSaved: !!changedImages } });
        return;
      }

      const result = await createProform(
        quotation,
        user
          ? {
              attachments,
              onUploadProgress,
              queueContext: {
                companyId: user.companyId,
                userId: user.userId,
              },
            }
          : undefined,
      );

      await draft.clear();
      setForm(base);
      if (result.type === "queued") {
        setCreatedProform(null);
        setShareUrlValue(null);
        setQueuedNotice({
          clientName: clientName.trim(),
          queueId: result.queueId,
        });
        setFeedback(createSuccessFeedback(t("pages.newProform.feedback.queued")));
        return;
      }

      if (changedImages) setAttachmentProgress({ stage: "saved", percent: 100 });
      const response = result.response;

      setFeedback(
        createSuccessFeedback(
          t("pages.newProform.feedback.createdSuccess", { number: response.number }),
        ),
      );
      setQueuedNotice(null);
      setCreatedProform({
        id: response.proformId,
        number: response.number,
        currency: response.currency,
        status: response.status,
        subtotal: response.subtotal,
        taxAmount: response.taxAmount,
        taxPercentage: response.taxPercentage,
        total: response.total,
      });
      setShareUrlValue(null);
      setEmailTo(clientEmail.trim());
      setEmailSubject(null);
      setEmailMessage("");
    } catch (error) {
      setAttachmentProgress(undefined);
      const conflict = axios.isAxiosError(error) && error.response?.status === 409;
      const message = conflict ? t("pages.editProform.conflict")
        : changedImages ? t("pages.photos.failed")
        : initial ? t("pages.editProform.failed") : t("pages.newProform.feedback.createFailed");
      setFeedback(createErrorFeedback(message));
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    addItem,
    attachments,
    attachmentProgress,
    imageBusy,
    setImageBusy,
    updateAttachments,
    draft,
    discardDraft,
    applyClientSnapshot,
    clientEmail,
    clientIdentificationNumber,
    clientIdentificationType,
    clientName,
    clientPhone,
    clients,
    companySettings,
    canPerformQuotationActions,
    createdProform,
    currency,
    currencySymbol,
    emailMessage,
    emailSubject,
    emailTo,
    feedback,
    filteredClients,
    handleCopyShareLink,
    handleCreateShareLink,
    handleDownloadPdf,
    handleNativeShare,
    handleSendByEmail,
    handleSubmit,
    internalNotes,
    isCopyingShareLink,
    isCreatingShareLink,
    isDownloading,
    isSendingEmail,
    isSharing,
    isSubmitting,
    items,
    location,
    paymentConditions,
    queuedNotice,
    moveItem,
    removeItem,
    resetCreatedProform,
    scopeOfWork,
    selectedClient,
    selectedClientId,
    serviceConditions,
    serviceDescription,
    setClientEmail: change("clientEmail"),
    setClientIdentificationNumber: change("clientIdentificationNumber"),
    setClientIdentificationType: change("clientIdentificationType"),
    setClientName: change("clientName"),
    setClientPhone: change("clientPhone"),
    setCurrency: change("currency"),
    setEmailMessage,
    setEmailSubject,
    setEmailTo,
    setInternalNotes: change("internalNotes"),
    setLocation: change("location"),
    setPaymentConditions: change("paymentConditions"),
    setScopeOfWork: change("scopeOfWork"),
    setServiceConditions: change("serviceConditions"),
    setServiceDescription: change("serviceDescription"),
    shareUrlValue,
    showClientSuggestions,
    subtotal,
    taxAmount,
    taxPercentage,
    total,
    updateItem,
    clearSelectedClient,
  };
}
