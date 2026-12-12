import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SearchPanel from './SearchPanel.jsx';
import ExportMenu from './ExportMenu.jsx';

vi.mock('../../api/endpoints.js', async () => {
  const { toQueryParams } = await import('../../lib/requestFilters.js');
  return {
    exportUrl: (slug, format, { filters, sort } = {}) =>
      `/api/bins/${slug}/export?${toQueryParams({ format, filters, sort })}`,
  };
});

describe('SearchPanel', () => {
  it('applies the filters', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<SearchPanel onApply={onApply} onClear={vi.fn()} />);
    await user.type(screen.getByLabelText('Search text'), 'payment');
    await user.selectOptions(screen.getByLabelText('Method'), 'POST');
    await user.type(screen.getByLabelText('Status'), '5xx');
    await user.click(screen.getByLabelText('Pinned only'));
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(onApply).toHaveBeenCalledWith({
      q: 'payment',
      method: 'POST',
      status: '5xx',
      pinned: true,
      since: '',
    });
  });

  it('blocks a bad status and clears', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const onClear = vi.fn();
    render(<SearchPanel onApply={onApply} onClear={onClear} />);
    await user.type(screen.getByLabelText('Status'), '99');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByText(/404 or a class like 5xx/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onClear).toHaveBeenCalled();
    expect(screen.getByLabelText('Status')).toHaveValue('');
  });
});

describe('ExportMenu', () => {
  it('offers free CSV, JSON and HAR downloads with the active filters', () => {
    render(
      <ExportMenu
        slug="abc"
        filters={{ q: 'x', method: 'POST', status: '', pinned: false, since: '' }}
        sort="asc"
      />,
    );
    const csv = screen.getByRole('link', { name: /CSV/ });
    expect(csv).toHaveAttribute('download');
    expect(csv.getAttribute('href')).toBe(
      '/api/bins/abc/export?format=csv&q=x&method=POST&sort=asc',
    );
    expect(screen.getByRole('link', { name: /JSON/ }).getAttribute('href')).toContain(
      'format=json',
    );
    expect(screen.getByRole('link', { name: /HAR/ }).getAttribute('href')).toContain('format=har');
  });
});
