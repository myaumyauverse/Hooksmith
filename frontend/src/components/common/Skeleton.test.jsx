import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RequestListSkeleton, WorkspaceSkeleton } from './Skeleton.jsx';

describe('skeletons', () => {
  it('announce what is loading and hide the shapes from screen readers', () => {
    const { container } = render(<RequestListSkeleton rows={3} />);
    expect(screen.getByRole('status', { name: 'Loading requests' })).toBeInTheDocument();
    const shapes = container.querySelectorAll('.animate-pulse');
    expect(shapes.length).toBe(9);
    shapes.forEach((el) => expect(el).toHaveAttribute('aria-hidden', 'true'));
  });

  it('has a full workspace placeholder', () => {
    render(<WorkspaceSkeleton />);
    expect(screen.getByRole('status', { name: 'Loading bin' })).toBeInTheDocument();
  });
});
