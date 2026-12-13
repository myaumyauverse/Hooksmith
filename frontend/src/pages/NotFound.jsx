// Why: shared 404 / missing-bin fallback framed on a quiet square grid with one primary exit action.
import { Link } from 'react-router-dom';
import GridBackdrop from '../components/common/GridBackdrop.jsx';
import Panel from '../components/common/Panel.jsx';
import SectionLabel from '../components/common/SectionLabel.jsx';

export default function NotFound({ message = 'This page does not exist.', children }) {
  return (
    <GridBackdrop className="flex min-h-screen items-center justify-center px-4 py-16">
      <main className="w-full max-w-md">
        <Panel className="p-6 text-center">
          <SectionLabel>404 · Not found</SectionLabel>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-fg">Not found</h1>
          <p className="mt-2 text-sm text-muted">{message}</p>
          {children}
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <Link
              to="/"
              className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] bg-accent px-4 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover sm:min-h-9"
            >
              Create a new playground
            </Link>
          </div>
        </Panel>
      </main>
    </GridBackdrop>
  );
}
