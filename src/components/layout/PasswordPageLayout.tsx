import type { ReactNode } from "react";
import { BrandLink } from "@/components/ui/BrandLink";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";

export function PasswordPageLayout({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <main className="app-auth-shell password-auth-shell">
      <div className="app-auth-frame">
        <header className="password-auth-toolbar">
          <BrandLink to="/login" />
          <div className="password-auth-controls"><LanguageSwitcher compact /><ThemeSwitcher compact /></div>
        </header>
        <section className="app-auth-card password-auth-card">
          <div>
            <h1 className="app-page-title">{title}</h1>
            <p className="app-page-copy">{description}</p>
          </div>
          {children}
        </section>
      </div>
    </main>
  );
}
