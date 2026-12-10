import { useId } from "react";
import { useTranslation } from "react-i18next";

export function ShareLinkField({ url, onCopy, copying }: { url: string; onCopy: () => void; copying: boolean }) {
  const id = useId();
  const { t } = useTranslation();

  return (
    <div className="share-link-field app-card-inset">
      <div>
        <label className="app-label" htmlFor={id}>{t("pages.newProform.shareUrl")}</label>
        <input id={id} className="app-input" type="text" readOnly value={url} onFocus={event => event.target.select()} />
      </div>
      <button type="button" onClick={onCopy} disabled={copying} className="app-button-secondary">
        {copying ? t("pages.newProform.copying") : t("common.actions.copyLink")}
      </button>
    </div>
  );
}
