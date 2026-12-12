import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SignaturePanel from './SignaturePanel.jsx';
import { verifySignature } from '../../api/endpoints.js';

vi.mock('../../api/endpoints.js', () => ({ verifySignature: vi.fn() }));

beforeEach(() => {
  verifySignature.mockReset();
});

const request = { id: 'r1', signature: { checked: false, valid: null, reason: null } };

describe('SignaturePanel', () => {
  it('shows the result stored on arrival', () => {
    render(
      <SignaturePanel
        request={{ ...request, signature: { checked: true, valid: false, reason: 'mismatch' } }}
        manageToken="tok"
      />,
    );
    expect(screen.getByText(/does not match/)).toBeInTheDocument();
  });

  it('verifies with a typed secret and scheme', async () => {
    verifySignature.mockResolvedValue({
      checked: true,
      valid: true,
      reason: null,
      scheme: 'github',
    });
    const user = userEvent.setup();
    render(<SignaturePanel request={request} manageToken="tok" />);

    await user.type(screen.getByLabelText(/Secret/), 's3cret');
    await user.selectOptions(screen.getByLabelText('Scheme'), 'github');
    await user.click(screen.getByRole('button', { name: 'Verify' }));

    expect(verifySignature).toHaveBeenCalledWith(
      'r1',
      { scheme: 'github', secret: 's3cret' },
      'tok',
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Valid github signature');
  });

  it('leaves the secret out when empty, so the saved one is used', async () => {
    verifySignature.mockResolvedValue({ checked: true, valid: false, reason: 'no_secret' });
    const user = userEvent.setup();
    render(<SignaturePanel request={request} manageToken="tok" />);
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(verifySignature).toHaveBeenCalledWith('r1', { scheme: 'auto' }, 'tok');
    expect(await screen.findByRole('status')).toHaveTextContent('No secret is set');
  });

  it('hides the form without the manage token', () => {
    render(<SignaturePanel request={request} />);
    expect(screen.queryByRole('button', { name: 'Verify' })).toBeNull();
    expect(screen.getByText(/Only the browser that created this bin/)).toBeInTheDocument();
  });
});
