import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/PageLoader";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { deleteClient, getClients, updateClient } from "@/lib/api/clientApi";
import { createErrorFeedback, createSuccessFeedback, type FeedbackState } from "@/lib/utils/feedback";
import { getClientIdentificationTypeLabel } from "@/lib/utils/proformCurrency";
import type { ClientIdentificationType, ClientRecord } from "@/types/client";

const inputClassName =
  "app-input";

type ClientFormState = {
  name: string;
  email: string;
  phone: string;
  identificationType: ClientIdentificationType | "";
  identificationNumber: string;
};

const emptyFormState: ClientFormState = {
  name: "",
  email: "",
  phone: "",
  identificationType: "",
  identificationNumber: "",
};

function createFormState(client: ClientRecord | null): ClientFormState {
  if (!client) {
    return emptyFormState;
  }

  return {
    name: client.name,
    email: client.email ?? "",
    phone: client.phone ?? "",
    identificationType: client.identificationType ?? "",
    identificationNumber: client.identificationNumber ?? "",
  };
}

export function ClientsPage() {
  const { i18n, t } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith("es") ? "es" : "en";
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get("search") ?? "";
  const hasSearch = search.trim().length > 0;
  const searchInput = useRef<HTMLInputElement>(null);

  function setSearch(value: string) {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      if (value) next.set("search", value); else next.delete("search");
      return next;
    }, { replace: true, preventScrollReset: true });
  }

  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [form, setForm] = useState<ClientFormState>(emptyFormState);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const deferredSearch = useDeferredValue(search);
  const selectedClient = useMemo(
    () => clients.find((client) => client.id === selectedClientId) ?? null,
    [clients, selectedClientId],
  );

  const filteredClients = useMemo(() => {
    const normalizedSearch = deferredSearch.trim().toLowerCase();

    return clients.filter((client) => {
      if (!normalizedSearch) {
        return true;
      }

      return (
        client.name.toLowerCase().includes(normalizedSearch) ||
        (client.email ?? "").toLowerCase().includes(normalizedSearch) ||
        (client.identificationNumber ?? "").toLowerCase().includes(normalizedSearch)
      );
    });
  }, [clients, deferredSearch]);

  useEffect(() => {
    async function loadClients() {
      try {
        setIsLoading(true);
        const data = await getClients();
        setClients(data);
      } catch {
        setFeedback(createErrorFeedback(t("pages.clients.feedback.loadFailed")));
      } finally {
        setIsLoading(false);
      }
    }

    void loadClients();
  }, [t]);

  function handleSelectClient(client: ClientRecord) {
    setSelectedClientId(client.id);
    setForm(createFormState(client));
    setFeedback(null);
  }

  function handleNewClient() {
    setSelectedClientId(null);
    setForm(emptyFormState);
    setFeedback(null);
  }

  function updateForm<K extends keyof ClientFormState>(field: K, value: ClientFormState[K]) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function handleSave() {
    setFeedback(null);

    if (!form.name.trim()) {
      setFeedback(createErrorFeedback(t("pages.clients.feedback.nameRequired")));
      return;
    }

    if ((form.identificationType && !form.identificationNumber.trim()) || (!form.identificationType && form.identificationNumber.trim())) {
      setFeedback(createErrorFeedback(t("pages.clients.feedback.identificationRequired")));
      return;
    }

    setIsSaving(true);

    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        identificationType: form.identificationType || null,
        identificationNumber: form.identificationNumber.trim() || null,
      };

      if (selectedClientId) {
        const updatedClient = await updateClient(selectedClientId, payload);
        setClients((current) =>
          current.map((client) => (client.id === updatedClient.id ? updatedClient : client)),
        );
        setSelectedClientId(updatedClient.id);
        setForm(createFormState(updatedClient));
        setFeedback(createSuccessFeedback(t("pages.clients.feedback.updateSuccess")));
        return;
      }

    } catch {
      setFeedback(createErrorFeedback(t("pages.clients.feedback.saveFailed")));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (!selectedClientId) {
      return;
    }

    setFeedback(null);
    setIsDeleting(true);

    try {
      await deleteClient(selectedClientId);
      setClients((current) => current.filter((client) => client.id !== selectedClientId));
      setSelectedClientId(null);
      setForm(emptyFormState);
      setFeedback(createSuccessFeedback(t("pages.clients.feedback.deleteSuccess")));
    } catch {
      setFeedback(createErrorFeedback(t("pages.clients.feedback.deleteFailed")));
    } finally {
      setIsDeleting(false);
    }
  }

  if (isLoading) {
    return <PageLoader variant="clients" message={t("pages.clients.loading")} />;
  }

  return (
    <div className="mx-auto max-w-6xl px-1 sm:px-0">
      <div className="app-page-head flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
        <SectionHeader title={t("pages.clients.title")} description={t("pages.clients.description")} />

        <Link to="/app/clients/new" className="app-button-primary">
          <span aria-hidden="true">＋</span>{t("pages.clients.newClient")}
        </Link>
      </div>

      {feedback ? (
        <div
          role={feedback.type === "success" ? "status" : "alert"}
          className={`mb-6 rounded-2xl px-4 py-3.5 text-sm shadow-sm ${
            feedback.type === "success"
              ? "app-feedback-success"
              : "app-feedback-error"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      <div className={`grid gap-6 ${selectedClient ? "xl:grid-cols-[0.95fr_1.05fr]" : ""}`}>
        <section className="app-card p-5 sm:p-6">
          <div className="mb-4">
            <label htmlFor="client-search" className="mb-1 block text-sm font-medium text-[var(--ip-text)]">{t("pages.clients.search")}</label>
            <div className="flex items-center gap-2">
              <input
                ref={searchInput}
                className={`${inputClassName} min-w-0 flex-1`}
                id="client-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("pages.clients.searchPlaceholder")}
                autoComplete="off"
              />
              {hasSearch ? (
                <button type="button" className="app-button-secondary shrink-0" onClick={() => {
                  setSearch("");
                  searchInput.current?.focus();
                }}>
                  {t("pages.clients.clearSearch")}
                </button>
              ) : null}
            </div>
          </div>

          {filteredClients.length === 0 ? (
            <EmptyState
              title={t(hasSearch ? "pages.clients.noMatchesTitle" : "pages.clients.emptyTitle")}
              description={t(hasSearch ? "pages.clients.noMatchesDescription" : "pages.clients.emptyDescription")}
            />
          ) : (
            <div className="space-y-3">
              {filteredClients.map((client) => {
                const isSelected = client.id === selectedClientId;

                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => handleSelectClient(client)}
                    aria-pressed={isSelected}
                    className="client-list-option"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold">
                          {client.name}
                        </div>
                        <div className="client-list-meta mt-1 text-sm">
                          {client.email || t("common.defaults.noEmail")}
                        </div>
                        <div className="client-list-meta mt-1 text-sm">
                          {client.phone || t("common.defaults.noPhone")}
                        </div>
                      </div>

                      {client.identificationNumber ? (
                        <div className="client-list-meta text-xs">
                          {client.identificationNumber}
                        </div>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {selectedClient ? <section className="app-card p-5 sm:p-6">
          <div className="mb-5">
            <h2 className="text-xl font-semibold tracking-tight text-[var(--ip-text)]">
              {selectedClient ? t("pages.clients.editClient") : t("pages.clients.createClient")}
            </h2>
            <p className="mt-1 text-sm text-[var(--ip-text-soft)]">
              {t("pages.clients.formDescription")}
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label htmlFor="client-edit-client-name" className="mb-1 block text-sm font-medium">{t("pages.clients.clientName")}</label>
              <input id="client-edit-client-name"
                className={inputClassName}
                value={form.name}
                onChange={(event) => updateForm("name", event.target.value)}
                autoComplete="name"
                autoCorrect="on"
                spellCheck
                lang="es"
              />
            </div>

            <div>
              <label htmlFor="client-edit-client-email" className="mb-1 block text-sm font-medium">{t("pages.clients.clientEmail")}</label>
              <input id="client-edit-client-email"
                type="email"
                className={inputClassName}
                value={form.email}
                onChange={(event) => updateForm("email", event.target.value)}
                autoComplete="email"
                spellCheck={false}
                autoCorrect="off"
              />
            </div>

            <div>
              <label htmlFor="client-edit-client-phone" className="mb-1 block text-sm font-medium">{t("pages.clients.clientPhone")}</label>
              <input id="client-edit-client-phone"
                className={inputClassName}
                value={form.phone}
                onChange={(event) => updateForm("phone", event.target.value)}
                autoComplete="tel"
                spellCheck={false}
                autoCorrect="off"
              />
            </div>

            <div>
              <label htmlFor="client-edit-identification-type" className="mb-1 block text-sm font-medium">{t("pages.clients.identificationType")}</label>
              <select id="client-edit-identification-type"
                className={inputClassName}
                value={form.identificationType}
                onChange={(event) =>
                  updateForm("identificationType", event.target.value as ClientIdentificationType | "")
                }
              >
                <option value="">{t("pages.clients.identificationTypePlaceholder")}</option>
                <option value="PhysicalId">
                  {getClientIdentificationTypeLabel("PhysicalId", locale)}
                </option>
                <option value="LegalEntityId">
                  {getClientIdentificationTypeLabel("LegalEntityId", locale)}
                </option>
              </select>
            </div>

            <div>
              <label htmlFor="client-edit-identification-number" className="mb-1 block text-sm font-medium">{t("pages.clients.identificationNumber")}</label>
              <input id="client-edit-identification-number"
                className={inputClassName}
                value={form.identificationNumber}
                onChange={(event) => updateForm("identificationNumber", event.target.value)}
                disabled={!form.identificationType}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="app-button-primary"
            >
              {isSaving ? t("pages.clients.saving") : selectedClient ? t("pages.clients.saveChanges") : t("pages.clients.createClient")}
            </button>

            <button
              type="button"
              onClick={handleNewClient}
              className="app-button-secondary"
            >
              {t("common.actions.cancel")}
            </button>

            {selectedClient ? (
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={isDeleting}
                className="app-button-danger"
              >
                {isDeleting ? t("pages.clients.deleting") : t("pages.clients.deleteClient")}
              </button>
            ) : null}
          </div>
        </section> : null}
      </div>
    </div>
  );
}
