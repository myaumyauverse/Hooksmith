import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GettingStarted from './GettingStarted.jsx';
import { ToastProvider } from '../common/Toast.jsx';
import { sendTestWebhook } from '../../api/endpoints.js';

vi.mock('../../api/endpoints.js', () => ({ sendTestWebhook: vi.fn() }));

const URL_ = 'https://api.test/hook/abc';
const renderIt = (onSent = vi.fn()) => {
  render(
    <ToastProvider>
      <GettingStarted slug="abc" hookUrl={URL_} onSent={onSent} />
    </ToastProvider>,
  );
  return onSent;
};

beforeEach(() => vi.clearAllMocks());

describe('GettingStarted', () => {
  it('shows the hook URL and switches snippet languages', async () => {
    const user = userEvent.setup();
    renderIt();
    expect(screen.getByTestId('gs-hook-url')).toHaveTextContent(URL_);
    expect(screen.getByTestId('gs-snippet')).toHaveTextContent(`curl -X POST '${URL_}'`);
    await user.click(screen.getByRole('tab', { name: 'Python' }));
    expect(screen.getByTestId('gs-snippet')).toHaveTextContent(`requests.post("${URL_}"`);
    await user.click(screen.getByRole('tab', { name: 'fetch' }));
    expect(screen.getByTestId('gs-snippet')).toHaveTextContent(`fetch("${URL_}"`);
  });

  it('copies the visible snippet', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    renderIt();
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('curl -X POST'));
  });

  it('sends a sample webhook and reports it', async () => {
    const user = userEvent.setup();
    sendTestWebhook.mockResolvedValue({ request: { id: 'r1', seq: 1 } });
    const onSent = renderIt();
    await user.click(screen.getByRole('button', { name: 'GitHub sample' }));
    expect(sendTestWebhook).toHaveBeenCalledWith('abc', 'github');
    expect(onSent).toHaveBeenCalledWith({ id: 'r1', seq: 1 });
  });

  it('shows a toast when the sample fails', async () => {
    const user = userEvent.setup();
    sendTestWebhook.mockRejectedValue(new Error('server down'));
    renderIt();
    await user.click(screen.getByRole('button', { name: 'Stripe sample' }));
    expect(await screen.findByText(/server down/)).toBeInTheDocument();
  });
});
