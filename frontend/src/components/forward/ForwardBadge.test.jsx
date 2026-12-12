import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import ForwardBadge from './ForwardBadge.jsx';

describe('ForwardBadge', () => {
  it('shows nothing when the request was not forwarded', () => {
    const { container } = render(<ForwardBadge result={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('shows pending, a status with latency, and a failure reason', () => {
    const { rerender } = render(<ForwardBadge result={{ pending: true }} />);
    expect(screen.getByText('⇢ …')).toBeInTheDocument();
    rerender(<ForwardBadge result={{ status: 500, latencyMs: 40 }} />);
    expect(screen.getByText('⇢ 500')).toHaveAttribute(
      'title',
      expect.stringMatching(/500 in 40 ms/),
    );
    rerender(<ForwardBadge result={{ error: 'Blocked', latencyMs: 2 }} />);
    expect(screen.getByText('⇢ failed')).toHaveAttribute('title', 'Forward failed: Blocked');
  });
});
