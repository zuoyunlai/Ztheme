import { FileWarning } from "lucide-react";
import * as Sentry from "@sentry/nextjs";
import React from "react";

export class ComponentErrorBoundary extends React.Component<
  { children: React.ReactNode; name: string; fallback?: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; name: string; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error(`Error in component ${this.props.name}:`, error, errorInfo);
    // React 边界里的错误不会再冒泡到 global-error，这里补报一次；
    // digest 存在说明服务端已由 onRequestError 上报，跳过避免重复。
    if ((error as Error & { digest?: string }).digest) return;
    Sentry.captureException(error, {
      extra: { component: this.props.name, componentStack: errorInfo.componentStack },
    });
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="bg-destructive text-destructive-foreground flex size-full items-center justify-center gap-2 p-4">
          <FileWarning className="size-4" />
          <p className="text-sm text-pretty">
            Something went wrong in component:{" "}
            <span className="font-medium">{this.props.name}</span>
          </p>
        </div>
      );
    }

    return this.props.children;
  }
}
