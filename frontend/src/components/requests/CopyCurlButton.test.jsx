import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CopyCurlButton from './CopyCurlButton.jsx';
import { ToastContext } from '../../hooks/useToast.js';
import { getCurl } from '../../api/endpoints.js';

vi.mock('../../api/endpoints.js', () => ({ getCurl: vi.fn() }));

beforeEach(() => {
  getCurl.mockReset();
});

const renderButton = (showToast = vi.fn()) => {
  const user = userEvent.setup();
  render(
    <ToastContext.Provider value={{ showToast }}>
      <CopyCurlButton requestId="r1" slug="abc" />
    </ToastContext.Provider>,
  );
  return { user, showToast };
};

describe('CopyCurlButton', () => {
  it('fetches the command for this bin and copies it', async () => {
    const curl = `curl 'https://x/hook/abc' \\\n  --data-binary 'it'\\''s'`;
    getCurl.mockResolvedValue({ curl });
    const { user } = renderButton();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

    await user.click(screen.getByRole('button', { name: 'Copy as cURL' }));

    expect(getCurl).toHaveBeenCalledWith('r1', 'abc');
    expect(write).toHaveBeenCalledWith(curl);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('shows a toast when the server fails', async () => {
    getCurl.mockRejectedValue(new Error('Request not found in this bin'));
    const { user, showToast } = renderButton();
    await user.click(screen.getByRole('button', { name: 'Copy as cURL' }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/not found/), 'error');
  });
});
