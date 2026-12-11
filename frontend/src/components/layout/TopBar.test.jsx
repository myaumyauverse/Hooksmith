import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import TopBar from './TopBar.jsx';
import { ToastProvider } from '../common/Toast.jsx';

const URL = 'http://localhost:5000/hook/abc';

function renderBar() {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <ToastProvider>
        <TopBar hookUrl={URL} />
      </ToastProvider>
    </MemoryRouter>,
  );
  return user;
}

describe('TopBar', () => {
  it('copies the hook URL and confirms it', async () => {
    const user = renderBar();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(write).toHaveBeenCalledWith(URL);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('tells the user when copying fails', async () => {
    const user = renderBar();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Copy failed/);
  });
});
