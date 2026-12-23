import type { AttachmentDraft } from "@/types/quotationAttachment";
import type { CreateProformRequest } from "@/types/proform";

// One multipart operation per quotation. The backend commits the entire ordered list
// together with the quotation, including an explicitly empty list when removing all.
export function attachmentBody(quotation: CreateProformRequest, attachments: AttachmentDraft[], version?: string) {
  const data = new FormData();
  let index = 0;
  const entries = attachments.map(({ id, title, description, image, sectionId, key, keepOriginalResolution = false }) => {
    let fileIndex: number | undefined;
    if (image) {
      const raw = atob(image.slice(image.indexOf(",") + 1));
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      fileIndex = index++;
      const type = keepOriginalResolution ? "image/png" : "image/jpeg";
      data.append("files", new Blob([bytes], { type }), "photo-" + fileIndex + (keepOriginalResolution ? ".png" : ".jpg"));
    }
    return { id, sectionId: sectionId ?? id ?? key, keepOriginalResolution,
      title: title.trim(), description: description?.trim() || null, fileIndex };
  });
  data.append("payload", JSON.stringify({ version, quotation, attachments: entries }));
  return data;
}
