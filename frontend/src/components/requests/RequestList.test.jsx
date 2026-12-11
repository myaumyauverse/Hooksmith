import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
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
});
