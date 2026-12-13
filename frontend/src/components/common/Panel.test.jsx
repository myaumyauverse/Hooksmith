import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import Panel, { PanelBody, PanelFooter, PanelHeader } from './Panel.jsx';

describe('Panel', () => {
  it('renders header, body, and footer inside a hairline surface', () => {
    render(
      <Panel data-testid="panel">
        <PanelHeader>Header</PanelHeader>
        <PanelBody>Body</PanelBody>
        <PanelFooter>Footer</PanelFooter>
      </Panel>,
    );
    expect(screen.getByTestId('panel').className).toContain('border-border');
    expect(screen.getByText('Header')).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
    expect(screen.getByText('Footer')).toBeInTheDocument();
  });
});
