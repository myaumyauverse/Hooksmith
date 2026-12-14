// Why: the bins this browser created, with live/expired status and a safe Forget action.
import { Link } from 'react-router-dom';
import { StatusPill } from '../common/Badge.jsx';
import Button from '../common/Button.jsx';
import SectionLabel from '../common/SectionLabel.jsx';
import Table, {
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../common/Table.jsx';

const confirmForget = (slug) =>
  window.confirm(
    `Remove "${slug}" from this list?\n\n` +
      'The bin stays live until it expires, and its URL keeps working. ' +
      "You won't be able to change its response or clear its requests from this browser again.",
  );

export default function RecentBins({ bins, status, onRemove }) {
  const missing = bins.filter((b) => status[b.slug] === 'missing');
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <SectionLabel as="h3" id="recent-bins-title">
          Your recent bins
        </SectionLabel>
        {missing.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => missing.forEach((b) => onRemove(b.slug))}
          >
            Remove {missing.length} missing bin{missing.length === 1 ? '' : 's'} from this list
          </Button>
        )}
      </div>

      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell>Slug</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
            <TableHeaderCell className="text-right">Actions</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {bins.map((b) => {
            const gone = status[b.slug] === 'missing';
            const checking = status[b.slug] === 'checking';
            return (
              <TableRow key={b.slug} interactive>
                <TableCell mono>
                  {gone ? (
                    <span>
                      <span className="text-muted line-through">{b.slug}</span>
                      <span className="ml-2 font-sans text-xs text-muted">
                        expired, or not on this server
                      </span>
                    </span>
                  ) : (
                    <Link
                      to={`/b/${b.slug}`}
                      className="text-accent underline-offset-2 hover:underline"
                    >
                      {b.slug}
                    </Link>
                  )}
                </TableCell>
                <TableCell>
                  {gone ? (
                    <StatusPill tone="err">expired</StatusPill>
                  ) : checking ? (
                    <StatusPill tone="neutral">checking…</StatusPill>
                  ) : !b.manageToken ? (
                    <StatusPill tone="warn">view only</StatusPill>
                  ) : (
                    <StatusPill tone="ok" dot>
                      live
                    </StatusPill>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <span className="inline-flex items-center justify-end gap-3">
                    {!gone && (
                      <Link
                        to={`/b/${b.slug}`}
                        className="text-xs font-medium text-fg hover:text-accent"
                      >
                        Open
                      </Link>
                    )}
                    <button
                      type="button"
                      // A missing bin has nothing left to manage, so no warning is needed.
                      onClick={() => (gone || confirmForget(b.slug)) && onRemove(b.slug)}
                      className="text-xs text-muted transition-colors hover:text-err"
                      aria-label={`Forget ${b.slug}`}
                      title="Remove from this list. This does not delete the bin."
                    >
                      Forget
                    </button>
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
