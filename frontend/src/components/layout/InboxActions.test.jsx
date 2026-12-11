import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import InboxActions from './InboxActions.jsx';
import { clearRequests, sendTestWebhook } from '../../api/endpoints.js';

vi.mock('../../api/endpoints.js', () => ({ sendTestWebhook: vi.fn(), clearRequests: vi.fn() }));

describe('InboxActions', () => {
  it('sends the chosen preset and reports the new request', async () => {
    sendTestWebhook.mockResolvedValue({ request: { id: 'r1', seq: 3 } });
    const onSent = vi.fn();
    render(<InboxActions slug="abc" onSent={onSent} />);
    await userEvent.selectOptions(screen.getByLabelText('Test webhook preset'), 'github');
    await userEvent.click(screen.getByRole('button', { name: 'Send test webhook' }));
    expect(sendTestWebhook).toHaveBeenCalledWith('abc', 'github');
    expect(onSent).toHaveBeenCalledWith({ id: 'r1', seq: 3 });
  });

  it('hides Clear without a manage token', () => {
    render(<InboxActions slug="abc" />);
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });

  it('clears with the manage token after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    clearRequests.mockResolvedValue({ deleted: 2 });
    const onCleared = vi.fn();
    render(<InboxActions slug="abc" manageToken="tok" onCleared={onCleared} />);
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(clearRequests).toHaveBeenCalledWith('abc', 'tok');
    expect(onCleared).toHaveBeenCalled();
  });

  it('does nothing when the clear is not confirmed', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    clearRequests.mockClear();
    render(<InboxActions slug="abc" manageToken="tok" />);
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(clearRequests).not.toHaveBeenCalled();
  });
});
