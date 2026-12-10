import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/app/providers/useAuth";
import {
  getCurrentCompanySettings,
  replaceCompanyLogo,
  updateCompanySettings,
} from "@/lib/api/companySettingsApi";
import { isCompanySetupComplete } from "@/lib/utils/companySetup";
import { createErrorFeedback, createSuccessFeedback } from "@/lib/utils/feedback";
import { getProformSeriesPreview } from "@/lib/utils/proformNumber";
import type { CompanySettings } from "@/types/company";

type FeedbackState = {
  type: "success" | "error";
  message: string;
} | null;

type EmailDeliveryStatus = "ready" | "incomplete" | "missing";

function createEmptyFormState(defaultTaxLabel: string) {
  return {
    accentColor: "#dbe2ff",
    address: "",
    clearResendApiKey: false,
    currencySymbol: "₡",
    displayName: "",
    email: "",
    legalName: "",
    logoFileName: "",
    phone: "",
    primaryColor: "#1B2D5A",
    resendApiKey: "",
    resendReplyToEmail: "",
    resendSenderEmail: "",
    resendSenderName: "",
    secondaryColor: "#e6c7f0",
    taxLabel: defaultTaxLabel,
    taxPercentage: "0",
    termsAndConditions: "",
    website: "",
  };
}

type SettingsFormState = ReturnType<typeof createEmptyFormState>;

function buildFormState(settings: CompanySettings): SettingsFormState {
  return {
    accentColor: settings.accentColor ?? "#dbe2ff",
    address: settings.address ?? "",
    clearResendApiKey: false,
    currencySymbol: settings.currencySymbol ?? "₡",
    displayName: settings.displayName ?? "",
    email: settings.email ?? "",
    legalName: settings.legalName ?? "",
    logoFileName: settings.logoFileName ?? "",
    phone: settings.phone ?? "",
    primaryColor: settings.primaryColor ?? "#1B2D5A",
    resendApiKey: "",
    resendReplyToEmail: settings.resendReplyToEmail ?? "",
    resendSenderEmail: settings.resendSenderEmail ?? "",
    resendSenderName: settings.resendSenderName ?? "",
    secondaryColor: settings.secondaryColor ?? "#e6c7f0",
    taxLabel: settings.taxLabel ?? "Tax",
    taxPercentage: String(settings.taxPercentage ?? 0),
    termsAndConditions: settings.termsAndConditions ?? "",
    website: settings.website ?? "",
  };
}

