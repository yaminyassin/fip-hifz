import { Component, Suspense, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/shadcn/button";

interface ChunkErrorBoundaryProps {
  onRetry: () => void;
  fallback: (retry: () => void) => ReactNode;
  render: () => ReactNode;
}

interface ChunkErrorBoundaryState {
  hasError: boolean;
}

class ChunkErrorBoundary extends Component<ChunkErrorBoundaryProps, ChunkErrorBoundaryState> {
  state: ChunkErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ChunkErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error("Failed to load lazy chunk:", error);
  }

  private handleRetry = () => {
    this.props.onRetry();
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return this.props.fallback(this.handleRetry);
    }
    return this.props.render();
  }
}

interface LazyBoundaryProps {
  resetKey?: string;
  onRetry: () => void;
  loadingFallback: ReactNode;
  errorFallback?: (retry: () => void) => ReactNode;
  render: () => ReactNode;
}

export function LazyBoundary({
  resetKey,
  onRetry,
  loadingFallback,
  errorFallback,
  render,
}: LazyBoundaryProps) {
  const { t } = useTranslation();

  const defaultErrorFallback = (retry: () => void) => (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive"
    >
      <span>{t("common.chunkLoadError")}</span>
      <Button type="button" variant="outline" size="sm" onClick={retry}>
        {t("common.retry")}
      </Button>
    </div>
  );

  return (
    <ChunkErrorBoundary
      key={resetKey}
      onRetry={onRetry}
      fallback={errorFallback ?? defaultErrorFallback}
      render={() => <Suspense fallback={loadingFallback}>{render()}</Suspense>}
    />
  );
}
