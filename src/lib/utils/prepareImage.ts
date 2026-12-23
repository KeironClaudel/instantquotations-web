import type { AttachmentDraft, PreparationStage } from "@/types/quotationAttachment";

export class PlanSizeError extends Error {}

const invalid = () => new Error("Invalid image");

function sourceDimensions(bytes: Uint8Array, mime: string) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (i: number) => String.fromCharCode(...bytes.subarray(i, i + 4));
  if (mime === "image/png" && v.getUint32(0) === 0x89504e47 && text(12) === "IHDR") {
    for (let i = 8; i + 8 <= bytes.length; i += 12 + v.getUint32(i)) {
      if (text(i + 4) === "acTL") throw invalid();
      if (text(i + 4) === "IDAT") break;
    }
    return [v.getUint32(16), v.getUint32(20)] as const;
  }
  if (mime === "image/webp" && text(0) === "RIFF" && text(8) === "WEBP") {
    if (text(12) === "VP8X" && !(v.getUint8(20) & 2))
      return [1 + (v.getUint32(24, true) & 0xffffff), 1 + (v.getUint32(27, true) & 0xffffff)] as const;
    if (text(12) === "VP8L")
      return [1 + (v.getUint32(21, true) & 0x3fff), 1 + ((v.getUint32(21, true) >>> 14) & 0x3fff)] as const;
    if (text(12) === "VP8 ") return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff] as const;
  }
  if (mime === "image/jpeg" && v.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 8 < bytes.length && bytes[i] === 255) {
      while (bytes[i] === 255) i++;
      const marker = v.getUint8(i++);
      if ([0xc0, 0xc1, 0xc2].includes(marker)) return [v.getUint16(i + 5), v.getUint16(i + 3)] as const;
      if (marker === 0xda || v.getUint16(i) < 2) break;
      i += v.getUint16(i);
    }
  }
  throw invalid();
}

export async function prepareImage(
  file: File,
  report: (stage: PreparationStage, percent: number) => void,
  original = false,
): Promise<Pick<AttachmentDraft, "image" | "sizeBytes" | "originalBytes">> {
  const extensions: Record<string, RegExp> = {
    "image/jpeg": /\.jpe?g$/i, "image/png": /\.png$/i, "image/webp": /\.webp$/i,
  };
  if (!extensions[file.type]?.test(file.name) || !file.size || file.size > 10 * 1024 * 1024) throw invalid();
  const [w, h] = sourceDimensions(new Uint8Array(await file.arrayBuffer()), file.type);
  if (!w || !h || w > 16384 || h > 16384 || w * h > 25_000_000) throw invalid();
  report("analyzing", 25);
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    if (bitmap.width * bitmap.height !== w * h) throw invalid();
    report(original ? "preserving" : "compressing", 50);
    const mime = original ? "image/png" : "image/jpeg";
    const canvas = document.createElement("canvas");
    for (let edge = original ? 16384 : 1920; edge >= 600; edge = Math.floor(edge * 0.75)) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw invalid();
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.88));
      if (!blob || blob.type !== mime) throw invalid();
      if (original && blob.size > 10 * 1024 * 1024) throw new PlanSizeError();
      if (!original && blob.size > 375_000) continue;
      report("preview", 75);
      const image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(invalid());
        reader.readAsDataURL(blob);
      });
      return { image, sizeBytes: blob.size, originalBytes: file.size };
    }
    throw invalid();
  } finally {
    bitmap.close();
  }
}
