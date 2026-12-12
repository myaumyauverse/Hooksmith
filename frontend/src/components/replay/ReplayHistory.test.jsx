import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import ReplayHistory, { outcomeColor } from './ReplayHistory.jsx';

const now = Date.parse('2026-01-01T00:10:00Z');

describe('ReplayHistory', () => {
  it('says when there are no replays', () => {
    render(<ReplayHistory history={[]} now={now} />);
    expect(screen.getByText('No replays yet.')).toBeInTheDocument();
  });

  it('lists entries newest first with status or error code', () => {
    render(
      <ReplayHistory
        now={now}
        history={[
          {
            targetUrl: 'http://a/',
            status: 200,
            latencyMs: 5,
            error: null,
            responseSnippet: 'first',
            replayedAt: '2026-01-01T00:00:00Z',
          },
          {
            targetUrl: 'http://b/',
            status: null,
            latencyMs: 10000,
            error: 'TIMEOUT',
            responseSnippet: '',
            replayedAt: '2026-01-01T00:09:00Z',
          },
        ]}
      />,
    );
    const items = within(screen.getByRole('list', { name: 'Replay history' })).getAllByRole(
      'listitem',
    );
    expect(items[0]).toHaveTextContent('TIMEOUT');
    expect(items[0]).toHaveTextContent('http://b/');
    expect(items[0]).toHaveTextContent('1m ago');
    expect(items[1]).toHaveTextContent('200');
    expect(items[1]).toHaveTextContent('5 ms');
  });

  it('colours outcomes', () => {
    expect(outcomeColor(204, null)).toContain('emerald');
    expect(outcomeColor(404, null)).toContain('amber');
    expect(outcomeColor(503, null)).toContain('red');
    expect(outcomeColor(null, 'ECONNREFUSED')).toContain('red');
  });
});
