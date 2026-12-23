import { useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/app/providers/useAuth";
import { isCompanySetupComplete } from "@/lib/utils/companySetup";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { BrandLink } from "@/components/ui/BrandLink";
import { Icon } from "@/components/ui/Icon";

const sections = [
  { to: "/app", key: "dashboard", icon: "dashboard", end: true },
  { to: "/app/proforms", key: "proforms", icon: "document", end: false },
  { to: "/app/clients", key: "clients", icon: "clients", end: false },
  { to: "/app/settings", key: "settings", icon: "settings", end: false },
] as const;

export function AppShell() {
  const { t, i18n } = useTranslation();
  const { companySettings, companySettingsSource, logout, user } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  const es = i18n.resolvedLanguage?.startsWith("es");
  const canEditCompany = user?.role === "Owner" || user?.role === "Admin";
  const setupComplete = companySettingsSource === "remote" && isCompanySetupComplete(companySettings);
  const section = sections.find(({ to, end }) => end ? pathname === to : pathname.startsWith(to))?.key;
  const sectionName = section === "dashboard" ? (es ? "Resumen" : "Overview")
    : section ? t("components.appShell." + section)
      : pathname === "/app/admin/attachments" || pathname === "/app/attachments" ? t("pages.review.title")
      : pathname.startsWith("/app/admin/") ? t("components.appShell.registerCompany")
        : t("components.appShell.completeSetup");

  function closeMenu() {
    setMenuOpen(false);
  }

  function navigation(className: string, linkClass: string) {
    return (
      <nav className={className} aria-label={t("components.appShell.workspace")}>
        {sections.filter(section => section.key !== "settings" || canEditCompany).map(({ to, key, icon, end }) => (
          <NavLink key={to} to={to} end={end} className={linkClass} onClick={closeMenu}>
            <Icon name={icon} />
            <span>{key === "dashboard" ? (es ? "Resumen" : "Overview") : t("components.appShell." + key)}</span>
          </NavLink>
        ))}
      </nav>
    );
  }

  const companyInitials = companySettings.displayName.trim().split(/\s+/).slice(0, 2)
    .map(name => name[0]).join("").toUpperCase();

  return (
    <div className="app-shell">
      <a className="workspace-skip" href="#workspace-content" onClick={event => {
        event.preventDefault();
        main.current?.focus();
      }}>{es ? "Saltar al contenido" : "Skip to content"}</a>
      <aside className="workspace-sidebar">
        <BrandLink to="/app" onClick={closeMenu} />
        <p className="workspace-nav-label">{t("components.appShell.workspace")}</p>
        {navigation("desktop-navigation", "workspace-nav-link")}
        <div className="workspace-company">
          <span className="workspace-company-mark" aria-hidden="true">
            {companySettings.logoUrl ? <img src={companySettings.logoUrl} alt="" /> : companyInitials}
          </span>
          <div><strong>{companySettings.displayName}</strong><small>{t("components.appShell.workspace")}</small></div>
        </div>
      </aside>
      <div className="workspace-content">
        <header className="app-topbar workspace-header">
          <div className="workspace-header-inner">
            <div className="workspace-mobile-brand"><BrandLink to="/app" logoUrl={companySettings.logoUrl} onClick={closeMenu} /></div>
            <div className="workspace-breadcrumb">
              <span>{t("components.appShell.workspace")}</span><Icon name="arrow" /><strong>{sectionName}</strong>
            </div>
            <div className="workspace-tools">
              <div className="desktop-utilities"><LanguageSwitcher compact /><ThemeSwitcher compact /></div>
              <button
                ref={menuButton}
                type="button"
                className="profile-button"
                aria-label={es ? "Menú de cuenta" : "Account menu"}
                aria-expanded={menuOpen}
                aria-controls={menuOpen ? "workspace-menu" : undefined}
                onClick={() => setMenuOpen(value => !value)}
              >{menuOpen ? <Icon name="close" /> : (user?.fullName?.trim().split(/\s+/).slice(0, 2).map(name => name[0]).join("").toUpperCase() || <Icon name="clients" />)}</button>
            </div>
          </div>
          {menuOpen ? (
            <div id="workspace-menu" className="workspace-menu app-card" onKeyDown={event => {
              if (event.key === "Escape") {
                closeMenu();
                menuButton.current?.focus();
              }
            }}>
              <strong>{user?.fullName}</strong><p className="app-section-copy">{companySettings.displayName}</p>
              <div className="flex gap-2 my-4"><LanguageSwitcher compact /><ThemeSwitcher compact /></div>
              {canEditCompany && !setupComplete ? <Link className="app-button-secondary" to="/app/onboarding/company" onClick={closeMenu}>{t("components.appShell.completeSetup")}</Link> : null}
              <Link className="app-button-secondary" to={user?.isPlatformAdmin ? "/app/admin/attachments" : "/app/attachments"} onClick={closeMenu}>{t("pages.review.title")}</Link>
              {user?.isPlatformAdmin ? <Link className="app-button-secondary" to="/app/admin/companies/new" onClick={closeMenu}>{t("components.appShell.registerCompany")}</Link> : null}
              <button type="button" className="app-button-secondary" onClick={() => void logout()}>{t("components.appShell.logout")}</button>
            </div>
          ) : null}
        </header>
        <main id="workspace-content" className="app-main" ref={main} tabIndex={-1}><Outlet /></main>
      </div>
      {navigation("mobile-navigation", "mobile-nav-link")}
    </div>
  );
}
