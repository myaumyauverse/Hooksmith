import { Link } from 'react-router-dom';
import { useClipboard } from '../../hooks/useClipboard.js';
import { useToast } from '../../hooks/useToast.js';
import Button from '../common/Button.jsx';
import ThemeToggle from '../common/ThemeToggle.jsx';
import CopyMenu from './CopyMenu.jsx';

export default function TopBar({ hookUrl, slug, manageToken, children }) {
  const { copied, copy } = useClipboard();
  const { showToast } = useToast();

  // Clipboard access needs HTTPS (or localhost) and permission; say so instead of failing silently.
  async function handleCopy() {
    if (!(await copy(hookUrl)))
      showToast('Copy failed, select the URL and copy it manually', 'error');
  }

  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
      <Link to="/" className="font-semibold tracking-tight lg:hidden">
        Hooksmith
      </Link>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <code
          data-testid="hook-url"
          className="min-w-0 flex-1 truncate rounded bg-slate-100 px-2 py-1 font-mono text-sm"
        >
          {hookUrl}
        </code>
        <Button variant="secondary" onClick={handleCopy}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
        {slug && <CopyMenu hookUrl={hookUrl} slug={slug} manageToken={manageToken} />}
      </div>
      {children}
      <ThemeToggle />
    </header>
  );
}
