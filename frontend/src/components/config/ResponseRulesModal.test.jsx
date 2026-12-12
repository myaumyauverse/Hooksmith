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
      bin={{ response: RESPONSE }}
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
  it('fills the form from a preset and saves it', async () => {
    updateBin.mockResolvedValue({ bin: { slug: 'abc', response: RESPONSE } });
    const { user } = renderModal();
    await user.click(screen.getByRole('button', { name: '429 rate limited' }));
    expect(screen.getByLabelText('Status code')).toHaveValue('429');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(updateBin).toHaveBeenCalledWith(
      'abc',
      {
        response: {
          status: 429,
          body: '{"error":"rate_limited","retry_after":30}',
          headers: [{ key: 'Retry-After', value: '30' }],
        },
      },
      'tok',
    );
  });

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

  it('requires a content type in type/subtype form', async () => {
    const { user } = renderModal();
    const type = screen.getByLabelText('Content type');
    await user.clear(type);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Content type is required')).toBeInTheDocument();
    await user.type(type, 'json');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText(/type\/subtype/)).toBeInTheDocument();
    expect(type).toHaveAttribute('aria-invalid', 'true');
    expect(updateBin).not.toHaveBeenCalled();
  });

  it('refuses a body over 100KB before sending it', async () => {
    const { user } = renderModal();
    const body = screen.getByLabelText('Body');
    // fireEvent-free: paste is one input event, typing 100K characters would be slow.
    await user.clear(body);
    body.focus();
    await user.paste('x'.repeat(100 * 1024 + 1));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Body must be at most 100KB')).toBeInTheDocument();
    expect(updateBin).not.toHaveBeenCalled();
  });

  it('disables Save while saving, so a double click sends one request', async () => {
    let finish;
    updateBin.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { user, onSaved } = renderModal();
    await user.click(screen.getByRole('button', { name: '500' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const saving = screen.getByRole('button', { name: 'Saving…' });
    expect(saving).toBeDisabled();
    await user.click(saving);
    expect(updateBin).toHaveBeenCalledTimes(1);
    finish({ bin: { response: { ...RESPONSE, status: 500 } } });
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  });

  it('shows a rate-limit error with the wait time and keeps the form open', async () => {
    updateBin.mockRejectedValue(
      new ApiError(429, 'RATE_LIMITED', 'Too many requests. Try again in 20 seconds.', {}, 20),
    );
    const { user, onClose } = renderModal();
    await user.click(screen.getByRole('button', { name: '500' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 20 seconds');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('closes on Escape and on Cancel without saving', async () => {
    const { user, onClose } = renderModal();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(updateBin).not.toHaveBeenCalled();
  });

  it('adds a custom header and turns CORS off on the Headers tab', async () => {
    updateBin.mockResolvedValue({ bin: { slug: 'abc' } });
    const { user, onClose } = renderModal();
    await user.click(screen.getByRole('tab', { name: 'Headers' }));
    await user.click(screen.getByRole('button', { name: 'Add header' }));
    await user.type(screen.getByLabelText('Header 1 name'), 'X-Trace');
    await user.type(screen.getByLabelText('Header 1 value'), 'abc');
    await user.click(screen.getByLabelText(/Allow cross-origin requests/));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateBin).toHaveBeenCalledWith(
      'abc',
      { response: { cors: false, headers: [{ key: 'X-Trace', value: 'abc' }] } },
      'tok',
    );
  });

  it('rejects a reserved header name next to the row', async () => {
    const { user } = renderModal();
    await user.click(screen.getByRole('tab', { name: 'Headers' }));
    await user.click(screen.getByRole('button', { name: 'Add header' }));
    await user.type(screen.getByLabelText('Header 1 name'), 'Content-Length');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText(/Set by the server/)).toBeInTheDocument();
    expect(updateBin).not.toHaveBeenCalled();
  });

  it('removes a header row', async () => {
    renderModal({ bin: { response: { ...RESPONSE, headers: [{ key: 'X-Old', value: '1' }] } } });
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Headers' }));
    expect(screen.getByLabelText('Header 1 name')).toHaveValue('X-Old');
    await user.click(screen.getByRole('button', { name: 'Remove header 1' }));
    expect(screen.queryByLabelText('Header 1 name')).not.toBeInTheDocument();
  });

  it('saves a delay with jitter on the Delay tab', async () => {
    updateBin.mockResolvedValue({ bin: { slug: 'abc' } });
    const { user, onClose } = renderModal();
    await user.click(screen.getByRole('tab', { name: 'Delay' }));
    const delay = screen.getByLabelText('Delay (ms)');
    await user.clear(delay);
    await user.type(delay, '2000');
    const jitter = screen.getByLabelText('Jitter (%)');
    await user.clear(jitter);
    await user.type(jitter, '10');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateBin).toHaveBeenCalledWith(
      'abc',
      { response: { delayMs: 2000, jitterPct: 10 } },
      'tok',
    );
  });

  it('switches to the tab that has the error when saving fails', async () => {
    const { user } = renderModal();
    await user.click(screen.getByRole('tab', { name: 'Delay' }));
    const delay = screen.getByLabelText('Delay (ms)');
    await user.clear(delay);
    await user.type(delay, '99999');
    await user.click(screen.getByRole('tab', { name: 'Basic' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('tab', { name: 'Delay' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Delay must be 0 to 30000 ms')).toBeInTheDocument();
  });

  it('saves chaos settings on the Chaos tab', async () => {
    updateBin.mockResolvedValue({ bin: { slug: 'abc' } });
    const { user, onClose } = renderModal({
      bin: {
        response: RESPONSE,
        chaos: { failFirstN: 0, failRatePct: 0, failStatus: 503, hits: 4 },
      },
    });
    await user.click(screen.getByRole('tab', { name: 'Chaos' }));
    expect(screen.getByText(/restarts the count/)).toBeInTheDocument();
    const firstN = screen.getByLabelText('Fail the first N requests');
    await user.clear(firstN);
    await user.type(firstN, '2');
    await user.click(screen.getByLabelText('Drop the connection instead'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateBin).toHaveBeenCalledWith(
      'abc',
      { chaos: { failFirstN: 2, dropConnection: true } },
      'tok',
    );
  });

  it('validates the chaos fields', async () => {
    const { user } = renderModal();
    await user.click(screen.getByRole('tab', { name: 'Chaos' }));
    const status = screen.getByLabelText('Fail with status');
    await user.clear(status);
    await user.type(status, '200');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Fail status must be 400 to 599')).toBeInTheDocument();
    expect(updateBin).not.toHaveBeenCalled();
  });

  it('previews the template against the latest request and saves the flag', async () => {
    updateBin.mockResolvedValue({ bin: { response: { ...RESPONSE, templating: true } } });
    const latestRequest = { seq: 4, method: 'POST', parsedBody: { id: 'evt_1' } };
    const { user } = renderModal({ latestRequest });
    await user.click(screen.getByRole('tab', { name: 'Template' }));
    const body = screen.getByLabelText('Body');
    await user.clear(body);
    // userEvent treats { and [ as key descriptors, so they are typed doubled.
    await user.type(body, '{{{{request.body.id}} #{{{{hit}}');
    const preview = screen.getByLabelText('Template preview');
    expect(preview).toHaveTextContent('{{request.body.id}} #{{hit}}');
    await user.click(screen.getByLabelText('Fill in {{ }} placeholders'));
    expect(preview).toHaveTextContent('evt_1 #4');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(updateBin).toHaveBeenCalledWith(
        'abc',
        { response: { body: '{{request.body.id}} #{{hit}}', templating: true } },
        'tok',
      ),
    );
  });

  it('asks for a request when there is nothing to preview', async () => {
    const { user } = renderModal();
    await user.click(screen.getByRole('tab', { name: 'Template' }));
    expect(screen.getByText('Send a request to this bin to see a preview.')).toBeInTheDocument();
  });
});
