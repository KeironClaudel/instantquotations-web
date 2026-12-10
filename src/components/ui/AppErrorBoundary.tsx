import React, { type PropsWithChildren, type ReactNode } from "react";
import i18n from "@/lib/i18n";
import { Icon } from "@/components/ui/Icon";

type AppErrorBoundaryProps = PropsWithChildren<{
  fallback?: ReactNode;
}>;

type AppErrorBoundaryState = {
  error: Error | null;
};

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    error: null,
  };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      error,
    };
  }

  override componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("App render error:", error, errorInfo);
  }

  private handleReset = () => {
    this.setState({
      error: null,
    });
  };

  override render() {
    if (this.state.error) {
      return (
        this.props.fallback ?? (
          <main className="app-system-screen">
            <section className="app-system-card" aria-labelledby="app-error-title">
              <span className="app-system-icon"><Icon name="document" /></span>
              <h1 id="app-error-title" className="app-page-title">{i18n.t("components.system.errorTitle")}</h1>
              <p className="app-page-copy">{i18n.t("components.system.errorDescription")}</p>
              <div className="app-system-actions">
                <button type="button" onClick={this.handleReset} className="app-button-primary">
                  {i18n.t("components.system.retry")}
                </button>
              </div>
            </section>
          </main>
        )
      );
    }

    return this.props.children;
  }
}
