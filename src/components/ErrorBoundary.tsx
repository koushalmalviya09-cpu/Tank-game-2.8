import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = 'Something went wrong while running Tank Rush!';
    try {
      const parsed = JSON.parse(error.message) as { operationType?: string; error?: string };
      if (parsed?.operationType && parsed?.error) {
        message = `Database error (${parsed.operationType}): ${parsed.error}`;
      }
    } catch {
      if (error.message && error.message.length < 180) {
        message = error.message;
      }
    }
    return { hasError: true, message };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Uncaught app error:', error, info);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-[#0f161d] p-6 text-[#f1f5f9]">
          <div className="w-full max-w-md rounded-xl border border-[#425466] bg-[#18212a] p-6 text-center shadow-2xl">
            <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-[#f5b82e]" />
            <h1 className="font-display text-2xl font-extrabold uppercase tracking-wide">
              Display Interrupted
            </h1>
            <p className="mt-2 text-xs text-[#b8c4d0]">{this.state.message}</p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#f5b82e] px-5 py-2.5 font-display text-base font-extrabold uppercase tracking-wider text-[#111922] hover:bg-[#fbbf24] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
