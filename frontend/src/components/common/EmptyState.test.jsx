import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import EmptyState from './EmptyState.jsx';

describe('EmptyState', () => {
  it('renders a framed panel over GridBackdrop by default', () => {
    const { container } = render(
      <EmptyState title="Waiting for the first request">Send a webhook.</EmptyState>,
    );
    expect(container.querySelector('.hs-grid-bg')).toBeInTheDocument();
    expect(screen.getByText('Waiting for the first request')).toBeInTheDocument();
    expect(screen.getByText('Send a webhook.')).toBeInTheDocument();
  });
});
