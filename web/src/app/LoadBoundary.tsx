import { Component, type ReactNode } from 'react';

/**
 * Catches a lazy chunk that fails to download (offline, or a deploy replaced
 * the files) so it shows a fallback instead of blanking the whole app.
 */
export class LoadBoundary extends Component<
  { children: ReactNode; fallback: ReactNode; onError?: (error: unknown) => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError?.(error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
