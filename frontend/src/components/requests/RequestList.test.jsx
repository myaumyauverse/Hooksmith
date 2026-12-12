import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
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
    const rows = within(screen.getByRole('list', { name: 'Captured requests' })).getAllByRole(
      'button',
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('POST');
    expect(rows[0]).toHaveTextContent('/orders');
    expect(rows[1]).toHaveAttribute('aria-current', 'true');
    await userEvent.click(rows[0]);
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('renders paths and methods from senders as text, never as markup', () => {
    const evil = [
      {
        id: 'x',
        seq: 3,
        method: 'POST',
        path: '/<img src=x onerror=alert(1)>',
        sizeBytes: 1,
        receivedAt: new Date(),
      },
    ];
    const { container } = render(<RequestList requests={evil} onSelect={() => {}} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText(/<img src=x/)).toBeInTheDocument();
  });

  it('shows the sequence number of each request', () => {
    render(<RequestList requests={reqs} onSelect={() => {}} />);
    const rows = within(screen.getByRole('list', { name: 'Captured requests' })).getAllByRole(
      'button',
    );
    expect(rows[0]).toHaveTextContent('#2');
    expect(rows[1]).toHaveTextContent('#1');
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

describe('RequestList: quick filter and keyboard', () => {
  const three = [
    { id: 'c', seq: 3, method: 'POST', path: '/pay', responseStatus: 500, receivedAt: new Date() },
    ...reqs,
  ];
  const rowsIn = () =>
    within(screen.getByRole('list', { name: 'Captured requests' })).getAllByRole('button');

  it('filters rows in the browser and says when nothing matches', async () => {
    const user = userEvent.setup();
    render(<RequestList requests={three} onSelect={() => {}} />);
    await user.type(screen.getByLabelText('Filter requests'), 'post 500');
    expect(rowsIn()).toHaveLength(1);
    expect(rowsIn()[0]).toHaveTextContent('/pay');
    await user.clear(screen.getByLabelText('Filter requests'));
    await user.type(screen.getByLabelText('Filter requests'), 'delete');
    expect(screen.getByText(/No requests match/)).toBeInTheDocument();
  });

  it('Escape clears the filter', async () => {
    const user = userEvent.setup();
    render(<RequestList requests={three} onSelect={() => {}} />);
    const input = screen.getByLabelText('Filter requests');
    await user.type(input, 'pay');
    await user.keyboard('{Escape}');
    expect(input).toHaveValue('');
    expect(rowsIn()).toHaveLength(3);
  });

  it('j and k move the selection through the shown rows', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const { rerender } = render(<RequestList requests={three} onSelect={onSelect} />);
    await user.keyboard('j');
    expect(onSelect).toHaveBeenLastCalledWith('c'); // nothing selected yet: first row
    rerender(<RequestList requests={three} selectedId="c" onSelect={onSelect} />);
    await user.keyboard('j');
    expect(onSelect).toHaveBeenLastCalledWith('b');
    rerender(<RequestList requests={three} selectedId="b" onSelect={onSelect} />);
    await user.keyboard('k');
    expect(onSelect).toHaveBeenLastCalledWith('c');
    onSelect.mockClear();
    rerender(<RequestList requests={three} selectedId="c" onSelect={onSelect} />);
    await user.keyboard('k'); // already at the top
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('"/" focuses the filter without typing a slash into it', async () => {
    const user = userEvent.setup();
    render(<RequestList requests={three} onSelect={() => {}} />);
    await user.keyboard('/');
    const input = screen.getByLabelText('Filter requests');
    expect(input).toHaveFocus();
    expect(input).toHaveValue('');
  });

  it('ignores j/k while typing in the filter, with modifiers, or with a dialog open', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<RequestList requests={three} onSelect={onSelect} />);
    await user.type(screen.getByLabelText('Filter requests'), 'j');
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'j', ctrlKey: true });
    expect(onSelect).not.toHaveBeenCalled();
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.appendChild(dialog);
    fireEvent.keyDown(document.body, { key: 'j' });
    expect(onSelect).not.toHaveBeenCalled();
    dialog.remove();
  });
});

describe('RequestList: unread', () => {
  it('marks unread rows', () => {
    render(<RequestList requests={reqs} unreadIds={new Set(['b'])} onSelect={() => {}} />);
    expect(screen.getAllByLabelText('unread')).toHaveLength(1);
  });
});
