import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

type CompanyDocumentPreviewProps = {
  number: string;
  name: string;
  tax: string;
  currency: string;
  colors?: {
    primary: string;
    secondary: string;
    accent: string;
  };
  children?: ReactNode;
};

export function CompanyDocumentPreview({ number, name, tax, currency, colors, children }: CompanyDocumentPreviewProps) {
  const { t } = useTranslation();

  return (
    <div className="company-document-preview">
      <div className="company-document-card" style={{ borderTopColor: colors?.primary }}>
        <p className="company-document-number">{number}</p>
        <p className="company-document-name">{name}</p>
        <dl className="company-document-metrics">
          <div className="company-document-metric" style={{ borderTopColor: colors?.secondary }}>
            <dt>{t("common.finance.tax")}</dt>
            <dd>{tax}</dd>
          </div>
          <div className="company-document-metric" style={{ borderTopColor: colors?.accent }}>
            <dt>{t("common.finance.currency")}</dt>
            <dd>{currency}</dd>
          </div>
        </dl>
        {children ? <div className="company-document-note">{children}</div> : null}
      </div>
    </div>
  );
}
