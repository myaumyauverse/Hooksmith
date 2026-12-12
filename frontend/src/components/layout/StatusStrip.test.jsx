import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import StatusStrip, { chaosSummary } from './StatusStrip.jsx';

describe('StatusStrip', () => {
  it('shows mode, count, reply status, chaos and delay', () => {
    render(
      <StatusStrip
        mode="live"
        count={3}
        canManage
        bin={{ response: { status: 503, delayMs: 1500 }, chaos: { failRatePct: 20 } }}
      />,
    );
    expect(screen.getByTestId('status-mode')).toHaveTextContent('Live');
    expect(screen.getByTestId('status-count')).toHaveTextContent('3');
    expect(screen.getByTestId('status-response')).toHaveTextContent('503');
    expect(screen.getByTestId('status-chaos')).toHaveTextContent('20% fail');
    expect(screen.getByTestId('status-delay')).toHaveTextContent('1.5s');
    expect(screen.queryByText('View only')).toBeNull();
  });

  it('shows defaults and view-only state', () => {
    render(<StatusStrip mode="polling" count={0} bin={{}} canManage={false} />);
    expect(screen.getByTestId('status-mode')).toHaveTextContent('Polling');
    expect(screen.getByTestId('status-chaos')).toHaveTextContent('off');
    expect(screen.getByTestId('status-delay')).toHaveTextContent('none');
    expect(screen.getByText('View only')).toBeInTheDocument();
  });

  it('summarises chaos settings', () => {
    expect(chaosSummary({ failFirstN: 2, dropConnection: true })).toBe('first 2 fail, drop');
    expect(chaosSummary({ failRatePct: 0, failFirstN: 0 })).toBeNull();
  });
});
