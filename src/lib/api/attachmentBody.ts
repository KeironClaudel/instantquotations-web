import type { AttachmentDraft } from "@/types/quotationAttachment";
import type { CreateProformRequest } from "@/types/proform";

// One multipart operation per quotation. The backend commits the entire ordered list
// together with the quotation, including an explicitly empty list when removing all.
export function attachmentBody(quotation: CreateProformRequest, attachments: AttachmentDraft[], version?: string) {
  const data = new FormData();
  let index = 0;
  const entries = attachments.map(({ id, title, description, image }) => {
    let fileIndex: number | undefined;
    if (image) {
      const raw = atob(image.slice(image.indexOf(",") + 1));
      const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
      fileIndex = index++;
      data.append("files", new Blob([bytes], { type: "image/jpeg" }), "photo-" + fileIndex + ".jpg");
    }
    return { id, title: title.trim(), description: description?.trim() || null, fileIndex };
  });
  data.append("payload", JSON.stringify({ version, quotation, attachments: entries }));
  return data;
}
