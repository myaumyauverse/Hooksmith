import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import SectionLabel from './SectionLabel.jsx';

describe('SectionLabel', () => {
  it('renders an uppercase mono section label', () => {
    render(<SectionLabel as="h3">Configure</SectionLabel>);
    const el = screen.getByRole('heading', { level: 3, name: 'Configure' });
    expect(el.className).toContain('font-mono');
    expect(el.className).toContain('uppercase');
  });
});
