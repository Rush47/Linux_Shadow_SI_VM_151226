import { Component, type ReactNode } from 'react';

export class LinuxShadowErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="ls-login-page"><section className="ls-login ls-login-form" role="alert">
      <h1>Linux_Shadow</h1><p className="ls-feedback ls-error">Błąd interfejsu.</p>
      <button type="button" className="ls-button ls-primary" onClick={() => this.setState({ failed: false })}>Spróbuj ponownie</button>
    </section></main>;
  }
}
