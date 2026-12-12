import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DeleteBinModal from './DeleteBinModal.jsx';
import { deleteBin } from '../../api/endpoints.js';
import { ApiError } from '../../api/client.js';

vi.mock('../../api/endpoints.js', () => ({ deleteBin: vi.fn() }));

const setup = () => {
  const onDeleted = vi.fn();
  const onClose = vi.fn();
  render(
    <DeleteBinModal slug="abc123" manageToken="tok" onClose={onClose} onDeleted={onDeleted} />,
  );
  return { onDeleted, onClose, user: userEvent.setup() };
};
const deleteButton = () => screen.getByRole('button', { name: 'Delete bin' });

describe('DeleteBinModal', () => {
  beforeEach(() => deleteBin.mockReset());

  it('stays disabled until the bin id is typed exactly (case and spaces ignored)', async () => {
    const { user } = setup();
    const input = screen.getByLabelText(/to confirm/);
    expect(deleteButton()).toBeDisabled();
    await user.type(input, 'abc12');
    expect(deleteButton()).toBeDisabled();
    await user.type(input, '3 ');
    expect(deleteButton()).toBeEnabled();
    await user.clear(input);
    await user.type(input, 'ABC123');
    expect(deleteButton()).toBeEnabled();
  });

  it('deletes with the manage token and reports what went', async () => {
    deleteBin.mockResolvedValue({ deleted: { requests: 4, jobs: 1 } });
    const { user, onDeleted } = setup();
    await user.type(screen.getByLabelText(/to confirm/), 'abc123{Enter}');
    expect(deleteBin).toHaveBeenCalledWith('abc123', 'tok');
    expect(onDeleted).toHaveBeenCalledWith({ requests: 4, jobs: 1 });
  });

  it('pressing Enter before the id matches does nothing', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(/to confirm/), 'nope{Enter}');
    expect(deleteBin).not.toHaveBeenCalled();
  });

  it('shows the error and lets the owner try again', async () => {
    deleteBin.mockRejectedValueOnce(
      new ApiError(429, 'RATE_LIMITED', 'Too many requests. Try again in 30 seconds.'),
    );
    const { user, onDeleted } = setup();
    await user.type(screen.getByLabelText(/to confirm/), 'abc123');
    await user.click(deleteButton());
    expect(screen.getByRole('alert')).toHaveTextContent('Try again in 30 seconds');
    expect(onDeleted).not.toHaveBeenCalled();
    expect(deleteButton()).toBeEnabled();
  });

  it('treats an already-deleted bin (404) as done', async () => {
    deleteBin.mockRejectedValueOnce(new ApiError(404, 'BIN_NOT_FOUND', 'gone'));
    const { user, onDeleted } = setup();
    await user.type(screen.getByLabelText(/to confirm/), 'abc123');
    await user.click(deleteButton());
    expect(onDeleted).toHaveBeenCalledWith({ requests: 0, jobs: 0 });
  });

  it('Cancel and Escape close without deleting', async () => {
    const { user, onClose } = setup();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(deleteBin).not.toHaveBeenCalled();
  });
});
