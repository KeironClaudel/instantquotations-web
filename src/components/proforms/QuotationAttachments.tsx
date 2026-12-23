import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiClient } from "@/lib/api/apiClient";
import { PlanSizeError, prepareImage } from "@/lib/utils/prepareImage";
import { AttachmentProgressBar } from "./AttachmentProgressBar";
import type { AttachmentDraft, AttachmentProgress, QuotationAttachment } from "@/types/quotationAttachment";

function StoredImage({ quoteId, id, title }: { quoteId: string; id: string; title: string }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string | null>();
  useEffect(() => {
    const controller = new AbortController();
    let src: string | undefined;
    void apiClient.get<Blob>("/api/Proforms/" + quoteId + "/attachments/" + id, {
      responseType: "blob", signal: controller.signal,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      src = URL.createObjectURL(data);
      setUrl(src);
    }).catch(() => { if (!controller.signal.aborted) setUrl(null); });
    return () => {
      controller.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [quoteId, id]);
  return url ? <img className="max-h-80 w-full rounded-xl object-contain" src={url} alt={title} />
    : <p className="app-helper">{t(url === null ? "pages.photos.unavailable" : "pages.photos.loading")}</p>;
}

const maxBytes = 25 * 1024 * 1024;
const maxImages = 20;
const maxSections = 10;

function groupImages<T extends AttachmentDraft | QuotationAttachment>(images: T[]) {
  const groups = new Map<string, T[]>();
  for (const image of images) {
    // One section per image for quotations and encrypted drafts made before grouping.
    const id = image.sectionId ?? image.id ?? ("key" in image ? image.key : "");
    const group = groups.get(id);
    if (group) group.push(image);
    else groups.set(id, [image]);
  }
  return [...groups.entries()].map(([id, rows]) => ({ id, rows, first: rows[0]! }));
}

export function AttachmentGallery({ quoteId, images }: { quoteId: string; images: QuotationAttachment[] }) {
  const { t } = useTranslation();
  if (!images.length) return <p className="app-card p-5">{t("pages.photos.empty")}</p>;
  return (
    <div className="grid min-w-0 gap-4">
      {groupImages(images).map(({ id, first, rows }, index) => (
        <section className="app-card min-w-0 space-y-3 p-5 [overflow-wrap:anywhere]" key={id}>
          <h3 className="app-section-heading">{index + 1}. {first.title}</h3>
          {first.description && <p className="app-section-copy whitespace-pre-wrap">{first.description}</p>}
          {first.keepOriginalResolution && <p className="app-helper">{t("pages.photos.plan")}</p>}
          <div className={"grid gap-5" + (!first.keepOriginalResolution && rows.length > 1 ? " md:grid-cols-2" : "")}>
            {rows.map((row, i) => <StoredImage key={row.id} quoteId={quoteId} id={row.id} title={first.title + " · " + (i + 1)} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

type Props = {
  quoteId?: string;
  existing?: QuotationAttachment[];
  images: AttachmentDraft[];
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onChange: (update: (items: AttachmentDraft[]) => AttachmentDraft[]) => void;
};

function move<T>(list: T[], index: number, step: number) {
  const result = list.slice();
  const [item] = result.splice(index, 1);
  if (item) result.splice(index + step, 0, item);
  return result;
}

function OrderButtons({ index, count, busy, section, onMove }: {
  index: number; count: number; busy: boolean; section?: boolean; onMove: (step: number) => void;
}) {
  const { t } = useTranslation();
  if (count < 2) return null;
  return <>
    <button type="button" className="app-button-secondary" disabled={!index || busy}
      aria-label={t(section ? "pages.photos.sectionUp" : "pages.photos.up")} onClick={() => onMove(-1)}>↑</button>
    <button type="button" className="app-button-secondary" disabled={index + 1 >= count || busy}
      aria-label={t(section ? "pages.photos.sectionDown" : "pages.photos.down")} onClick={() => onMove(1)}>↓</button>
  </>;
}

function hasFile(item: AttachmentDraft) { return !!(item.id || item.image); }

export function AttachmentEditor({ quoteId, existing, images, busy, setBusy, onChange }: Props) {
  const { t } = useTranslation();
  const [preparing, setPreparing] = useState<AttachmentProgress & { section: string; position: number; count: number }>();
  const [failed, setFailed] = useState<{ section: string; message: string }>();
  const locked = existing?.length ?? 0;
  const lockedSections = groupImages(existing ?? []).length;
  const groups = groupImages(images.slice(locked));
  const count = images.filter(hasFile).length;
  const total = images.reduce((sum, item) => sum + item.sizeBytes, 0);

  function update(id: string, edit: (rows: AttachmentDraft[]) => AttachmentDraft[]) {
    onChange(current => [...current.slice(0, locked), ...groupImages(current.slice(locked))
      .flatMap(group => group.id === id ? edit(group.rows) : group.rows)]);
  }
  function addSection() {
    const key = crypto.randomUUID();
    onChange(current => [...current, { key, sectionId: key, title: "", description: "", sizeBytes: 0 }]);
  }
  function removeImage(id: string, key: string) {
    setFailed(undefined);
    const placeholder = crypto.randomUUID();
    update(id, rows => rows.length > 1 ? rows.filter(row => row.key !== key) : [{
      key: placeholder, sectionId: id, title: rows[0]!.title, description: rows[0]!.description,
      keepOriginalResolution: rows[0]!.keepOriginalResolution, sizeBytes: 0,
    }]);
  }
  async function select(section: string, files: File[], original: boolean, replace?: AttachmentDraft) {
    if (busy || !files.length) return;
    if (count + files.length - (replace ? 1 : 0) > maxImages) {
      setFailed({ section, message: "limit" });
      return;
    }
    setBusy(true);
    setFailed(undefined);
    try {
      let bytes = total - (replace?.sizeBytes ?? 0);
      const prepared: (Awaited<ReturnType<typeof prepareImage>> & { key: string })[] = [];
      for (const [i, file] of files.entries()) {
        const status = { section, position: i + 1, count: files.length };
        setPreparing({ ...status, stage: "analyzing", percent: 0 });
        const result = await prepareImage(file, (stage, percent) =>
          setPreparing({ ...status, stage, percent }), original);
        bytes += result.sizeBytes;
        if (bytes > maxBytes) {
          setFailed({ section, message: "limit" });
          return;
        }
        prepared.push({ ...result, key: crypto.randomUUID() });
      }
      update(section, rows => {
        if (replace) return rows.map(row => row.key === replace.key
          ? { ...row, ...prepared[0], key: row.key } : row);
        const { title, description } = rows[0]!;
        return [...rows.filter(hasFile), ...prepared.map(item => ({
          ...item, sectionId: section, title, description, keepOriginalResolution: original,
        }))];
      });
    } catch (error) {
      setFailed({ section, message: error instanceof PlanSizeError ? "planSize" : "invalid" });
    } finally {
      setPreparing(undefined);
      setBusy(false);
    }
  }
  function picker(section: string, original: boolean, replace?: AttachmentDraft) {
    return <label className="app-button-secondary relative overflow-hidden focus-within:ring-2">
      {t(replace ? "pages.photos.replace" : "pages.photos.select")}
      <input className="absolute inset-0 w-full cursor-pointer opacity-0" type="file" disabled={busy}
        accept="image/png,image/jpeg,image/webp" multiple={!replace} onChange={event => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void select(section, files, original, replace);
        }} />
    </label>;
  }
  return (
    <section className="app-card min-w-0 space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="app-section-heading">{t("pages.photos.heading")}</h2>
        <span className="app-helper tabular-nums">{count}/{maxImages} · {(total / 1048576).toFixed(2)} / 25 MiB</span>
      </div>
      {!!images.length && <div className="h-1.5 overflow-hidden rounded-full bg-[var(--ip-border)]">
        <div className="h-full rounded-full bg-[var(--ip-primary)]" style={{ width: (100 * total / maxBytes) + "%" }} />
      </div>}
      <p className="app-section-copy">{t("pages.photos.help")}</p>
      {quoteId && existing && locked > 0 && <>
        <p className="app-helper">{t("pages.photos.append")}</p>
        <AttachmentGallery quoteId={quoteId} images={existing} />
      </>}
      {groups.map(({ id, first, rows }, index) => {
        const original = !!first.keepOriginalResolution;
        const photos = rows.filter(hasFile);
        const patch = (changes: Partial<AttachmentDraft>) => update(id, list =>
          list.map(item => ({ ...item, sectionId: id, ...changes })));
        return (
          <details open key={id} data-attachment className="app-card-inset min-w-0 p-4">
            <summary className="cursor-pointer font-semibold [overflow-wrap:anywhere]">
              {t("pages.photos.page", { index: lockedSections + index + 1 })}
              {first.title && " · " + first.title} ({photos.length})
            </summary>
            <div className="mt-3 grid min-w-0 gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <OrderButtons section index={index} count={groups.length} busy={busy}
                  onMove={step => onChange(current => [...current.slice(0, locked),
                    ...move(groupImages(current.slice(locked)), index, step).flatMap(group => group.rows)])} />
                <button type="button" className="quotation-editor-remove ml-auto text-sm font-semibold" disabled={busy}
                  onClick={() => update(id, () => [])}>{t("pages.photos.removeSection")}</button>
              </div>
              <label className="app-label block">
                {t("pages.photos.title")}
                <input type="text" className="app-input mt-1" maxLength={150} required value={first.title}
                  onChange={event => patch({ title: event.target.value })} />
              </label>
              <label className="app-label block">
                {t("pages.photos.description")}
                <textarea className="app-textarea mt-1 min-h-24" maxLength={1500} value={first.description}
                  onChange={event => patch({ description: event.target.value })} />
              </label>
              <div>
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" className="size-4 shrink-0 accent-[var(--ip-primary)]" checked={original}
                    aria-describedby={"plan-orientation-" + id}
                    disabled={busy || !!photos.length} onChange={event => patch({ keepOriginalResolution: event.target.checked })} />
                  {t("pages.photos.original")}
                </label>
                <p id={"plan-orientation-" + id} className="app-helper mt-1">{t("pages.photos.orientation")}</p>
                <p className="app-helper mt-1">{t(original ? "pages.photos.plan" : "pages.photos.auto")}</p>
                {!!photos.length && <p className="app-helper">{t("pages.photos.locked")}</p>}
              </div>
              <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                {photos.map((photo, i) => (
                  <div className="grid min-w-0 content-start gap-2 rounded-xl border border-[var(--ip-border)] p-3" key={photo.key}>
                    {photo.image ? <img className="h-40 w-full rounded-lg object-contain" src={photo.image} alt={first.title} />
                      : quoteId && photo.id && <StoredImage quoteId={quoteId} id={photo.id} title={first.title} />}
                    <p className="app-helper">#{i + 1} · {photo.originalBytes && !original && Math.ceil(photo.originalBytes / 1024) + " KiB → "}
                      {Math.ceil(photo.sizeBytes / 1024)} KiB</p>
                    {picker(id, original, photo)}
                    <div className="flex flex-wrap items-center gap-2">
                      <OrderButtons index={i} count={photos.length} busy={busy}
                        onMove={step => update(id, list => move(list, i, step))} />
                      <button type="button" className="quotation-editor-remove text-sm font-semibold" disabled={busy}
                        onClick={() => removeImage(id, photo.key)}>{t("pages.photos.remove")}</button>
                    </div>
                  </div>
                ))}
              </div>
              {count < maxImages && picker(id, original)}
              {preparing?.section === id ? <>
                <span className="app-helper">{preparing.position} / {preparing.count}</span>
                <AttachmentProgressBar stage={preparing.stage} percent={preparing.percent} />
              </> : photos.some(photo => photo.image) && <AttachmentProgressBar stage="ready" percent={100} />}
              {failed?.section === id && <p className="app-feedback-error" role="alert">{t("pages.photos." + failed.message)}</p>}
            </div>
          </details>
        );
      })}
      {groups.length + lockedSections < maxSections && count < maxImages &&
        <button type="button" className="app-button-secondary" disabled={busy} onClick={addSection}>
          {t("pages.photos.add")}
        </button>}
    </section>
  );
}
