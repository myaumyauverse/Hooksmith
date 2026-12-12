import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import LiveIndicator from './LiveIndicator.jsx';

describe('LiveIndicator', () => {
  it.each([
    ['live', 'Live', /instantly/],
    ['polling', 'Polling', /every 2 seconds/],
    ['connecting', 'Connecting', /Connecting/],
  ])('shows %s', (mode, label, title) => {
    render(<LiveIndicator mode={mode} />);
    const el = screen.getByTestId('live-indicator');
    expect(el).toHaveTextContent(label);
    expect(el.getAttribute('title')).toMatch(title);
  });

  it('treats an unknown mode as connecting', () => {
    render(<LiveIndicator mode="weird" />);
    expect(screen.getByTestId('live-indicator')).toHaveTextContent('Connecting');
  });
});
