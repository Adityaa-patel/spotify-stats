import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("spotify-stats crashed", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-dim">spotify-stats</p>
          <h1 className="font-serif text-4xl text-paper">Something broke.</h1>
          <p className="max-w-sm text-[13px] leading-relaxed text-muted">
            The page hit an error it could not recover from. Reloading usually clears it.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="accent-bg rounded-full px-5 py-2.5 text-sm font-semibold"
          >
            Reload
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