export function useSettingsPage() {
  const { t } = useTranslation();
  const { companySettings, companySettingsSource, refreshCompanySettings } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [settingsSnapshot, setSettingsSnapshot] = useState<CompanySettings | null>(companySettings);
  const [lastCompanySettings, setLastCompanySettings] = useState(companySettings);
  const [form, setForm] = useState<SettingsFormState>(() =>
    companySettings
      ? buildFormState(companySettings)
      : createEmptyFormState(t("common.defaults.taxLabel")),
  );

  if (lastCompanySettings !== companySettings) {
    setLastCompanySettings(companySettings);
    if (companySettings) setSettingsSnapshot(companySettings);
  }

  useEffect(() => {
    async function loadSettings() {
      try {
        setIsLoading(true);
        const settings = await getCurrentCompanySettings(true);
        setSettingsSnapshot(settings);
        setForm(buildFormState(settings));
      } catch {
        setFeedback(createErrorFeedback(t("pages.settings.feedback.loadFailed")));
      } finally {
        setIsLoading(false);
      }
    }

    void loadSettings();
  }, [t]);

  const activeCompanySettings = settingsSnapshot ?? companySettings;
  const canEditRealCompanySettings =
    companySettingsSource === "remote" && isCompanySetupComplete(activeCompanySettings);

  const emailDeliveryStatus = useMemo<EmailDeliveryStatus>(() => {
    if (activeCompanySettings?.isResendEmailDeliveryConfigured) {
      return "ready";
    }

    if (activeCompanySettings?.hasResendApiKeyConfigured) {
      return "incomplete";
    }

    return "missing";
  }, [activeCompanySettings]);

  const previewStyles = useMemo(
    () => ({
      accentColor: form.accentColor || "#dbe2ff",
      currencySymbol: form.currencySymbol || "₡",
      displayName: form.displayName || t("common.defaults.companyName"),
      numberPreview: getProformSeriesPreview(activeCompanySettings?.proformPrefix ?? "C"),
      primaryColor: form.primaryColor || "#1B2D5A",
      secondaryColor: form.secondaryColor || "#e6c7f0",
      taxLabel: form.taxLabel || t("common.defaults.taxLabel"),
      taxPercentage: form.taxPercentage || "0",
    }),
    [activeCompanySettings?.proformPrefix, form, t],
  );

  function clearFeedback() {
    setFeedback(null);
  }

  function updateField<K extends keyof SettingsFormState>(field: K, value: SettingsFormState[K]) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();

    if (!canEditRealCompanySettings) {
      setFeedback(createErrorFeedback(t("pages.settings.feedback.realSettingsRequired")));
      return;
    }

    const parsedTaxPercentage = Number(form.taxPercentage);

    if (!Number.isFinite(parsedTaxPercentage) || parsedTaxPercentage < 0 || parsedTaxPercentage > 100) {
      setFeedback(createErrorFeedback(t("pages.settings.feedback.taxRange")));
      return;
    }

    const hasExistingResendApiKey = activeCompanySettings?.hasResendApiKeyConfigured ?? false;
    const isProvidingNewResendApiKey = form.resendApiKey.trim().length > 0;
    const willHaveConfiguredResendApiKey =
      !form.clearResendApiKey && (hasExistingResendApiKey || isProvidingNewResendApiKey);

    if (willHaveConfiguredResendApiKey && !form.resendSenderEmail.trim()) {
      setFeedback(createErrorFeedback(t("pages.settings.feedback.resendSenderEmailRequired")));
      return;
    }

    setIsSaving(true);

    try {
      await updateCompanySettings({
        accentColor: form.accentColor.trim() || null,
        address: form.address.trim() || null,
        clearResendApiKey: form.clearResendApiKey,
        currencySymbol: form.currencySymbol.trim(),
        displayName: form.displayName.trim(),
        email: form.email.trim() || null,
        legalName: form.legalName.trim() || null,
        logoFileName: form.logoFileName.trim() || null,
        phone: form.phone.trim() || null,
        primaryColor: form.primaryColor.trim() || null,
        proformPrefix: activeCompanySettings?.proformPrefix?.trim() || "C",
        resendApiKey: form.clearResendApiKey ? null : form.resendApiKey.trim() || null,
        resendReplyToEmail: form.resendReplyToEmail.trim() || null,
        resendSenderEmail: form.resendSenderEmail.trim() || null,
        resendSenderName: form.resendSenderName.trim() || null,
        secondaryColor: form.secondaryColor.trim() || null,
        taxLabel: form.taxLabel.trim(),
        taxPercentage: parsedTaxPercentage,
        termsAndConditions: form.termsAndConditions.trim() || null,
        website: form.website.trim() || null,
      });

      await refreshCompanySettings();
      const refreshedSettings = await getCurrentCompanySettings(true);
      setSettingsSnapshot(refreshedSettings);
      setForm(buildFormState(refreshedSettings));
      setFeedback(createSuccessFeedback(t("pages.settings.feedback.saveSuccess")));
    } catch {
      setFeedback(createErrorFeedback(t("pages.settings.feedback.saveFailed")));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleLogoChange(event: ChangeEvent<HTMLInputElement>) {
    clearFeedback();

    if (!canEditRealCompanySettings) {
      setFeedback(createErrorFeedback(t("pages.settings.feedback.realSettingsRequired")));
      event.target.value = "";
      return;
    }

    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setIsUploadingLogo(true);

    try {
      await replaceCompanyLogo(file);
      await refreshCompanySettings();
      const refreshedSettings = await getCurrentCompanySettings(true);
      setSettingsSnapshot(refreshedSettings);
      setFeedback(createSuccessFeedback(t("pages.settings.feedback.logoSuccess")));
    } catch {
      setFeedback(createErrorFeedback(t("pages.settings.feedback.logoFailed")));
    } finally {
      setIsUploadingLogo(false);
      event.target.value = "";
    }
  }

  return {
    companySettings: activeCompanySettings,
    emailDeliveryStatus,
    feedback,
    form,
    handleLogoChange,
    handleSubmit,
    canEditRealCompanySettings,
    isLoading,
    isSaving,
    isUploadingLogo,
    previewStyles,
    updateField,
  };
}
