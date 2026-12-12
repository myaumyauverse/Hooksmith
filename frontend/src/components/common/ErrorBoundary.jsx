// Why: a render error anywhere used to unmount the whole app and leave a blank page. This shows
// what broke and a way out instead. Error boundaries must be class components in React 18.
import { Component } from 'react';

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
      <main role="alert" className="mx-auto max-w-lg p-8 text-center">
        <h1 className="text-lg font-semibold">Something went wrong on this page</h1>
        <p className="mt-2 text-sm text-slate-600">
          Your bins and captured requests are safe. Reload to try again.
        </p>
        <pre className="mt-4 overflow-auto rounded bg-slate-100 p-3 text-left text-xs text-slate-700">
          {String(error?.message ?? error)}
        </pre>
        <div className="mt-4 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-on-accent"
          >
            Reload
          </button>
          <a href="/" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
            Home
          </a>
        </div>
      </main>
    );
  }
}
