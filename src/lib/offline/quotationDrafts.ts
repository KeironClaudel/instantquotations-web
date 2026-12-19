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
};

export type DraftData = { form: DraftForm; original?: ProformDetails };
type RecordValue = {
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

export async function openDraft(user: AuthUser, quoteId?: string) {
  const id = draftId(user, quoteId);
  await writes.get(id);
  const key = await keyFor(JSON.stringify([user.companyId, user.userId]));
  const additionalData = encoder.encode(id);
  const db = await database();
  const record = await db.get("drafts", id).finally(() => db.close());
  let revision = record?.revision;
  let data: DraftData | undefined;
  if (record) {
    const bytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: record.iv, additionalData }, key, record.ciphertext,
    );
    data = JSON.parse(new TextDecoder().decode(bytes)) as DraftData;
    if (data.original?.id !== quoteId || !Array.isArray(data.form.items)) throw new Error("Invalid local draft");
  }

  async function commit(next?: DraftData) {
    let value: RecordValue | undefined;
    if (next) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData }, key, encoder.encode(JSON.stringify(next)),
      );
      value = { revision: crypto.randomUUID(), savedAt: Date.now(), iv, ciphertext };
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

  return { data, savedAt: record?.savedAt, save };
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
    const draft = await openDraft(user, quoteId ?? undefined).catch(() => null);
    if (draft?.data && draft.savedAt) {
      const { original } = draft.data;
      summaries.push({ id: original?.id, number: original?.number, savedAt: draft.savedAt });
    }
  }
  return summaries.sort((a, b) => b.savedAt - a.savedAt);
}
