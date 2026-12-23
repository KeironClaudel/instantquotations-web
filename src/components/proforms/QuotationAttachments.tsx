import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiClient } from "@/lib/api/apiClient";
import { prepareImage } from "@/lib/utils/prepareImage";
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

export function AttachmentGallery({ quoteId, images }: { quoteId: string; images: QuotationAttachment[] }) {
  const { t } = useTranslation();
  if (!images.length) return <p className="app-card p-5">{t("pages.photos.empty")}</p>;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {images.map(({ id, title, description }, index) => (
        <figure className="app-card min-w-0 space-y-3 p-5" key={id}>
          <figcaption className="[overflow-wrap:anywhere]">
            <h3 className="app-section-heading">{index + 1}. {title}</h3>
            {description && <p className="app-section-copy whitespace-pre-wrap">{description}</p>}
          </figcaption>
          <StoredImage quoteId={quoteId} id={id} title={title} />
        </figure>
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

export function AttachmentEditor({ quoteId, existing, images, busy, setBusy, onChange }: Props) {
  const locked = existing?.length ?? 0;
  const { t } = useTranslation();
  const [preparing, setPreparing] = useState<AttachmentProgress & { key: string }>();
  const [failed, setFailed] = useState<string>();
  function patch(key: string, changes: Partial<AttachmentDraft>) {
    onChange((current) => current.map((item) => item.key === key ? { ...item, ...changes } : item));
  }
  function move(index: number, direction: number) {
    onChange((current) => {
      const result = [...current];
      const item = result.splice(index, 1)[0];
      if (item) result.splice(index + direction, 0, item);
      return result;
    });
  }
  async function select(key: string, file: File) {
    setBusy(true);
    setFailed(undefined);
    try {
      setPreparing({ key, stage: "analyzing", percent: 0 });
      patch(key, await prepareImage(file, (stage, percent) => setPreparing({ key, stage, percent })));
    } catch {
      setFailed(key);
    } finally {
      setPreparing(undefined);
      setBusy(false);
    }
  }
  return (
    <section className="app-card min-w-0 space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="app-section-heading">{t("pages.photos.heading")} · {images.length}/10</h2>
        <p className="app-section-copy">{t("pages.photos.help")}</p>
      </div>
      {quoteId && existing && locked > 0 && (
        <>
          <p className="app-helper">{t("pages.photos.append")}</p>
          <AttachmentGallery quoteId={quoteId} images={existing} />
        </>
      )}
      {images.map((image, index) => index < locked ? null : (
        <div data-attachment key={image.key} className="app-card-inset min-w-0 space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{t("pages.photos.page", { index: index + 1 })}</h3>
            <div className="flex items-center gap-2">
              {images.length - locked > 1 && <>
                <button type="button" className="app-button-secondary" disabled={index === locked || busy}
                  aria-label={t("pages.photos.up")} onClick={() => move(index, -1)}>↑</button>
                <button type="button" className="app-button-secondary" disabled={index + 1 === images.length || busy}
                  aria-label={t("pages.photos.down")} onClick={() => move(index, 1)}>↓</button>
              </>}
              <button type="button" className="quotation-editor-remove text-sm font-semibold" disabled={busy}
                onClick={() => onChange((current) => current.filter((item) => item.key !== image.key))}>
                {t("pages.photos.remove")}
              </button>
            </div>
          </div>
          <label className="app-label block">
            {t("pages.photos.title")}
            <input type="text" className="app-input mt-1" maxLength={150} required value={image.title}
              onChange={(event) => patch(image.key, { title: event.target.value })} />
          </label>
          <label className="app-label block">
            {t("pages.photos.description")}
            <textarea className="app-textarea mt-1 min-h-24" maxLength={1500} value={image.description}
              onChange={(event) => patch(image.key, { description: event.target.value })} />
          </label>
          {image.image ? <img className="max-h-80 w-full rounded-xl object-contain" src={image.image} alt={image.title} />
            : quoteId && image.id && <StoredImage quoteId={quoteId} id={image.id} title={image.title} />}
          {image.sizeBytes > 0 && <p className="app-helper">
            {image.originalBytes && Math.ceil(image.originalBytes / 1000) + " KB → "}
            {Math.ceil(image.sizeBytes / 1000)} KB
          </p>}
          <label className="app-button-secondary relative overflow-hidden">
            {t(image.id || image.image ? "pages.photos.replace" : "pages.photos.select")}
            <input className="absolute inset-0 w-full cursor-pointer opacity-0" type="file" disabled={busy}
              accept="image/png,image/jpeg,image/webp" onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void select(image.key, file);
              }} />
          </label>
          {preparing?.key === image.key
            ? <AttachmentProgressBar stage={preparing.stage} percent={preparing.percent} />
            : image.image && <AttachmentProgressBar stage="ready" percent={100} />}
          {failed === image.key && <p className="app-feedback-error" role="alert">{t("pages.photos.invalid")}</p>}
        </div>
      ))}
      {images.length < 10 && <button type="button" className="app-button-secondary" disabled={busy}
        onClick={() => onChange((current) => [...current, { key: crypto.randomUUID(), title: "", description: "", sizeBytes: 0 }])}>
        {t("pages.photos.add")}
      </button>}
    </section>
  );
}
