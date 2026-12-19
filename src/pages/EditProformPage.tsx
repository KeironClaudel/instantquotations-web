import { useEffect, useState } from "react";
import axios from "axios";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useParams } from "react-router-dom";
import { useAuth } from "@/app/providers/useAuth";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoader } from "@/components/ui/PageLoader";
import { getProformById } from "@/lib/api/proformHistoryApi";
import { draftId, openDraft, type DraftStore } from "@/lib/offline/quotationDrafts";
import { canEditProform } from "@/lib/utils/proformStatus";
import { NewProformPage } from "@/pages/NewProformPage";
import type { ProformDetails } from "@/types/proformHistory";
import type { AuthUser } from "@/types/auth";

export function QuotationEditorPage() {
  const { user } = useAuth();
  const { id } = useParams();
  return user ? <Editor key={draftId(user, id)} user={user} id={id} /> : null;
}

type Loaded = { store: DraftStore | null; quotation?: ProformDetails; offline?: boolean };

async function loadEditor(user: AuthUser, id?: string): Promise<Loaded | null> {
  const store = await openDraft(user, id).catch(() => null);
  if (!id) return { store };
  try {
    return { store, quotation: await getProformById(id) };
  } catch (error) {
    // Only a network failure may fall back to the local version. Never override a server denial.
    if (axios.isAxiosError(error) && !error.response && store?.data?.original) {
      return { store, quotation: store.data.original, offline: true };
    }
    return null;
  }
}

function Editor({ user, id }: { user: AuthUser; id?: string }) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState<Loaded | null>();

  useEffect(() => {
    let active = true;
    void loadEditor(user, id).then((result) => { if (active) setLoaded(result); });
    return () => { active = false; };
  }, [id, user]);

  if (loaded === undefined) {
    return <PageLoader variant="details" message={t("pages.proformDetails.loading")} />;
  }
  if (!loaded) {
    return (
      <EmptyState
        title={t("pages.proformDetails.proformNotFoundTitle")}
        description={t("pages.proformDetails.proformNotFoundDescription")}
        action={<Link className="app-button-primary" to="/app/proforms">{t("pages.proformDetails.backToProforms")}</Link>}
      />
    );
  }
  if (loaded.quotation && !canEditProform(loaded.quotation.status)) {
    return <Navigate to={"/app/proforms/" + id} replace />;
  }
  return <NewProformPage initial={loaded.quotation} store={loaded.store} offline={loaded.offline} />;
}
