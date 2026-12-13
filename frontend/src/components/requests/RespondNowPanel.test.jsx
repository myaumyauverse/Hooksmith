import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RespondNowPanel from './RespondNowPanel.jsx';
import { ToastProvider } from '../common/Toast.jsx';

function renderPanel(props) {
  return render(
    <ToastProvider>
      <RespondNowPanel {...props} />
    </ToastProvider>,
  );
}

describe('RespondNowPanel', () => {
  it('renders nothing when request is not pending', () => {
    renderPanel({
      request: { id: 'req1', pending: false },
      manageToken: 'tok',
    });
    expect(screen.queryByRole('region', { name: 'Respond now' })).toBeNull();
  });

  it('shows view-only message without manage token', () => {
    renderPanel({
      request: {
        id: 'req1',
        pending: true,
        pendingUntil: new Date(Date.now() + 8000).toISOString(),
      },
      manageToken: null,
    });
    expect(screen.getByText(/Caller waiting for response/)).toBeInTheDocument();
    expect(screen.getByText(/remaining before bin default fallback/)).toBeInTheDocument();
    expect(screen.getByText(/View-only mode/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Respond now' })).toBeNull();
  });

  it('applies quick presets (200/400/500) and sends manual response', async () => {
    const updated = { id: 'req1', pending: false, responseStatus: 500 };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ request: updated }), { status: 200 }));
    const onResponded = vi.fn();

    renderPanel({
      request: {
        id: 'req1',
        pending: true,
        pendingUntil: new Date(Date.now() + 10_000).toISOString(),
      },
      manageToken: 'secret-token',
      onResponded,
    });

    await userEvent.click(screen.getByRole('button', { name: '500 Error' }));
    expect(screen.getByLabelText('Status')).toHaveValue(500);
    expect(screen.getByLabelText('Body')).toHaveValue('{"error":"simulated_failure"}');

    await userEvent.click(screen.getByRole('button', { name: 'Add header' }));
    await userEvent.type(screen.getByLabelText('Response header 1 name'), 'X-Test');
    await userEvent.type(screen.getByLabelText('Response header 1 value'), 'manual');

    await userEvent.click(screen.getByRole('button', { name: 'Respond now' }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/api/requests/req1/respond');
    expect(init.headers['X-Manage-Token']).toBe('secret-token');
    expect(JSON.parse(init.body)).toEqual({
      status: 500,
      contentType: 'application/json',
      body: '{"error":"simulated_failure"}',
      headers: [{ key: 'X-Test', value: 'manual' }],
    });
    expect(onResponded).toHaveBeenCalledWith(updated);
  });

  it('shows server error alert when request already timed out (409)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'RESPONSE_ALREADY_SENT',
            message: 'This request has already been answered',
          },
        }),
        { status: 409 },
      ),
    );

    renderPanel({
      request: {
        id: 'req1',
        pending: true,
        pendingUntil: new Date(Date.now() + 5000).toISOString(),
      },
      manageToken: 'secret-token',
    });

    await userEvent.click(screen.getByRole('button', { name: 'Respond now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already been answered');
  });
});
