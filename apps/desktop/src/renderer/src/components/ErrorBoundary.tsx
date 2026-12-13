import { Component, type ErrorInfo, type ReactNode } from "react";

/** Keeps one broken page or widget from blanking the whole window. */
export class ErrorBoundary extends Component<{ children: ReactNode; label: string; compact?: boolean }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.label}]`, error, info.componentStack);
  }
  override render() {
    if (!this.state.error) return this.props.children;
    if (this.props.compact) return null;
    return (
      <section className="card" style={{ maxWidth: 620 }}>
        <div className="card-title" style={{ marginBottom: 8 }}>{this.props.label} hit a problem</div>
        <p className="muted small" style={{ margin: "0 0 12px" }}>The rest of the app still works. Try again, or take a screenshot (Windows + Shift + S) and send it to Claude.</p>
        <p className="faint tiny" style={{ margin: "0 0 12px" }}>{this.state.error.message}</p>
        <button className="btn" onClick={() => this.setState({ error: null })}>Try again</button>
      </section>
    );
  }
}
