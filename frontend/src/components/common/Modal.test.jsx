import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import Modal from './Modal.jsx';
import Button from './Button.jsx';

describe('Modal primitive', () => {
  it('renders description, body, footer, and sheet layout cleanly', () => {
    render(
      <Modal
        layout="sheet"
        title="Monitors"
        description="Schedule endpoint checks."
        onClose={vi.fn()}
        footer={<Button variant="primary">Save</Button>}
      >
        <p>Body content</p>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Monitors' });
    expect(dialog).toHaveAttribute('aria-describedby');
    expect(dialog.className).toContain('lg:rounded-none');
    expect(screen.getByText('Schedule endpoint checks.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });
});
