import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { ProformDetails } from "@/types/proformHistory";
import { DraftConflict, hasNewDraftContent, type DraftStore, type DraftForm } from "@/lib/offline/quotationDrafts";

type State = {
  status: "clean" | "saving" | "saved" | "restored" | "stale" | "conflict" | "error";
  savedAt?: number;
};

let activeFlush: (() => Promise<boolean>) | undefined;

export async function prepareDraftForReload() {
  return activeFlush ? activeFlush() : true;
}

// Keep the write queue outside React state so a pending change survives route unmount.
function createAutosave(store: DraftStore | null, original: ProformDetails | undefined, base: DraftForm) {
  let latest = store?.data?.form ?? base;
  let state: State = {
    status: !store ? "error" : !store.data ? "clean"
      : store.data.original?.version !== original?.version ? "stale" : "restored",
    savedAt: store?.savedAt,
  };
  const listeners = new Set<() => void>();
  let timer: number | undefined;
  let pending = false;
  let lastWrite = 0;
  let generation = 0;
  let writing = Promise.resolve(true);

  function publish(next: State) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  function persist(form?: DraftForm) {
    window.clearTimeout(timer);
    timer = undefined;
    pending = false;
    if (!store) return Promise.resolve(false);
    const ticket = ++generation;
    writing = store.save(form ? { form, original } : undefined).then(
      (savedAt) => {
        if (ticket === generation && !pending) publish({ status: savedAt ? "saved" : "clean", savedAt });
        return true;
      },
      (error) => {
        if (ticket === generation) publish({ status: error instanceof DraftConflict ? "conflict" : "error" });
        return false;
      },
    );
    return writing;
  }

  function flush() {
    if (!pending) return writing;
    lastWrite = Date.now();
    const unchanged = original
      ? !latest.attachments?.some(item => item.image) && JSON.stringify(latest) === JSON.stringify(base)
      : !hasNewDraftContent(latest);
    return persist(unchanged ? undefined : latest);
  }

  function update(form: DraftForm) {
    if (!store || latest === form || state.status === "stale" || state.status === "conflict") return;
    latest = form;
    if (!original && state.status === "clean" && !hasNewDraftContent(form)) return;
    pending = true;
    publish({ status: "saving" });
    // Start immediately after an idle period, then coalesce continuous typing.
    const remaining = 250 - (Date.now() - lastWrite);
    if (remaining <= 0) void flush();
    else timer ??= window.setTimeout(flush, remaining);
  }

  async function prepareSubmit() {
    // Check the revision again if a second window could have changed this saved copy.
    if (store && !pending && (state.status === "restored" || state.status === "saved")) {
      await persist(latest);
    } else {
      await flush();
    }
    // Storage errors must not prevent an explicit save to the server.
    return state.status !== "conflict" && state.status !== "stale";
  }

  async function clear() {
    latest = base;
    return persist();
  }

  return {
    update, flush, clear, prepareSubmit,
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export function useDraftAutosave(store: DraftStore | null, original: ProformDetails | undefined, base: DraftForm, form: DraftForm) {
  const [autosave] = useState(() => createAutosave(store, original, base));
  const state = useSyncExternalStore(autosave.subscribe, autosave.get);

  useLayoutEffect(() => { autosave.update(form); }, [autosave, form]);
  useLayoutEffect(() => {
    activeFlush = async () => {
      const saved = await autosave.flush();
      return saved && autosave.get().status !== "error";
    };
    const flush = () => { void autosave.flush(); };
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      activeFlush = undefined;
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [autosave]);

  return { ...state, clear: autosave.clear, prepareSubmit: autosave.prepareSubmit };
}
