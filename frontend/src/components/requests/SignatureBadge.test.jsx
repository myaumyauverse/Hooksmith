import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import SignatureBadge from './SignatureBadge.jsx';

describe('SignatureBadge', () => {
  it('shows nothing when the request was not checked', () => {
    const { container } = render(<SignatureBadge signature={{ checked: false, valid: null }} />);
    expect(container).toBeEmptyDOMElement();
    expect(render(<SignatureBadge />).container).toBeEmptyDOMElement();
  });

  it('shows ✔ for a valid signature', () => {
    render(<SignatureBadge signature={{ checked: true, valid: true, scheme: 'stripe' }} />);
    expect(screen.getByText('✔ sig')).toHaveAttribute('title', 'Valid stripe signature');
  });

  it('shows ✘ with the reason in plain words', () => {
    render(
      <SignatureBadge
        signature={{ checked: true, valid: false, reason: 'stale_timestamp', scheme: 'stripe' }}
      />,
    );
    expect(screen.getByText('✘ sig').getAttribute('title')).toMatch(/timestamp is too old/);
  });
});
