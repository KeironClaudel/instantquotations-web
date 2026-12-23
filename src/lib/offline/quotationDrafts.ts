import { openDB, type DBSchema } from "idb";
import type { AuthUser } from "@/types/auth";
import type { ClientIdentificationType } from "@/types/client";
import type { ProformItemDraft } from "@/types/proform";
import type { ProformDetails } from "@/types/proformHistory";

// Keep raw input, including partially typed amounts and empty lines.
export type DraftForm = {
  selectedClientId: string | null;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  clientIdentificationType: ClientIdentificationType | "";
  clientIdentificationNumber: string;
  currency: ProformDetails["currency"];
  location: string;
  internalNotes: string;
  serviceDescription: string;
  scopeOfWork: string;
  serviceConditions: string;
  paymentConditions: string;
  items: ProformItemDraft[];
  attachments?: import("@/types/quotationAttachment").AttachmentDraft[];
};

// Generated IDs, blank lines, empty sections and selector defaults are not user content.
export function hasNewDraftContent(form: DraftForm): boolean {
  const text = [form.clientName, form.clientEmail, form.clientPhone, form.clientIdentificationNumber,
    form.location, form.internalNotes, form.serviceDescription, form.scopeOfWork,
    form.serviceConditions, form.paymentConditions];
  if (form.selectedClientId || text.some(value => value?.trim())) return true;
  if (form.items.some(item => item.description.trim() || item.unitPrice.trim() ||
    (item.quantity.trim() && item.quantity.trim() !== "1"))) return true;
  return !!form.attachments?.some(item => item.image || item.id || item.title?.trim() || item.description?.trim());
}

export type DraftData = { form: DraftForm; original?: ProformDetails };
type SealedPhoto = { iv: Uint8Array<ArrayBuffer>; bytes: Blob };
type RecordValue = {
  photos?: Record<string, SealedPhoto>;
  revision: string;
  savedAt: number;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
};

interface DraftDatabase extends DBSchema {
  keys: { key: string; value: CryptoKey };
  drafts: { key: string; value: RecordValue };
}

function database() {
  return openDB<DraftDatabase>("instantquotations-drafts", 1, {
    upgrade(db) {
      db.createObjectStore("keys");
      db.createObjectStore("drafts");
    },
  });
}

export function draftId(user: AuthUser, quoteId?: string) {
  return JSON.stringify([user.companyId, user.userId, quoteId ?? null]);
}

const encoder = new TextEncoder();

async function keyFor(owner: string) {
  const db = await database();
  try {
    const key = await db.get("keys", owner);
    if (key) return key;
    const generated = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
    );
    // Another tab may have created the key while Web Crypto was running.
    const tx = db.transaction("keys", "readwrite");
    const existing = await tx.store.get(owner);
    if (!existing) await tx.store.add(generated, owner);
    await tx.done;
    return existing ?? generated;
  } finally {
    db.close();
  }
}

export class DraftConflict extends Error {}

// A route change can unmount an editor and immediately open the same draft.
const writes = new Map<string, Promise<void>>();

async function readDraft(user: AuthUser, quoteId: string | undefined, withImages: boolean) {
  const id = draftId(user, quoteId);
  await writes.get(id);
  const key = await keyFor(JSON.stringify([user.companyId, user.userId]));
  const additionalData = encoder.encode(id);
  const db = await database();
  const record = await db.get("drafts", id).finally(() => db.close());
  let revision = record?.revision;
  // Reuse the encrypted blobs when only the captions or quotation fields change.
  const cache = new Map<string, { image: string; sealed: SealedPhoto }>();
  function photoData(photoId: string) {
    return encoder.encode(JSON.stringify([id, photoId]));
  }
  let data: DraftData | undefined;
  if (record) {
    const bytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: record.iv, additionalData }, key, record.ciphertext,
    );
    data = JSON.parse(new TextDecoder().decode(bytes)) as DraftData;
    if (data.original?.id !== quoteId || !Array.isArray(data.form.items)) throw new Error("Invalid local draft");
    // Older versions may have stored an empty new quote. Retain its revision for the next write.
    if (!quoteId && !hasNewDraftContent(data.form)) data = undefined;
    if (withImages && data) {
      for (const item of data.form.attachments ?? []) {
        if (item.image !== "indexeddb") continue;
        const sealed = record.photos?.[item.key];
        if (!sealed) throw new Error("Missing draft image");
        const plaintext = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: sealed.iv, additionalData: photoData(item.key) }, key, await sealed.bytes.arrayBuffer(),
        );
        item.image = new TextDecoder().decode(plaintext);
        cache.set(item.key, { image: item.image, sealed });
      }
    }
  }

  async function commit(next?: DraftData) {
    let value: RecordValue | undefined;
    if (next) {
      const photos: Record<string, SealedPhoto> = {};
      const attachments = [];
      for (const { image, ...item } of next.form.attachments ?? []) {
        attachments.push(image ? { ...item, image: "indexeddb" } : item);
        if (!image) continue;
        const cached = cache.get(item.key);
        if (cached?.image === image) {
          photos[item.key] = cached.sealed;
        } else {
          const iv = crypto.getRandomValues(new Uint8Array(12));
          const bytes = await crypto.subtle.encrypt(
            { name: "AES-GCM", iv, additionalData: photoData(item.key) }, key, encoder.encode(image),
          );
          const sealed = { iv, bytes: new Blob([bytes]) };
          cache.set(item.key, { image, sealed });
          photos[item.key] = sealed;
        }
      }
      const metadata = { ...next, form: { ...next.form, attachments } };
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData }, key, encoder.encode(JSON.stringify(metadata)),
      );
      value = { revision: crypto.randomUUID(), savedAt: Date.now(), iv, ciphertext, photos };
    }
    const connection = await database();
    try {
      const tx = connection.transaction("drafts", "readwrite");
      const current = await tx.store.get(id);
      if (current?.revision !== revision) {
        await tx.done;
        throw new DraftConflict();
      }
      if (value) await tx.store.put(value, id);
      else await tx.store.delete(id);
      await tx.done;
      for (const key of cache.keys()) if (!value?.photos?.[key]) cache.delete(key);
      revision = value?.revision;
      return value?.savedAt;
    } finally {
      connection.close();
    }
  }

  function save(next?: DraftData) {
    const result = (writes.get(id) ?? Promise.resolve()).then(() => commit(next));
    const done = result.then(() => {}, () => {});
    writes.set(id, done);
    void done.then(() => { if (writes.get(id) === done) writes.delete(id); });
    return result;
  }

  return { data, savedAt: data ? record?.savedAt : undefined, save };
}

export function openDraft(user: AuthUser, quoteId?: string) {
  return readDraft(user, quoteId, true);
}

export type DraftStore = Awaited<ReturnType<typeof openDraft>>;

export async function listDrafts(user: AuthUser) {
  await Promise.all(writes.values());
  const db = await database();
  const ids = await db.getAllKeys("drafts").finally(() => db.close());
  const summaries = [];
  for (const id of ids) {
    const [company, owner, quoteId] = JSON.parse(id);
    if (company !== user.companyId || owner !== user.userId) continue;
    const draft = await readDraft(user, quoteId ?? undefined, false).catch(() => null);
    if (draft?.data && draft.savedAt) {
      const { original } = draft.data;
      // Discard through this exact revision so a later edit in another tab wins.
      summaries.push({ id: original?.id, number: original?.number, savedAt: draft.savedAt, discard: () => draft.save() });
    }
  }
  return summaries.sort((a, b) => b.savedAt - a.savedAt);
}
