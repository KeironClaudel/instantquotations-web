import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/app/providers/useAuth";
import { getProforms } from "@/lib/api/proformHistoryApi";
import { toApiClientError } from "@/lib/api/apiErrors";
import { createErrorFeedback, type FeedbackState } from "@/lib/utils/feedback";
import type { ProformListItem } from "@/types/proformHistory";

const statusOptions = ["All", "Draft", "Sent", "Accepted", "Rejected", "Expired", "Cancelled"] as const;
const pageSizeOptions = [10, 20, 50] as const;
const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 400;
export const PROFORM_NUMBER_FILTER_MAX_LENGTH = 50;

type StatusFilter = (typeof statusOptions)[number];
type PageSizeOption = (typeof pageSizeOptions)[number];

function toDateInputValue(value: Date): string {
  const year = value.getFullYear();
  const month = `${value.getMonth() + 1}`.padStart(2, "0");
  const day = `${value.getDate()}`.padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function isStatusFilter(value: string | null): value is StatusFilter {
  return value !== null && statusOptions.includes(value as StatusFilter);
}

function isPageSizeOption(value: number): value is PageSizeOption {
  return pageSizeOptions.includes(value as PageSizeOption);
}

function parsePositiveInteger(value: string | null, fallback: number): number {
  const parsedValue = Number(value);

  if (!Number.isInteger(parsedValue) || parsedValue <= 0) {
    return fallback;
  }

  return parsedValue;
}

function parseDateQueryValue(value: string | null): string {
  if (!value) {
    return "";
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return "";
  }

  const parsedDate = new Date(`${value}T00:00:00`);

  if (Number.isNaN(parsedDate.getTime())) {
    return "";
  }

  return toDateInputValue(parsedDate) === value ? value : "";
}

function buildSearchParams(input: {
  clientFilter: string;
  numberFilter: string;
  statusFilter: StatusFilter;
  fromDateFilter: string;
  toDateFilter: string;
  page: number;
  pageSize: PageSizeOption;
}): URLSearchParams {
  const nextParams = new URLSearchParams();

  if (input.clientFilter) {
    nextParams.set("client", input.clientFilter);
  }

  const number = normalizeNumberFilter(input.numberFilter);
  if (number) nextParams.set("number", number);

  if (input.statusFilter !== "All") {
    nextParams.set("status", input.statusFilter);
  }

  if (input.fromDateFilter) {
    nextParams.set("from", input.fromDateFilter);
  }

  if (input.toDateFilter) {
    nextParams.set("to", input.toDateFilter);
  }

  if (input.page !== DEFAULT_PAGE) {
    nextParams.set("page", String(input.page));
  }

  if (input.pageSize !== DEFAULT_PAGE_SIZE) {
    nextParams.set("pageSize", String(input.pageSize));
  }

  return nextParams;
}

function normalizeNumberFilter(value: string) {
  return value.trim().slice(0, PROFORM_NUMBER_FILTER_MAX_LENGTH);
}

export function useProformsListPage() {
  const { t } = useTranslation();
  const { companySettings } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = searchParams.get("client") ?? "";
  const queryNumber = normalizeNumberFilter(searchParams.get("number") ?? "");
  const queryStatus = searchParams.get("status");
  const statusFilter = isStatusFilter(queryStatus) ? queryStatus : "All";
  const fromDateFilter = parseDateQueryValue(searchParams.get("from"));
  const toDateFilter = parseDateQueryValue(searchParams.get("to"));
  const page = parsePositiveInteger(searchParams.get("page"), DEFAULT_PAGE);
  const queryPageSize = parsePositiveInteger(searchParams.get("pageSize"), DEFAULT_PAGE_SIZE);
  const pageSize = isPageSizeOption(queryPageSize) ? queryPageSize : DEFAULT_PAGE_SIZE;
  const [proforms, setProforms] = useState<ProformListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadedAtLeastOnce, setHasLoadedAtLeastOnce] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [searchDraft, setSearchDraft] = useState(() => ({
    queryClient, queryNumber, clientFilter: queryClient, numberFilter: queryNumber,
  }));
  if (searchDraft.queryClient !== queryClient || searchDraft.queryNumber !== queryNumber) {
    setSearchDraft({ queryClient, queryNumber, clientFilter: queryClient, numberFilter: queryNumber });
  }
  const { clientFilter, numberFilter } = searchDraft;
  const normalizedNumber = normalizeNumberFilter(numberFilter);
  const [totalCount, setTotalCount] = useState(0);
  const [reloadVersion, setReloadVersion] = useState(0);
  const latestRequestRef = useRef(0);

  const requestFilters = useMemo(
    () => ({
      clientName: queryClient.trim() || undefined,
      number: queryNumber || undefined,
      fromDate: fromDateFilter || undefined,
      page,
      pageSize,
      status: statusFilter === "All" ? undefined : statusFilter,
      toDate: toDateFilter || undefined,
    }),
    [queryClient, queryNumber, fromDateFilter, page, pageSize, statusFilter, toDateFilter],
  );

  function updateQuery(changes: Partial<Parameters<typeof buildSearchParams>[0]>) {
    const next = buildSearchParams({
      clientFilter, numberFilter, statusFilter, fromDateFilter, toDateFilter, page, pageSize, ...changes,
    });
    setSearchParams(next, { replace: true, preventScrollReset: true });
  }

  const commitSearch = useEffectEvent((client: string, number: string) => {
    updateQuery({ clientFilter: client, numberFilter: number, page: DEFAULT_PAGE });
  });

  useEffect(() => {
    if (clientFilter === queryClient && normalizedNumber === queryNumber) return;
    const timer = window.setTimeout(() => commitSearch(clientFilter, normalizedNumber), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [clientFilter, normalizedNumber, queryClient, queryNumber]);

  const correctPage = useEffectEvent((requestedPage: number, lastPage: number) => {
    if (page !== requestedPage || page <= lastPage) return;
    if (clientFilter !== queryClient || normalizedNumber !== queryNumber) return;
    updateQuery({ clientFilter: queryClient, numberFilter: queryNumber, page: lastPage });
  });

  useEffect(() => {
    const abortController = new AbortController();
    const requestId = latestRequestRef.current + 1;
    latestRequestRef.current = requestId;

    async function loadProforms() {
      try {
        setIsLoading(true);
        setFeedback(null);

        const data = await getProforms(requestFilters, { signal: abortController.signal });

        if (latestRequestRef.current === requestId) {
          setProforms(data.items);
          const count = data.totalCount ?? data.items.length;
          setTotalCount(count);
          const lastPage = Math.max(1, Math.ceil(count / requestFilters.pageSize));
          correctPage(requestFilters.page, lastPage);
          setHasLoadedAtLeastOnce(true);
        }
      } catch (error) {
        const apiError = toApiClientError(error);

        if (apiError.kind === "canceled" || abortController.signal.aborted) {
          return;
        }

        if (latestRequestRef.current === requestId) {
          setFeedback(createErrorFeedback(t("pages.proformsList.issueLoadFailed")));
        }
      } finally {
        if (latestRequestRef.current === requestId) {
          setIsLoading(false);
        }
      }
    }

    void loadProforms();

    return () => {
      abortController.abort();
    };
  }, [reloadVersion, requestFilters, t]);

  const hasActiveFilters =
    clientFilter.trim().length > 0 ||
    normalizedNumber.length > 0 ||
    statusFilter !== "All" ||
    fromDateFilter.length > 0 ||
    toDateFilter.length > 0;

  function clearFilters() {
    setSearchDraft({ queryClient, queryNumber, clientFilter: "", numberFilter: "" });
    updateQuery({ clientFilter: "", numberFilter: "", statusFilter: "All", fromDateFilter: "", toDateFilter: "", page: DEFAULT_PAGE });
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startItem = totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endItem = totalCount === 0 ? 0 : Math.min(currentPage * pageSize, totalCount);

  function updatePageSize(nextPageSize: PageSizeOption) {
    updateQuery({ pageSize: nextPageSize, page: DEFAULT_PAGE });
  }

  function goToPreviousPage() {
    updateQuery({ page: Math.max(DEFAULT_PAGE, page - 1) });
  }

  function goToNextPage() {
    updateQuery({ page: Math.min(totalPages, page + 1) });
  }

  function retryLoad() {
    setReloadVersion(current => current + 1);
  }

  function updateClientFilter(nextValue: string) {
    setSearchDraft(current => ({ ...current, clientFilter: nextValue }));
  }

  function updateNumberFilter(nextValue: string) {
    setSearchDraft(current => ({ ...current, numberFilter: nextValue }));
  }

  function updateStatusFilter(nextValue: StatusFilter) {
    updateQuery({ statusFilter: nextValue, page: DEFAULT_PAGE });
  }

  function updateFromDateFilter(nextValue: string) {
    updateQuery({ fromDateFilter: nextValue, page: DEFAULT_PAGE });
  }

  function updateToDateFilter(nextValue: string) {
    updateQuery({ toDateFilter: nextValue, page: DEFAULT_PAGE });
  }

  return {
    clearFilters,
    clientFilter,
    currentPage,
    companySettings,
    endItem,
    feedback,
    filteredProforms: proforms,
    fromDateFilter,
    goToNextPage,
    goToPreviousPage,
    hasActiveFilters,
    hasLoadedAtLeastOnce,
    isLoading,
    isOnFirstPage: currentPage <= 1,
    isOnLastPage: currentPage >= totalPages,
    isRefreshingResults: isLoading && hasLoadedAtLeastOnce,
    numberFilter,
    proforms,
    pageSize,
    pageSizeOptions,
    retryLoad,
    setClientFilter: updateClientFilter,
    setFromDateFilter: updateFromDateFilter,
    setNumberFilter: updateNumberFilter,
    setPageSize: updatePageSize,
    setStatusFilter: updateStatusFilter,
    setToDateFilter: updateToDateFilter,
    startItem,
    statusFilter,
    statusOptions,
    toDateFilter,
    todayDateValue: new Date().toISOString().slice(0, 10),
    totalCount,
    totalPages,
  };
}
