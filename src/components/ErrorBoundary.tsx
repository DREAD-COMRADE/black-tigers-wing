import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey: string;
  onGoHome: () => void;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Screen error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="border rounded p-6 space-y-3 bg-zinc-900 border-zinc-800 text-zinc-100">
          <h2 className="text-base font-semibold">Something went wrong loading this screen</h2>
          <p className="text-xs text-zinc-400">{this.state.error.message}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="px-3 py-1.5 text-xs rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 cursor-pointer"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
                this.props.onGoHome();
              }}
              className="px-3 py-1.5 text-xs rounded bg-zinc-100 text-zinc-950 font-medium cursor-pointer"
            >
              Back to Home
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
