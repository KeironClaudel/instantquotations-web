import { Skeleton } from "@/components/ui/Skeleton";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { formatMoneyAmount } from "@/lib/utils/numberFormat";
import { getProformCurrencySymbol } from "@/lib/utils/proformCurrency";
import { getProformStatusBadgeClassName, getProformStatusLabel } from "@/lib/utils/proformStatus";
import { PROFORM_NUMBER_FILTER_MAX_LENGTH, useProformsListPage } from "@/hooks/pages/proforms/useProformsListPage";

function formatDate(value: string, locale: string): string {
  const date = new Date(value);

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatPercent(value: number | null | undefined): string {
  return `${value ?? 0}%`;
}

function ProformsListSkeleton() {
  const { t } = useTranslation();
  return <div className="space-y-4">
    <span className="sr-only" role="status">{t("pages.proformsList.loading")}</span>
    <div className="skeleton-quotation-list" aria-hidden="true" aria-busy="true">
      {[0, 1, 2, 3, 4].map(key => <div key={key} className="app-card skeleton-quotation-row">
        <div className="skeleton-stack"><Skeleton width="70%" height={20} /><Skeleton width="90%" height={12} /><Skeleton width="55%" height={12} /></div>
        <Skeleton width={95} height={24} />
      </div>)}
    </div>
  </div>;
}

export function ProformsListPage() {
  const { i18n, t } = useTranslation();
  const {
    clearFilters,
    clientFilter,
    companySettings,
    endItem,
    feedback,
    filteredProforms,
    fromDateFilter,
    goToNextPage,
    goToPreviousPage,
    hasActiveFilters,
    hasLoadedAtLeastOnce,
    isLoading,
    isOnFirstPage,
    isOnLastPage,
    isRefreshingResults,
    numberFilter,
    proforms,
    pageSize,
    pageSizeOptions,
    retryLoad,
    setClientFilter,
    setFromDateFilter,
    setNumberFilter,
    setPageSize,
    setStatusFilter,
    setToDateFilter,
    startItem,
    statusFilter,
    statusOptions,
    toDateFilter,
    todayDateValue,
    totalCount,
  } = useProformsListPage();

  return (
    <div className="mx-auto max-w-6xl px-1 sm:px-0">
      <div className="app-page-head">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeader title={t("pages.proformsList.title")} description={t("pages.proformsList.description")} />

          <Link to="/app/proforms/new" className="app-button-primary">
            {t("pages.dashboard.createNewProform")}
          </Link>
        </div>
      </div>

      <details className="app-card quotation-filters mb-6">
        <summary className="filters-toggle">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          <span>{t("pages.proformsList.filterTitle")}</span>
          {hasActiveFilters ? <span className="filters-active-dot" aria-label={i18n.resolvedLanguage?.startsWith("es") ? "Filtros activos" : "Active filters"} /> : null}
          <span className="filters-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="app-section-heading">{t("pages.proformsList.filterTitle")}</h2>
              <p className="app-section-copy">{t("pages.proformsList.filterDescription")}</p>
            </div>

            <button
              type="button"
              onClick={clearFilters}
              disabled={!hasActiveFilters}
              className="app-button-secondary"
            >
              {t("common.actions.clearFilters")}
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-6 xl:grid-cols-5">
            <div className="min-w-0 md:col-span-3 xl:col-span-1">
              <label htmlFor="filter-client" className="app-label">{t("pages.proformsList.clientName")}</label>
              <input
                type="text"
                id="filter-client"
                value={clientFilter}
                onChange={(event) => setClientFilter(event.target.value)}
                placeholder={t("pages.proformsList.searchByClient")}
                className="app-input"
              />
            </div>

            <div className="min-w-0 md:col-span-3 xl:col-span-1">
              <label htmlFor="filter-number" className="app-label">{t("pages.proformsList.quotationNumber")}</label>
              <input
                type="text"
                id="filter-number"
                value={numberFilter}
                onChange={event => setNumberFilter(event.target.value)}
                maxLength={PROFORM_NUMBER_FILTER_MAX_LENGTH}
                autoComplete="off"
                spellCheck={false}
                placeholder={t("pages.proformsList.searchByNumber")}
                className="app-input"
              />
            </div>

            <div className="min-w-0 md:col-span-2 xl:col-span-1">
              <label htmlFor="filter-status" className="app-label">{t("common.labels.status")}</label>
              <select
                id="filter-status"
                  value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as (typeof statusOptions)[number])
                }
                className="app-input"
              >
                {statusOptions.map((status) => (
                  <option key={status} value={status}>
                    {status === "All" ? (i18n.resolvedLanguage?.startsWith("es") ? "Todos los estados" : "All statuses") : getProformStatusLabel(status, t)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid min-w-0 gap-4 sm:grid-cols-2 md:col-span-4 xl:col-span-2">
              <div>
                <label htmlFor="filter-from" className="app-label">{t("pages.proformsList.from")}</label>
                <input
                  type="date"
                  id="filter-from"
                  value={fromDateFilter}
                  max={toDateFilter || undefined}
                  onChange={(event) => setFromDateFilter(event.target.value)}
                  className="app-input"
                />
              </div>

              <div>
                <label htmlFor="filter-to" className="app-label">{t("pages.proformsList.to")}</label>
                <input
                  type="date"
                  id="filter-to"
                  value={toDateFilter}
                  min={fromDateFilter || undefined}
                  max={todayDateValue}
                  onChange={(event) => setToDateFilter(event.target.value)}
                  className="app-input"
                />
              </div>
            </div>
          </div>

          <div className="filter-page-size">
              <label className="flex items-center gap-2 text-sm text-[var(--ip-text-soft)]">
                <span>{t("pages.proformsList.perPage")}</span>
                <select
                  value={pageSize}
                  onChange={(event) =>
                    setPageSize(Number(event.target.value) as (typeof pageSizeOptions)[number])
                  }
                  className="app-input min-h-0 py-2"
                >
                  {pageSizeOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
          </div>
          {isRefreshingResults ? <span className="app-chip" role="status">{t("pages.proformsList.loading")}</span> : null}
        </div>
      </details>

      {feedback ? (
        <section className="app-card mb-6 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="app-feedback-error">{feedback.message}</div>
            <button type="button" onClick={retryLoad} className="app-button-secondary">
              {t("common.actions.retryNow")}
            </button>
          </div>
        </section>
      ) : null}

      {!hasLoadedAtLeastOnce && isLoading ? (
        <ProformsListSkeleton />
      ) : !hasLoadedAtLeastOnce && feedback ? (
        null
      ) : !hasActiveFilters && proforms.length === 0 ? (
        <EmptyState
          title={t("pages.proformsList.noProformsTitle")}
          description={t("pages.proformsList.noProformsDescription")}
          action={
            <Link to="/app/proforms/new" className="app-button-primary">
              {t("common.actions.createFirst")}
            </Link>
          }
        />
      ) : filteredProforms.length === 0 ? (
        <EmptyState
          title={t("pages.proformsList.noMatchesTitle")}
          description={t("pages.proformsList.noMatchesDescription")}
          action={
            <button type="button" onClick={clearFilters} className="app-button-primary">
              {t("common.actions.resetFilters")}
            </button>
          }
        />
      ) : (
        <div className={`space-y-4 transition-opacity ${isRefreshingResults ? "opacity-70" : "opacity-100"}`}>
          {filteredProforms.map((proform) => {
            const currencySymbol = getProformCurrencySymbol(proform.currency);

            return (
              <Link
                key={proform.id}
                to={`/app/proforms/${proform.id}`}
                className="quotation-list-card app-card block p-5 transition hover:-translate-y-0.5 hover:shadow-[0_24px_48px_rgba(23,59,122,0.16)] sm:p-6"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="app-kicker">{t("pages.proformsList.title")}</div>

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-semibold tracking-tight text-[var(--ip-text)]">
                        {proform.number}
                      </h2>

                      <span
                        className={`rounded-full px-3 py-1 text-xs font-medium ${getProformStatusBadgeClassName(proform.status)}`}
                      >
                        {getProformStatusLabel(proform.status, t)}
                      </span>

                      <span className="app-chip">
                        {formatDate(
                          proform.issuedAtUtc,
                          i18n.resolvedLanguage?.startsWith("es") ? "es-CR" : "en-US",
                        )}
                      </span>
                    </div>

                    <div className="mt-3 text-sm text-[var(--ip-text-soft)]">
                      {t("pages.proformsList.clientPrefix")}{" "}
                      <span className="font-medium text-[var(--ip-text)]">
                        {proform.clientName}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm text-[var(--ip-text-soft)]">
                      <span>{proform.clientEmail || t("common.defaults.noEmail")}</span>
                      <span>{proform.clientPhone || t("common.defaults.noPhone")}</span>
                    </div>
                  </div>

                  <div className="quotation-list-totals app-card-inset grid min-w-[220px] gap-2 p-4 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--ip-text-soft)]">
                        {t("common.finance.subtotal")}
                      </span>
                      <span className="font-medium text-[var(--ip-text)]">
                        {currencySymbol}
                        {formatMoneyAmount(proform.subtotal)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[var(--ip-text-soft)]">
                        {companySettings?.taxLabel ?? t("common.defaults.taxLabel")} (
                        {formatPercent(proform.taxPercentage)})
                      </span>
                      <span className="font-medium text-[var(--ip-text)]">
                        {currencySymbol}
                        {formatMoneyAmount(proform.taxAmount)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between border-t border-[var(--ip-border)] pt-2 text-base font-semibold text-[var(--ip-text)]">
                      <span>{t("common.finance.total")}</span>
                      <span>
                        {currencySymbol}
                        {formatMoneyAmount(proform.total)}
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {hasLoadedAtLeastOnce ? (
        <nav className="quotation-pagination" aria-label={i18n.resolvedLanguage?.startsWith("es") ? "Paginación de cotizaciones" : "Quotation pagination"}>
          <button type="button" onClick={goToPreviousPage} disabled={isOnFirstPage || isRefreshingResults} className="app-button-secondary">{t("pages.proformsList.previous")}</button>
          <p aria-live="polite">{t("pages.proformsList.paginationSummary", { start: startItem, end: endItem, total: totalCount })}</p>
          <button type="button" onClick={goToNextPage} disabled={isOnLastPage || isRefreshingResults} className="app-button-secondary">{t("pages.proformsList.next")}</button>
        </nav>
      ) : null}
    </div>
  );
}
