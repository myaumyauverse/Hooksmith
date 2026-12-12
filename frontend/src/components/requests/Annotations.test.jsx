import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Annotations, { parseTags } from './Annotations.jsx';
import { ToastProvider } from '../common/Toast.jsx';
import { deleteRequest, updateRequest } from '../../api/endpoints.js';

vi.mock('../../api/endpoints.js', () => ({ updateRequest: vi.fn(), deleteRequest: vi.fn() }));

const REQ = { id: 'r1', seq: 4, tags: ['a'], note: '', pinned: false };
const renderIt = (props = {}) => {
  const onChanged = vi.fn();
  const onDeleted = vi.fn();
  render(
    <ToastProvider>
      <Annotations
        request={REQ}
        manageToken="tok"
        onChanged={onChanged}
        onDeleted={onDeleted}
        {...props}
      />
    </ToastProvider>,
  );
  return { onChanged, onDeleted, user: userEvent.setup() };
};

beforeEach(() => vi.clearAllMocks());

describe('Annotations', () => {
  it('parses tags from commas and spaces', () => {
    expect(parseTags('Stripe, retry  stripe,,x')).toEqual(['stripe', 'retry', 'x']);
  });

  it('pins with the manage token and reports the update', async () => {
    updateRequest.mockResolvedValue({ request: { ...REQ, pinned: true } });
    const { user, onChanged } = renderIt();
    await user.click(screen.getByRole('button', { name: 'Pin' }));
    expect(updateRequest).toHaveBeenCalledWith('r1', { pinned: true }, 'tok');
    expect(onChanged).toHaveBeenCalledWith({ ...REQ, pinned: true });
  });

  it('saves tags and note together', async () => {
    updateRequest.mockResolvedValue({ request: REQ });
    const { user } = renderIt();
    await user.clear(screen.getByLabelText('Tags'));
    await user.type(screen.getByLabelText('Tags'), 'vip, retry');
    await user.type(screen.getByLabelText('Note'), 'check this');
    await user.click(screen.getByRole('button', { name: 'Save tags and note' }));
    expect(updateRequest).toHaveBeenCalledWith(
      'r1',
      { tags: ['vip', 'retry'], note: 'check this' },
      'tok',
    );
  });

  it('refuses a bad tag before calling the server', async () => {
    const { user } = renderIt();
    await user.type(screen.getByLabelText('Tags'), ', bad/tag');
    await user.click(screen.getByRole('button', { name: 'Save tags and note' }));
    expect(screen.getByRole('alert')).toHaveTextContent('bad/tag');
    expect(updateRequest).not.toHaveBeenCalled();
  });

  it('deletes after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    deleteRequest.mockResolvedValue({ deleted: 1, id: 'r1' });
    const { user, onDeleted } = renderIt();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(deleteRequest).toHaveBeenCalledWith('r1', 'tok');
    expect(onDeleted).toHaveBeenCalledWith('r1');
  });

  it('is read-only without a token, and hidden when there is nothing to show', () => {
    const { container } = render(
      <ToastProvider>
        <Annotations request={{ ...REQ, tags: [] }} />
      </ToastProvider>,
    );
    expect(container.querySelector('form')).toBeNull();
    render(
      <ToastProvider>
        <Annotations request={{ ...REQ, pinned: true, note: 'hi' }} />
      </ToastProvider>,
    );
    expect(screen.getByText('Pinned')).toBeInTheDocument();
    expect(screen.getByText('hi')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });
});
