import type { TFunction } from "i18next";

export function canEditProform(status: string): boolean {
  return ["Draft", "Rejected", "Expired", "Cancelled"].includes(status);
}

export function getProformStatusBadgeClassName(status: string | null | undefined): string {
  switch ((status ?? "").toLowerCase()) {
    case "draft":
      return "bg-slate-100 text-slate-700";
    case "sent":
      return "bg-sky-100 text-sky-700";
    case "accepted":
      return "bg-emerald-100 text-emerald-700";
    case "rejected":
      return "bg-rose-100 text-rose-700";
    case "expired":
    case "cancelled":
      return "bg-amber-100 text-amber-800";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

export function getProformStatusLabel(
  status: string | null | undefined,
  t: TFunction,
): string {
  switch ((status ?? "").toLowerCase()) {
    case "draft":
      return t("common.statuses.draft");
    case "sent":
      return t("common.statuses.sent");
    case "accepted":
      return t("common.statuses.accepted");
    case "rejected":
      return t("common.statuses.rejected");
    case "expired":
      return t("common.statuses.expired");
    case "cancelled":
      return t("common.statuses.cancelled");
    default:
      return status ?? "";
  }
}
