import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ReplayPanel from './ReplayPanel.jsx';
import { replayRequest } from '../../api/endpoints.js';

vi.mock('../../api/endpoints.js', () => ({ replayRequest: vi.fn() }));

beforeEach(() => {
  replayRequest.mockReset();
  localStorage.clear();
});

const request = { id: 'r1', method: 'POST', rawBody: '{"a":1}', replayHistory: [] };
const renderPanel = (props = {}) =>
  render(<ReplayPanel request={request} slug="abc" manageToken="tok" {...props} />);

const target = () => screen.getByLabelText('Send to');

describe('ReplayPanel', () => {
  it('is disabled without the manage token', () => {
    renderPanel({ manageToken: undefined });
    expect(screen.getByRole('button', { name: 'Replay' })).toBeDisabled();
    expect(screen.getByText(/Only the browser that created this bin/)).toBeInTheDocument();
  });

  it('refuses a non-http URL before calling the API', async () => {
    renderPanel();
    await userEvent.clear(target());
    await userEvent.type(target(), 'ftp://x');
    await userEvent.click(screen.getByRole('button', { name: 'Replay' }));
    expect(screen.getByRole('alert')).toHaveTextContent('http:// or https://');
    expect(replayRequest).not.toHaveBeenCalled();
  });

  it('sends header and body overrides and shows the result as text', async () => {
    replayRequest.mockResolvedValue({
      status: 201,
      latencyMs: 8,
      headers: { 'x-a': 'b' },
      bodySnippet: '<img src=x onerror=alert(1)>',
      error: null,
    });
    const onReplayed = vi.fn();
    const { container } = renderPanel({ onReplayed });
    await userEvent.clear(target());
    await userEvent.type(target(), 'http://localhost:4000/hook');
    await userEvent.click(screen.getByRole('button', { name: 'Add header' }));
    await userEvent.type(screen.getByLabelText('Header 1 name'), 'X-Test');
    await userEvent.type(screen.getByLabelText('Header 1 value'), 'yes');
    await userEvent.click(screen.getByLabelText('Send a different body'));
    const bodyBox = screen.getByLabelText('Body to send');
    expect(bodyBox).toHaveValue('{"a":1}');
    await userEvent.clear(bodyBox);
    await userEvent.type(bodyBox, 'new');
    await userEvent.click(screen.getByRole('button', { name: 'Replay' }));

    expect(replayRequest).toHaveBeenCalledWith(
      'r1',
      {
        targetUrl: 'http://localhost:4000/hook',
        overrideHeaders: { 'X-Test': 'yes' },
        overrideBody: 'new',
      },
      'tok',
      expect.anything(),
    );
    const card = await screen.findByRole('region', { name: 'Replay result' });
    expect(card).toHaveTextContent('201');
    expect(card).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(container.querySelector('img')).toBeNull();
    expect(onReplayed).toHaveBeenCalled();
  });

  it('explains a refused connection', async () => {
    replayRequest.mockResolvedValue({
      status: null,
      latencyMs: 3,
      headers: {},
      bodySnippet: '',
      error: { code: 'ECONNREFUSED', message: 'connect ECONNREFUSED' },
    });
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Replay' }));
    const card = await screen.findByRole('region', { name: 'Replay result' });
    expect(card).toHaveTextContent('ECONNREFUSED');
    expect(card).toHaveTextContent('Is your app running?');
  });

  it('shows the server message when a blocked target has no hint', async () => {
    replayRequest.mockResolvedValue({
      status: null,
      latencyMs: 1,
      headers: {},
      bodySnippet: '',
      error: { code: 'BLOCKED_TARGET', message: 'target resolves to a private address (10.0.0.1)' },
    });
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Replay' }));
    expect(await screen.findByText(/private address \(10\.0\.0\.1\)/)).toBeInTheDocument();
  });

  it('shows an API refusal', async () => {
    replayRequest.mockRejectedValue(new Error('Manage token does not match this bin'));
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Replay' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Manage token does not match');
  });

  it('remembers the last target URL for the bin', async () => {
    replayRequest.mockResolvedValue({
      status: 200,
      latencyMs: 1,
      headers: {},
      bodySnippet: '',
      error: null,
    });
    const { unmount } = renderPanel();
    await userEvent.clear(target());
    await userEvent.type(target(), 'http://localhost:9000/x');
    await userEvent.click(screen.getByRole('button', { name: 'Replay' }));
    await screen.findByRole('region', { name: 'Replay result' });
    unmount();
    renderPanel();
    expect(target()).toHaveValue('http://localhost:9000/x');
  });
});
