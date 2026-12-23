import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { getProforms } from "@/lib/api/proformHistoryApi";
import { getClients } from "@/lib/api/clientApi";
import { getProformStatusBadgeClassName, getProformStatusLabel } from "@/lib/utils/proformStatus";
import { Skeleton, SkeletonRows } from "@/components/ui/Skeleton";
import { DashboardMonthPicker } from "@/components/ui/DashboardMonthPicker";
import { LocalDrafts } from "@/components/pwa/LocalDrafts";
import { Icon } from "@/components/ui/Icon";
import type { ProformListItem } from "@/types/proformHistory";

const statuses = ["Draft", "Sent", "Accepted", "Rejected", "Expired", "Cancelled"] as const;
const ranges = [[1, 7], [8, 14], [15, 21], [22, 31]] as const;
const pageSize = 50;

function getMonth(first: Date, today: Date) {
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  const end = last < today ? last : today;
  return { first, last, fromDate: first.toISOString().slice(0, 10), toDate: end.toISOString().slice(0, 10) };
}

async function getMonthQuotes(fromDate: string, toDate: string, signal: AbortSignal) {
  const items = new Map<string, ProformListItem>();
  for (let page = 1; ; page += 1) {
    const result = await getProforms({ page, pageSize, fromDate, toDate }, { signal });
    const previousSize = items.size;
    for (const item of result.items) items.set(item.id, item);

    if (result.totalCount !== undefined) {
      if (items.size >= result.totalCount) return [...items.values()];
    } else if (result.items.length < (result.pageSize || pageSize)) {
      return [...items.values()];
    }
    if (items.size === previousSize) throw new Error("Repeated quotation page");
  }
}

function formatMoney(amount: number, currency: string, locale: string) {
  const rounded = Math.round(amount * 100) / 100;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency === "Dollars" ? "USD" : "CRC",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rounded).replace(/^(₡|\$)(?=\d)/, "$1\u00a0");
}

