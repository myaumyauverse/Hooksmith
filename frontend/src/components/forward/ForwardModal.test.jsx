import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ForwardModal from './ForwardModal.jsx';

const HOOK = 'https://api.test/hook/abc';

describe('ForwardModal', () => {
  it('saves a valid target', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(
      <ForwardModal
        settings={{ enabled: false, url: '' }}
        hookUrl={HOOK}
        onSave={onSave}
        onClose={onClose}
      />,
    );
    await user.click(screen.getByLabelText('Forward new requests automatically'));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a target URL');
    await user.type(screen.getByLabelText('Target URL'), ' http://localhost:3000/wh ');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({ enabled: true, url: 'http://localhost:3000/wh' });
    expect(onClose).toHaveBeenCalled();
  });

  it('refuses a hook URL, which would loop', async () => {
    const user = userEvent.setup();
    render(
      <ForwardModal
        settings={{ enabled: true, url: '' }}
        hookUrl={HOOK}
        onSave={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await user.type(screen.getByLabelText('Target URL'), HOOK);
    expect(screen.getByRole('alert')).toHaveTextContent(/loop/);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });
});
