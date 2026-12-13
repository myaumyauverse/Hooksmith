import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import IconButton from './IconButton.jsx';

describe('IconButton', () => {
  it('renders an accessible square button and fires click', async () => {
    const onClick = vi.fn();
    render(
      <IconButton aria-label="Copy URL" size="sm" onClick={onClick}>
        <span>C</span>
      </IconButton>,
    );
    const btn = screen.getByRole('button', { name: 'Copy URL' });
    expect(btn.className).toContain('h-7 w-7');
    await userEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