type Overview = { recent: ProformListItem[]; total?: number; drafts?: number; clients: number };
type MonthData = { quotes: ProformListItem[] } | { failed: true };

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const es = i18n.resolvedLanguage?.startsWith("es");
  const locale = es ? "es-CR" : "en-US";
  const [today] = useState(() => new Date());
  const [period, setPeriod] = useState(() => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)));
  const month = getMonth(period, today);
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<{ from: string; data: MonthData } | null>(null);
  const monthly = result?.from === month.fromDate ? result.data : null;
  const [currency, setCurrency] = useState<"Colones" | "Dollars">("Colones");

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([getProforms({ page: 1, pageSize: 5 }, { signal }), getProforms({
      page: 1, pageSize: 1, status: "Draft",
    }, { signal }), getClients()])
      .then(([recent, drafts, clients]) => {
        if (!signal.aborted) setData({ recent: recent.items, total: recent.totalCount, drafts: drafts.totalCount, clients: clients.length });
      })
      .catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getMonthQuotes(month.fromDate, month.toDate, signal)
      .then(quotes => { if (!signal.aborted) setResult({ from: month.fromDate, data: { quotes } }); })
      .catch(() => { if (!signal.aborted) setResult({ from: month.fromDate, data: { failed: true } }); });
    return () => controller.abort();
  }, [month.fromDate, month.toDate]);

  const stats = [
    { label: es ? "Cotizaciones" : "Quotations", value: data?.total, icon: "document" as const, to: "/app/proforms" },
    { label: es ? "Borradores" : "Drafts", value: data?.drafts, icon: "clock" as const, to: "/app/proforms?status=Draft" },
    { label: es ? "Clientes registrados" : "Registered clients", value: data?.clients, icon: "clients" as const, to: "/app/clients" },
  ];
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(month.first);
  const quoteData = monthly && "quotes" in monthly ? monthly.quotes : null;
  const acceptedQuotes = quoteData?.filter(quote =>
    quote.currency === currency && quote.status?.toLowerCase() === "accepted"
  ) ?? [];
  const monthTotal = acceptedQuotes.reduce((sum, quote) => sum + quote.total, 0);
  const days = month.last.getUTCDate();
  const chart = ranges.map(([first, end]) => ({
    range: first + "–" + Math.min(end, days),
    total: acceptedQuotes.filter(quote => {
      const day = new Date(quote.issuedAtUtc).getUTCDate();
      return day >= first && day <= end;
    }).reduce((sum, quote) => sum + quote.total, 0),
  }));
  const peak = Math.max(...chart.map(entry => entry.total), 0);
  const statusCounts = statuses.map(status => ({
    status, count: quoteData?.filter(quote => quote.status?.toLowerCase() === status.toLowerCase()).length ?? 0,
  }));

  return (
    <div className="dashboard-page">
      <div className="dashboard-heading">
        <div><h1 className="app-page-title">{es ? "Resumen" : "Overview"}</h1>
          <p className="app-page-copy">{es ? "Consulta el estado de tus cotizaciones y retoma tus borradores." : "Check quotation statuses and pick up your drafts."}</p></div>
        <Link to="/app/proforms/new" className="app-button-primary"><Icon name="plus" />{t("components.appShell.newProform")}</Link>
      </div>
      <LocalDrafts />
      <section className="dashboard-month" aria-labelledby="dashboard-month-title" aria-busy={!monthly}>
        <div className="dashboard-month-copy">
          <h2 id="dashboard-month-title">{es ? "Monto total aceptado" : "Total accepted amount"}</h2>
          <strong className="dashboard-month-value">{quoteData ? formatMoney(monthTotal, currency, locale) : "—"}</strong>
          <div className="dashboard-month-meta">
            <DashboardMonthPicker month={period} today={today} locale={locale} label={monthLabel} onChange={setPeriod} />
            <div className="dashboard-currency" role="group" aria-label={es ? "Moneda del resumen" : "Overview currency"}>
              {(["Colones", "Dollars"] as const).map(unit => (
                <button type="button" key={unit} aria-pressed={currency === unit} onClick={() => setCurrency(unit)}>
                  {unit === "Colones" ? "CRC" : "USD"}
                </button>
              ))}
            </div>
          </div>
        </div>
        {quoteData ? (
          <figure className="dashboard-chart">
            <figcaption>{es ? "Monto aceptado por fecha de emisión (UTC)" : "Accepted amount by issue date (UTC)"}</figcaption>
            <div className="dashboard-chart-bars">
              {chart.map(entry => (
                <div className="dashboard-chart-point" key={entry.range} title={formatMoney(entry.total, currency, locale)}>
                  <span className={entry.total === peak && peak > 0 ? "is-peak" : undefined} style={{ height: (peak ? entry.total / peak * 90 : 0) + "%" }} aria-hidden="true" />
                  <small>{entry.range}<span className="sr-only">, {formatMoney(entry.total, currency, locale)}</span></small>
                </div>
              ))}
            </div>
          </figure>
        ) : <p className="dashboard-month-message" role="status">{monthly ? (es ? "El resumen del mes no está disponible." : "The monthly summary is unavailable.") : (es ? "Cargando el resumen del mes…" : "Loading the monthly summary…")}</p>}
      </section>

      <div className="dashboard-stats" aria-busy={!data && !failed}>
        {stats.map(stat => (
          <Link key={stat.to} to={stat.to} className="dashboard-stat app-card">
            <span className="stat-icon"><Icon name={stat.icon} /></span>
            <div>{!data && !failed ? <Skeleton width={38} height={25} /> : <strong>{stat.value ?? "—"}</strong>}<span>{stat.label}</span></div>
            <Icon name="arrow" />
          </Link>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="app-card recent-card">
          <div className="recent-heading"><h2 className="app-section-heading">{es ? "Cotizaciones recientes" : "Recent quotations"}</h2><Link to="/app/proforms">{es ? "Ver todas" : "View all"}<Icon name="arrow" /></Link></div>
          {failed ? <p className="dashboard-empty" role="alert">{es ? "No se pudo cargar el resumen." : "Unable to load the overview."}</p> :
            !data ? <SkeletonRows count={5} /> :
              data.recent.length === 0 ? <div className="dashboard-empty"><Icon name="document" /><p>{es ? "Tus cotizaciones aparecerán aquí." : "Your quotations will appear here."}</p></div> :
                <div className="dashboard-recent">
                  <div className="dashboard-recent-head" aria-hidden="true">
                    <span>{es ? "Cotización" : "Quotation"}</span><span>{es ? "Fecha" : "Date"}</span>
                    <span>{es ? "Estado" : "Status"}</span><span>Total</span>
                  </div>
                  <ul className="dashboard-recent-list">
                    {data.recent.map(item => (
                      <li key={item.id}><Link className="recent-row" to={"/app/proforms/" + item.id}>
                        <span className="recent-document"><Icon name="document" /></span>
                        <span className="recent-name"><strong>{item.clientName}</strong><small>{item.number}</small></span>
                        <time className="recent-date" dateTime={item.issuedAtUtc}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(item.issuedAtUtc))}</time>
                        <span className={"status-pill " + getProformStatusBadgeClassName(item.status)}><i />{getProformStatusLabel(item.status, t)}</span>
                        <strong className="recent-amount">{formatMoney(item.total, item.currency, locale)}</strong>
                        <Icon name="arrow" />
                      </Link></li>
                    ))}
                  </ul>
                </div>}
        </section>
        <section className="app-card dashboard-status">
          <h2 className="app-section-heading">{es ? "Por estado" : "By status"}</h2><p>{monthLabel}</p>
          {quoteData ? <>
            <div className="dashboard-status-bar" aria-hidden="true">
              {statusCounts.filter(item => item.count > 0).map(({ count, status }) =>
                <span key={status} data-status={status} style={{ flex: count }} />)}
            </div>
            <ul>{statusCounts.map(({ status, count }) => (
              <li key={status}><Link to={"/app/proforms?" + new URLSearchParams({
                status, from: month.fromDate, to: month.toDate,
              }).toString()}>
                <i data-status={status} aria-hidden="true" /><span>{getProformStatusLabel(status, t)}</span><strong>{count}</strong>
              </Link></li>
            ))}</ul>
          </> : <p className="dashboard-status-note">{monthly ? (es ? "Datos no disponibles" : "Data unavailable") : (es ? "Cargando…" : "Loading…")}</p>}
        </section>
      </div>
    </div>
  );
}
