import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DiffModal from './DiffModal.jsx';
import { diffRequests } from '../../api/endpoints.js';

vi.mock('../../api/endpoints.js', () => ({ diffRequests: vi.fn() }));

const a = { id: 'a1', seq: 1 };
const b = { id: 'b2', seq: 2 };
const empty = { added: [], removed: [], changed: [], unchanged: [] };

const sample = {
  changed: [{ path: 'data.object.amount', from: 999, to: 1099 }],
  added: [{ path: 'data.object.coupon', value: 'SAVE10' }],
  removed: [{ path: 'legacy', value: true }],
  unchanged: [{ path: 'data.object.id', value: 'pi_1' }],
  headerDiff: { ...empty, added: [{ path: 'x-extra', value: 'yes' }] },
};

beforeEach(() => {
  diffRequests.mockReset();
});

describe('DiffModal', () => {
  it('asks for the diff of the two requests and shows a colored tree', async () => {
    diffRequests.mockResolvedValue(sample);
    render(<DiffModal slug="abc" a={a} b={b} onClose={() => {}} />);

    expect(diffRequests).toHaveBeenCalledWith('abc', 'a1', 'b2', expect.anything());
    expect(screen.getByRole('heading', { name: 'Compare #1 → #2' })).toBeInTheDocument();
    const body = await screen.findByRole('region', { name: 'Body' });
    expect(body.querySelector('[data-status="changed"]').textContent).toMatch(/amount.*999.*1099/);
    expect(body.querySelector('[data-status="added"]').textContent).toContain('"SAVE10"');
    expect(body.querySelector('[data-status="removed"]').textContent).toContain('legacy');
    const headers = screen.getByRole('region', { name: 'Headers' });
    expect(headers.querySelector('[data-status="added"]').textContent).toContain('x-extra');
  });

  it('hides unchanged values until asked', async () => {
    diffRequests.mockResolvedValue(sample);
    const user = userEvent.setup();
    const { container } = render(<DiffModal slug="abc" a={a} b={b} onClose={() => {}} />);
    await screen.findByRole('region', { name: 'Body' });
    expect(container.querySelector('[data-status="unchanged"]')).toBeNull();

    await user.click(screen.getByLabelText('Show unchanged'));

    expect(container.querySelector('[data-status="unchanged"]').textContent).toContain('pi_1');
  });

  it('says when nothing differs', async () => {
    diffRequests.mockResolvedValue({ ...empty, headerDiff: empty });
    render(<DiffModal slug="abc" a={a} b={b} onClose={() => {}} />);
    expect(await screen.findByText('The bodies are the same.')).toBeInTheDocument();
    expect(screen.getByText('The headers are the same.')).toBeInTheDocument();
  });

  it('renders keys and values as text, never as HTML', async () => {
    // No dots: a dot in a key is shown as a nesting level (see docs/BACKLOG.md).
    const evil = '<img src=x onerror=alert(1)>';
    diffRequests.mockResolvedValue({
      ...empty,
      added: [{ path: evil, value: evil }],
      headerDiff: empty,
    });
    const { container } = render(<DiffModal slug="abc" a={a} b={b} onClose={() => {}} />);
    await screen.findByRole('region', { name: 'Body' });
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain(evil);
  });

  it('shows an error and closes on Escape', async () => {
    diffRequests.mockRejectedValue(new Error('Request not found in this bin'));
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<DiffModal slug="abc" a={a} b={b} onClose={onClose} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Request not found in this bin');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});
