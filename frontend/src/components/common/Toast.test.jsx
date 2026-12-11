import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from './Toast.jsx';
import { useToast } from '../../hooks/useToast.js';

function Trigger({ tone }) {
  const { showToast } = useToast();
  return (
    <button type="button" onClick={() => showToast('Saved', tone)}>
      show
    </button>
  );
}

const renderToasts = (tone) =>
  render(
    <ToastProvider>
      <Trigger tone={tone} />
    </ToastProvider>,
  );

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('ToastProvider', () => {
  it('shows a toast and removes it after 3.5s', () => {
    renderToasts('success');
    fireEvent.click(screen.getByText('show'));
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    act(() => vi.advanceTimersByTime(3499));
    expect(screen.queryByText('Saved')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Saved')).toBeNull();
  });

  it('uses role=alert for errors', () => {
    renderToasts('error');
    fireEvent.click(screen.getByText('show'));
    expect(screen.getByRole('alert')).toHaveTextContent('Saved');
  });

  it('clears the timer when dismissed by hand', () => {
    renderToasts();
    fireEvent.click(screen.getByText('show'));
    expect(vi.getTimerCount()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Saved')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears every pending timer on unmount', () => {
    const { unmount } = renderToasts();
    fireEvent.click(screen.getByText('show'));
    fireEvent.click(screen.getByText('show'));
    expect(vi.getTimerCount()).toBe(2);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
