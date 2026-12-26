import React from 'react';
import { HeliumLogo } from './HeliumLogo';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  compact?: boolean;
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected UI error occurred.',
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && this.props.resetKey !== prevProps.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[Helium] Uncaught UI error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const containerClass = this.props.compact
      ? 'h-full w-full bg-[#181818] text-[#CCCCCC] flex items-center justify-center p-6 select-none'
      : 'h-screen w-screen bg-[#181818] text-[#CCCCCC] flex items-center justify-center p-6 select-none';

    return (
      <div className={containerClass}>
        <div className="w-full max-w-md bg-[#252526] border border-[#3C3C3C] p-6 space-y-4">
          <div className="flex items-center gap-3">
            <HeliumLogo className="w-8 h-8 shrink-0" />
            <div>
              <h1 className="text-sm font-semibold text-white">
                {this.props.compact ? 'This view failed to render' : 'Helium encountered an unexpected error'}
              </h1>
              <p className="text-xs text-[#9D9D9D]">
                {this.props.compact
                  ? 'Switch to another tab, retry, or reload the window.'
                  : 'Reload the window to restore your workspace.'}
              </p>
            </div>
          </div>

          <div className="p-3 bg-[#1F1F1F] border border-[#5A2D2D] text-xs text-[#F48771] font-mono break-words max-h-32 overflow-auto">
            {this.state.message}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="px-3 py-1.5 text-xs bg-[#313131] hover:bg-[#3C3C3C] text-[#CCCCCC] border border-[#3C3C3C] cursor-pointer"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-3 py-1.5 text-xs font-medium bg-[#0078D4] hover:bg-[#1F8AD2] text-white cursor-pointer"
            >
              Reload Window
            </button>
          </div>
        </div>
      </div>
    );
  }
}
