import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Safety net: if anything in the tree throws, show a recoverable message
 * instead of leaving a blank white screen.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: unknown) {
    console.error("Portfolio render error:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            padding: 24,
            textAlign: "center",
            fontFamily: "Poppins, system-ui, sans-serif",
            background: "var(--bg, #fff)",
            color: "var(--ink, #16120e)",
          }}
        >
          <div style={{ maxWidth: 420 }}>
            <h1 style={{ fontSize: 28, fontWeight: 300, margin: "0 0 12px" }}>Something went wrong</h1>
            <p style={{ color: "var(--ink2, #484951)", margin: "0 0 24px" }}>
              The page hit an unexpected error. A refresh usually fixes it.
            </p>
            <button
              type="button"
              onClick={() => location.reload()}
              style={{
                minHeight: 45,
                padding: "0 24px",
                borderRadius: 99,
                border: "1px solid var(--line, #dedfe5)",
                background: "var(--ink, #16120e)",
                color: "var(--bg, #fff)",
                fontSize: 15,
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
