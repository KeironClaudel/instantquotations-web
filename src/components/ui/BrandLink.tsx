import { Link } from "react-router-dom";

type BrandLinkProps = {
  to: string;
  logoUrl?: string | null;
  onClick?: () => void;
};

export function BrandLink({ to, logoUrl, onClick }: BrandLinkProps) {
  return (
    <Link to={to} className="brand-lockup" onClick={onClick}>
      {logoUrl ? (
        <span className="brand-mark" aria-hidden="true"><img src={logoUrl} alt="" /></span>
      ) : (
        <span className="brand-mark workspace-mark" aria-hidden="true"><i /><i /><i /></span>
      )}
      <span>Instant<span className="workspace-brand-soft">Quotations</span></span>
    </Link>
  );
}
