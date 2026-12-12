import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ShareModal from './ShareModal.jsx';
import { ToastProvider } from '../common/Toast.jsx';

const TOKEN = 'c3'.repeat(32);
const renderModal = (props) =>
  render(
    <ToastProvider>
      <ShareModal slug="abc" origin="https://ui.test" onClose={vi.fn()} {...props} />
    </ToastProvider>,
  );

describe('ShareModal', () => {
  it('shows the view and edit links with a warning when this browser has the token', () => {
    renderModal({ manageToken: TOKEN });
    expect(screen.getByTestId('share-view')).toHaveValue('https://ui.test/b/abc');
    expect(screen.getByTestId('share-edit')).toHaveValue(`https://ui.test/b/abc#manage=${TOKEN}`);
    expect(screen.getByRole('note')).toHaveTextContent(/full control|change or clear/);
  });

  it('shows only the view link without a token', () => {
    renderModal({});
    expect(screen.getByTestId('share-view')).toBeInTheDocument();
    expect(screen.queryByTestId('share-edit')).toBeNull();
    expect(screen.getByText(/no edit link/)).toBeInTheDocument();
  });

  it('copies the edit link', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    renderModal({ manageToken: TOKEN });
    await user.click(screen.getAllByRole('button', { name: 'Copy' })[1]);
    expect(writeText).toHaveBeenCalledWith(`https://ui.test/b/abc#manage=${TOKEN}`);
  });

  it('closes on Escape', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderModal({ onClose });
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});
