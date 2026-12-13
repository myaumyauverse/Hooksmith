import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import JsonTree from './JsonTree.jsx';

describe('JsonTree', () => {
  it('renders markup in keys and values as text, never as HTML', () => {
    const evil = '<img src=x onerror="window.__treePwned=1">';
    const { container } = render(<JsonTree value={{ [evil]: evil, s: '<script>x</script>' }} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByRole('list', { name: 'JSON body' })).toHaveTextContent('<script>x</script>');
    expect(window.__treePwned).toBeUndefined();
  });

  it('collapses and expands nested objects', async () => {
    render(<JsonTree value={{ a: { b: { c: { d: 1 } } } }} />);
    // Open to depth 2: root and "a" are open, "b" is collapsed with a summary.
    const b = screen.getByRole('button', { name: /"b"/ });
    expect(b).toHaveAttribute('aria-expanded', 'false');
    expect(b).toHaveTextContent('1 keys');
    await userEvent.click(b);
    expect(b).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /"c"/ })).toBeInTheDocument();
  });

  it('notes truncation when the node cap is hit', () => {
    render(<JsonTree value={Array.from({ length: 30 }, (_, i) => i)} maxNodes={5} />);
    expect(screen.getByText('+26 more (see Raw)')).toBeInTheDocument();
    expect(screen.getByText(/Large body/)).toBeInTheDocument();
  });

  it('copies a leaf value and template path', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    render(<JsonTree value={{ id: 'evt_1', data: { amount: 42 } }} />);
    await user.click(screen.getByRole('button', { name: 'Copy id' }));
    expect(writeText).toHaveBeenCalledWith('evt_1');
    await user.click(screen.getByRole('button', { name: 'Copy path data.amount' }));
    expect(writeText).toHaveBeenCalledWith('{{request.body.data.amount}}');
  });
});
