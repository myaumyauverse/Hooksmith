import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import DiffTree from './DiffTree.jsx';
import { buildDiffTree, MAX_NODES } from '../../lib/diffTree.js';

const tree = (diff) => buildDiffTree(diff);
const rows = (container) => [...container.querySelectorAll('[data-status]')];

const DIFF = {
  changed: [{ path: 'data.amount', from: 100, to: 250 }],
  added: [{ path: 'data.coupon', value: 'SAVE10' }],
  removed: [{ path: 'livemode', value: false }],
  unchanged: [{ path: 'id', value: 'evt_1' }],
};

describe('DiffTree', () => {
  it('nests paths and marks each leaf with its status, for sighted and screen reader users', () => {
    const { container } = render(<DiffTree tree={tree(DIFF)} showUnchanged={false} />);
    const list = screen.getByRole('list', { name: 'Differences' });
    // "data" is a branch holding both of its changed children.
    const data = within(list).getByText('data').closest('details');
    expect(data).toHaveAttribute('open');
    expect(within(data).getByText('amount')).toBeInTheDocument();
    expect(within(data).getByText('coupon')).toBeInTheDocument();

    const byStatus = Object.fromEntries(rows(container).map((r) => [r.dataset.status, r]));
    expect(byStatus.changed).toHaveTextContent('100');
    expect(byStatus.changed).toHaveTextContent('changed to');
    expect(byStatus.changed).toHaveTextContent('250');
    expect(byStatus.added).toHaveTextContent('"SAVE10"');
    expect(byStatus.removed).toHaveTextContent('false');
    for (const status of ['changed', 'added', 'removed']) {
      expect(within(byStatus[status]).getByText(status)).toHaveClass('sr-only');
    }
  });

  it('hides unchanged entries unless asked, and shows them on request', () => {
    const { container, rerender } = render(<DiffTree tree={tree(DIFF)} showUnchanged={false} />);
    expect(rows(container).map((r) => r.dataset.status)).not.toContain('unchanged');
    rerender(<DiffTree tree={tree(DIFF)} showUnchanged />);
    expect(rows(container).map((r) => r.dataset.status)).toContain('unchanged');
    expect(screen.getByText('"evt_1"')).toBeInTheDocument();
  });

  it('hides a branch whose children are all unchanged', () => {
    const only = {
      changed: [{ path: 'a.x', from: 1, to: 2 }],
      unchanged: [{ path: 'b.y', value: 1 }],
    };
    render(<DiffTree tree={tree(only)} showUnchanged={false} />);
    expect(screen.getByText('a')).toBeInTheDocument();
    expect(screen.queryByText('b')).toBeNull();
  });

  it('says there are no differences, with a custom text when given', () => {
    const same = { unchanged: [{ path: 'a', value: 1 }] };
    const { rerender } = render(<DiffTree tree={tree(same)} showUnchanged={false} />);
    expect(screen.getByText('No differences')).toBeInTheDocument();
    rerender(<DiffTree tree={tree(same)} showUnchanged={false} emptyText="Headers match" />);
    expect(screen.getByText('Headers match')).toBeInTheDocument();
  });

  it('shows a whole-body change (empty path) as one row', () => {
    const { container } = render(
      <DiffTree
        tree={tree({ changed: [{ path: '', from: 'a', to: 'b' }] })}
        showUnchanged={false}
      />,
    );
    expect(screen.getByText('(whole body)')).toBeInTheDocument();
    expect(rows(container)).toHaveLength(1);
  });

  it('renders keys and values from senders as text, never as markup', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const { container } = render(
      <DiffTree
        tree={tree({ changed: [{ path: evil, from: evil, to: `<script>${evil}</script>` }] })}
        showUnchanged={false}
      />,
    );
    expect(container.querySelector('img, script')).toBeNull();
    expect(screen.getAllByText(new RegExp('<img src=x', 'i')).length).toBeGreaterThan(0);
  });

  it('shortens very long values', () => {
    const long = 'x'.repeat(5000);
    const { container } = render(
      <DiffTree tree={tree({ added: [{ path: 'big', value: long }] })} showUnchanged={false} />,
    );
    expect(rows(container)[0].textContent.length).toBeLessThan(400);
    expect(rows(container)[0]).toHaveTextContent('…');
  });

  it('never renders more than MAX_NODES leaves, and changes come first', () => {
    const many = {
      changed: Array.from({ length: 10 }, (_, i) => ({ path: `c${i}`, from: 0, to: 1 })),
      unchanged: Array.from({ length: MAX_NODES + 500 }, (_, i) => ({ path: `u${i}`, value: i })),
    };
    const { container } = render(<DiffTree tree={tree(many)} showUnchanged />);
    const shown = rows(container);
    expect(shown).toHaveLength(MAX_NODES);
    expect(shown.filter((r) => r.dataset.status === 'changed')).toHaveLength(10);
  });
});
