"use client";

import { Component, ReactNode, ErrorInfo } from "react";
import { AlertTriangle } from "lucide-react";

interface ErrorBoundaryProps {
  /** Children to render when there is no error. */
  children: ReactNode;
  /** Fallback rendered when a child throws. Receives nothing (kept simple). */
  fallback: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * React error boundary. If any child component throws (e.g. the WebGL 3D
 * skeleton renderer), the boundary catches it and renders `fallback` instead
 * so the rest of the page stays visible. Never re-throws.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(_error: Error): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _errorInfo: ErrorInfo) {
    console.error("ErrorBoundary caught an error:", _error, _errorInfo);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center gap-2 p-4 rounded-2xl border border-orange-500/30 bg-orange-500/5">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-orange-500/30 bg-orange-500/10">
            <AlertTriangle className="h-5 w-5 text-orange-400" />
          </div>
          <span className="text-xs font-bold text-orange-400">
            3D renderer unavailable — using 2D fallback
          </span>
          {this.props.fallback}
        </div>
      );
    }
    return this.props.children;
  }
}
