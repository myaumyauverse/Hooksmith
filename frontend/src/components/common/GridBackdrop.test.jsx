import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import GridBackdrop from './GridBackdrop.jsx';

describe('GridBackdrop', () => {
  it('renders CSS square grid layer behind children', () => {
    const { container } = render(
      <GridBackdrop>
        <span>Inside grid</span>
      </GridBackdrop>,
    );
    expect(container.querySelector('.hs-grid-bg')).toBeInTheDocument();
    expect(screen.getByText('Inside grid')).toBeInTheDocument();
  });
});
