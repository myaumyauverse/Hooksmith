// Why: a render error anywhere used to unmount the whole app and leave a blank page. This shows
// what broke and a way out instead. Error boundaries must be class components in React 18.
import { Component } from 'react';
import GridBackdrop from './GridBackdrop.jsx';
import Panel from './Panel.jsx';
import SectionLabel from './SectionLabel.jsx';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Hooksmith crashed while rendering', error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <GridBackdrop className="flex min-h-screen items-center justify-center px-4 py-16">
        <main role="alert" className="w-full max-w-lg">
          <Panel className="p-6 text-center">
            <SectionLabel>Runtime error</SectionLabel>
            <h1 className="mt-2 text-xl font-semibold tracking-tight text-fg">
              Something went wrong on this page
            </h1>
            <p className="mt-2 text-sm text-muted">
              Your bins and captured requests are safe. Reload to try again.
            </p>
            <pre className="mt-4 max-h-48 overflow-auto rounded-[var(--radius-control)] border border-border bg-code p-3 text-left font-mono text-xs whitespace-pre-wrap text-code-fg">
              {String(error?.message ?? error)}
            </pre>
            <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] bg-accent px-4 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover sm:min-h-9"
              >
                Reload
              </button>
              <a
                href="/"
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-fg transition-colors hover:bg-surface-2 sm:min-h-9"
              >
                Create a new playground
              </a>
            </div>
          </Panel>
        </main>
      </GridBackdrop>
    );
  }
}
