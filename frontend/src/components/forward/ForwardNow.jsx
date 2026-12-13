// Why: inspector "Forward now" action button and last forwarding status.
import { useState } from 'react';
import Button from '../common/Button.jsx';
import { ForwardIcon } from '../common/icons.jsx';
import ForwardBadge from './ForwardBadge.jsx';

export default function ForwardNow({ request, target, result, onForward }) {
  const [problem, setProblem] = useState(null);
  if (!onForward) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        disabled={!target || result?.pending}
        title={
          target
            ? `Send this request to ${target} from this browser`
            : 'Set a target in Forward first'
        }
        onClick={() => setProblem(onForward(request))}
      >
        <ForwardIcon size={14} />
        <span>Forward now</span>
      </Button>
      <ForwardBadge result={result} />
      {result?.error && <span className="text-xs text-err">{result.error}</span>}
      {result?.status !== undefined && (
        <span className="font-mono text-xs text-muted">{result.latencyMs} ms</span>
      )}
      {problem && (
        <span role="alert" className="text-xs text-err">
          {problem}
        </span>
      )}
    </span>
  );
}
