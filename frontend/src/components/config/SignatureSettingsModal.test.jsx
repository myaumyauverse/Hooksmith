import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SignatureSettingsModal from './SignatureSettingsModal.jsx';
import { updateBin } from '../../api/endpoints.js';

vi.mock('../../api/endpoints.js', () => ({ updateBin: vi.fn() }));

beforeEach(() => {
  updateBin.mockReset();
});

const bin = { slug: 'abc', signature: { enabled: false, scheme: 'auto', hasSecret: false } };

const renderModal = (props = {}) => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(
    <SignatureSettingsModal
      slug="abc"
      manageToken="tok"
      bin={bin}
      onClose={onClose}
      onSaved={onSaved}
      {...props}
    />,
  );
  return { user, onClose, onSaved };
};

describe('SignatureSettingsModal', () => {
  it('saves the settings with the typed secret, then closes', async () => {
    const updated = { ...bin, signature: { enabled: true, hasSecret: true } };
    updateBin.mockResolvedValue({ bin: updated });
    const { user, onClose, onSaved } = renderModal();

    await user.click(screen.getByLabelText(/Check signatures/));
    await user.type(screen.getByLabelText('Secret'), 'whsec_x');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(updateBin).toHaveBeenCalledWith(
      'abc',
      { signature: expect.objectContaining({ enabled: true, scheme: 'auto', secret: 'whsec_x' }) },
      'tok',
    );
    expect(onSaved).toHaveBeenCalledWith(updated);
    expect(onClose).toHaveBeenCalled();
  });

  it('blocks a generic scheme without a header', async () => {
    const { user } = renderModal();
    await user.selectOptions(screen.getByLabelText('Scheme'), 'generic');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText(/needs the name of the header/)).toBeInTheDocument();
    expect(updateBin).not.toHaveBeenCalled();
  });

  it('hides the generic fields for GitHub and Stripe', async () => {
    const { user } = renderModal();
    await user.selectOptions(screen.getByLabelText('Scheme'), 'stripe');
    expect(screen.queryByLabelText('Header')).toBeNull();
  });

  it('can remove a saved secret', async () => {
    updateBin.mockResolvedValue({ bin });
    const { user } = renderModal({
      bin: { ...bin, signature: { ...bin.signature, hasSecret: true } },
    });
    expect(screen.getByText(/A secret is saved/)).toBeInTheDocument();
    await user.click(screen.getByLabelText('Remove the saved secret'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(updateBin.mock.calls[0][1].signature.secret).toBe('');
  });

  it('maps a server field error onto its field', async () => {
    updateBin.mockRejectedValue(
      Object.assign(new Error('Invalid'), {
        status: 400,
        details: [{ path: 'signature.prefix', message: 'must not contain line breaks' }],
      }),
    );
    const { user } = renderModal();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('must not contain line breaks')).toBeInTheDocument();
  });
});
