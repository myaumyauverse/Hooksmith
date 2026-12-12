// Why: the inspector's "Forward now" button and the last result for this request.
import { useState } from 'react';
import Button from '../common/Button.jsx';
import ForwardBadge from './ForwardBadge.jsx';

export default function ForwardNow({ request, target, result, onForward }) {
  const [problem, setProblem] = useState(null);
  if (!onForward) return null;
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        variant="secondary"
        disabled={!target || result?.pending}
        title={
          target
            ? `Send this request to ${target} from this browser`
            : 'Set a target in Forward first'
        }
        onClick={() => setProblem(onForward(request))}
      >
        Forward now
      </Button>
      <ForwardBadge result={result} />
      {result?.error && <span className="text-xs text-red-600">{result.error}</span>}
      {result?.status !== undefined && (
        <span className="text-xs text-slate-500">{result.latencyMs} ms</span>
      )}
      {problem && (
        <span role="alert" className="text-xs text-red-600">
          {problem}
        </span>
      )}
    </span>
  );
}
