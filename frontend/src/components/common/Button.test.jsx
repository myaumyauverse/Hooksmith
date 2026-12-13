import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Button from './Button.jsx';

describe('Button', () => {
  it('renders all variants and sizes using semantic tokens', async () => {
    const onClick = vi.fn();
    render(
      <div>
        <Button onClick={onClick}>Primary</Button>
        <Button variant="secondary" size="sm">
          Secondary
        </Button>
        <Button variant="ghost" size="lg">
          Ghost
        </Button>
        <Button variant="danger" disabled>
          Danger
        </Button>
      </div>,
    );

    const primary = screen.getByRole('button', { name: 'Primary' });
    expect(primary.className).toContain('bg-accent');
    expect(primary.className).not.toMatch(/\b(slate|indigo|violet|purple)-/);

    await userEvent.click(primary);
    expect(onClick).toHaveBeenCalledTimes(1);

    expect(screen.getByRole('button', { name: 'Secondary' }).className).toContain('border-border');
    expect(screen.getByRole('button', { name: 'Ghost' }).className).toContain('bg-transparent');
    expect(screen.getByRole('button', { name: 'Danger' })).toBeDisabled();
  });
});
