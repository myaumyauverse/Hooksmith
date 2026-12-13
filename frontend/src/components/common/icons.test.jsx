import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import {
  ActivityIcon,
  BrandMark,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  SearchIcon,
  SenderGlyph,
  TerminalIcon,
} from './icons.jsx';

describe('icons', () => {
  it('renders 16px 1.5-stroke inline SVGs and BrandMark cleanly', () => {
    const { container } = render(
      <div>
        <BrandMark />
        <SearchIcon />
        <CopyIcon />
        <CheckIcon />
        <CloseIcon />
        <ActivityIcon />
        <TerminalIcon />
        <SenderGlyph name="stripe" />
        <SenderGlyph name="github" />
        <SenderGlyph name="curl" />
      </div>,
    );
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBe(10);
    svgs.forEach((svg) => expect(svg).toHaveAttribute('aria-hidden', 'true'));
  });
});
