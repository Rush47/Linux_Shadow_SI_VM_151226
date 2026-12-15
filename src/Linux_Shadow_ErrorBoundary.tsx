import { Component, type ReactNode } from 'react';

export class LinuxShadowErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-950 p-6 text-slate-100">
        <section className="max-w-md space-y-4 rounded-xl border border-slate-700 p-6" role="alert">
          <h1 className="text-xl font-semibold">Linux_Shadow — błąd interfejsu</h1>
          <p>Nie udało się wyświetlić panelu. Nie uruchamiamy automatycznego odświeżania.</p>
          <button type="button" className="rounded bg-cyan-400 p-3 text-slate-950"
            onClick={() => this.setState({ failed: false })}>Spróbuj ponownie</button>
        </section>
      </main>
    );
  }
}
