import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Input, Select, Switch, Textarea } from './Field.jsx';

describe('Field primitives', () => {
  it('renders labelled Input, Textarea, Select with inline error wiring', () => {
    render(
      <div>
        <Input label="Alias" mono error="Alias already taken" placeholder="my-bin" />
        <Textarea label="Body" hint="Up to 100 KB" />
        <Select label="Method">
          <option value="GET">GET</option>
        </Select>
      </div>,
    );

    const alias = screen.getByLabelText('Alias');
    expect(alias).toHaveAttribute('aria-invalid', 'true');
    expect(alias.className).toContain('font-mono');
    expect(screen.getByRole('alert')).toHaveTextContent('Alias already taken');
    expect(screen.getByLabelText('Body')).toBeInTheDocument();
    expect(screen.getByText('Up to 100 KB')).toBeInTheDocument();
    expect(screen.getByLabelText('Method')).toBeInTheDocument();
  });

  it('toggles Switch with aria-checked', async () => {
    const onChange = vi.fn();
    render(<Switch label="CORS headers" checked={false} onChange={onChange} />);
    const toggle = screen.getByRole('switch', { name: 'CORS headers' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
