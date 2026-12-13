import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CodeBlock from './CodeBlock.jsx';
import { ToastProvider } from './Toast.jsx';

describe('CodeBlock', () => {
  it('renders literal text safely without HTML injection and copies code', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    const payload = '{"html":"<script>alert(1)</script>"}';
    const { container } = render(
      <ToastProvider>
        <CodeBlock title="curl" code={payload} />
      </ToastProvider>,
    );

    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText(payload)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    expect(writeText).toHaveBeenCalledWith(payload);
  });
});
