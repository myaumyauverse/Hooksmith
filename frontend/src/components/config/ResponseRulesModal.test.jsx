import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ResponseRulesModal from './ResponseRulesModal.jsx';
import { updateBin } from '../../api/endpoints.js';
import { ApiError } from '../../api/client.js';

vi.mock('../../api/endpoints.js', () => ({ updateBin: vi.fn() }));

const RESPONSE = { status: 200, contentType: 'application/json', body: '{"ok":true}' };

function renderModal(props = {}) {
  const user = userEvent.setup();
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(
    <ResponseRulesModal
      slug="abc"
      manageToken="tok"
      response={RESPONSE}
      onClose={onClose}
      onSaved={onSaved}
      {...props}
    />,
  );
  return { user, onClose, onSaved };
}

// Block body: a value returned from beforeEach would be run as a teardown (see PROBLEMS_SOLVED.md).
beforeEach(() => {
  vi.clearAllMocks();
});

describe('ResponseRulesModal', () => {
  it('shows the current values', () => {
    renderModal();
    expect(screen.getByLabelText('Status code')).toHaveValue('200');
    expect(screen.getByLabelText('Content type')).toHaveValue('application/json');
    expect(screen.getByLabelText('Body')).toHaveValue('{"ok":true}');
  });

  it('blocks saving an invalid status and shows why', async () => {
    const { user, onClose } = renderModal();
    const status = screen.getByLabelText('Status code');
    await user.clear(status);
    await user.type(status, '700');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText(/whole number from 200 to 599/)).toBeInTheDocument();
    expect(status).toHaveAttribute('aria-invalid', 'true');
    expect(updateBin).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('saves only the changed fields with the manage token, then closes', async () => {
    const saved = { slug: 'abc', response: { ...RESPONSE, status: 500, body: 'down' } };
    updateBin.mockResolvedValue({ bin: saved });
    const { user, onClose, onSaved } = renderModal();
    await user.click(screen.getByRole('button', { name: '500' }));
    const body = screen.getByLabelText('Body');
    await user.clear(body);
    await user.type(body, 'down');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateBin).toHaveBeenCalledWith(
      'abc',
      { response: { status: 500, body: 'down' } },
      'tok',
    );
    expect(onSaved).toHaveBeenCalledWith(saved);
  });

  it('closes without a request when nothing changed', async () => {
    const { user, onClose, onSaved } = renderModal();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClose).toHaveBeenCalled();
    expect(updateBin).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('shows a server field error under that field', async () => {
    updateBin.mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed', [
        { path: 'response.contentType', message: 'must look like type/subtype' },
      ]),
    );
    const { user, onClose } = renderModal();
    await user.click(screen.getByRole('button', { name: '404' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('must look like type/subtype')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('explains a rejected manage token', async () => {
    updateBin.mockRejectedValue(new ApiError(403, 'INVALID_MANAGE_TOKEN', 'nope'));
    const { user } = renderModal();
    await user.click(screen.getByRole('button', { name: '503' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/manage token/);
  });

  it('closes on Escape and on Cancel without saving', async () => {
    const { user, onClose } = renderModal();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(updateBin).not.toHaveBeenCalled();
  });
});
