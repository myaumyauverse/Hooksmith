import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RetentionModal from './RetentionModal.jsx';
import { updateBin } from '../../api/endpoints.js';

vi.mock('../../api/endpoints.js', () => ({ updateBin: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

describe('RetentionModal', () => {
  it('saves retention and redaction with the manage token, then closes', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSaved = vi.fn();
    updateBin.mockResolvedValue({ bin: { slug: 'abc' } });
    render(
      <RetentionModal slug="abc" manageToken="tok" bin={{}} onClose={onClose} onSaved={onSaved} />,
    );
    const keep = screen.getByLabelText('Keep the newest');
    await user.clear(keep);
    await user.type(keep, '200');
    await user.selectOptions(screen.getByLabelText('Expire after inactivity'), 'never');
    await user.click(screen.getByLabelText(/Redact auth headers/));
    await user.type(screen.getByLabelText(/JSON body paths/), 'card.number');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(updateBin).toHaveBeenCalledWith(
      'abc',
      {
        retention: { maxRequests: 200, expiry: 'never' },
        redaction: {
          headers: expect.arrayContaining(['authorization', 'cookie']),
          bodyPaths: ['card.number'],
        },
      },
      'tok',
    );
    expect(onSaved).toHaveBeenCalledWith({ slug: 'abc' });
    expect(onClose).toHaveBeenCalled();
  });

  it('shows field errors and does not save', async () => {
    const user = userEvent.setup();
    render(<RetentionModal slug="abc" manageToken="tok" bin={{}} onClose={vi.fn()} />);
    const keep = screen.getByLabelText('Keep the newest');
    await user.clear(keep);
    await user.type(keep, '3');
    await user.type(screen.getByLabelText(/JSON body paths/), 'a.__proto__.b');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText(/between 10 and 5000/)).toBeInTheDocument();
    expect(screen.getByText(/not a valid path/)).toBeInTheDocument();
    expect(updateBin).not.toHaveBeenCalled();
  });
});
