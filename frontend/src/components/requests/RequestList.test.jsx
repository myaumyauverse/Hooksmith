import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RequestList from './RequestList.jsx';

const reqs = [
  { id: 'b', seq: 2, method: 'POST', path: '/orders', sizeBytes: 10, receivedAt: new Date() },
  { id: 'a', seq: 1, method: 'GET', path: '/', sizeBytes: 0, receivedAt: new Date() },
];

describe('RequestList', () => {
  it('renders one row per request and reports selection', async () => {
    const onSelect = vi.fn();
    render(<RequestList requests={reqs} selectedId="a" onSelect={onSelect} />);
    const rows = screen.getAllByRole('button');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('POST');
    expect(rows[0]).toHaveTextContent('/orders');
    expect(rows[1]).toHaveAttribute('aria-current', 'true');
    await userEvent.click(rows[0]);
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('shows the hook URL when empty', () => {
    render(<RequestList requests={[]} hookUrl="http://x/hook/abc" onSelect={() => {}} />);
    expect(screen.getByText('Waiting for the first request')).toBeInTheDocument();
    expect(screen.getByText('http://x/hook/abc')).toBeInTheDocument();
  });

  it('shows loading and error states', () => {
    const { rerender } = render(<RequestList requests={[]} loading onSelect={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading requests');
    rerender(<RequestList requests={[]} error={new Error('boom')} onSelect={() => {}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('boom');
  });

  it('warns when polling fails while requests are already shown', () => {
    render(<RequestList requests={reqs} error={new Error('down')} onSelect={() => {}} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Connection lost, retrying…');
    // The technical reason stays available on hover for debugging.
    expect(alert).toHaveAttribute('title', 'down');
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('says the bin is gone instead of retrying after a 404', () => {
    const gone = Object.assign(new Error('not found'), { status: 404 });
    render(<RequestList requests={reqs} error={gone} onSelect={() => {}} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/no longer exists/);
  });

  it('keeps relative times current without new requests', () => {
    vi.useFakeTimers({ now: new Date('2026-01-01T12:00:00Z') });
    try {
      const one = [{ ...reqs[1], receivedAt: '2026-01-01T12:00:00Z' }];
      render(<RequestList requests={one} onSelect={() => {}} />);
      expect(screen.getByText('just now')).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(60_000));
      expect(screen.getByText('1m ago')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('notes the polling fallback, but says nothing when live', () => {
    const { rerender } = render(<RequestList requests={reqs} mode="live" onSelect={() => {}} />);
    expect(screen.queryByText('Updates every few seconds')).not.toBeInTheDocument();
    rerender(<RequestList requests={reqs} mode="polling" onSelect={() => {}} />);
    expect(screen.getByText('Updates every few seconds')).toBeInTheDocument();
  });
});
