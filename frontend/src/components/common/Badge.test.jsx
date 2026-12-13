import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import Badge, { MethodBadge, StatusPill } from './Badge.jsx';

describe('Badge primitives', () => {
  it('renders Badge, StatusPill tones, and fixed-colour MethodBadge', () => {
    render(
      <div>
        <Badge>v1</Badge>
        <StatusPill tone="ok" dot>
          Live
        </StatusPill>
        <StatusPill tone="warn">pending</StatusPill>
        <MethodBadge method="get" />
        <MethodBadge method="PATCH" />
        <MethodBadge method="DELETE" />
      </div>,
    );

    expect(screen.getByText('v1').className).toContain('font-mono');
    expect(screen.getByText('Live').className).toContain('text-ok');
    expect(screen.getByText('pending').className).toContain('text-warn');
    expect(screen.getByText('GET').className).toContain('text-ok');
    expect(screen.getByText('PATCH').className).toContain('text-teal');
    expect(screen.getByText('DELETE').className).toContain('text-err');
  });
});
