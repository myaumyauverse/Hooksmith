import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import Kbd from './Kbd.jsx';

describe('Kbd', () => {
  it('renders a mono keycap element', () => {
    render(<Kbd>⌘K</Kbd>);
    const el = screen.getByText('⌘K');
    expect(el.tagName).toBe('KBD');
    expect(el.className).toContain('font-mono');
  });
});
