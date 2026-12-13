import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Tabs, { TabPanel } from './Tabs.jsx';

describe('Tabs', () => {
  it('renders ARIA tabs with counts and supports keyboard navigation', async () => {
    const onChange = vi.fn();
    const tabs = [
      { id: 'overview', label: 'Overview' },
      { id: 'headers', label: 'Headers', count: 4 },
      { id: 'body', label: 'Body' },
    ];
    render(
      <div>
        <Tabs tabs={tabs} value="overview" onChange={onChange} ariaLabel="Inspector tabs" />
        <TabPanel id="overview" active>
          Overview content
        </TabPanel>
        <TabPanel id="headers" active={false}>
          Hidden content
        </TabPanel>
      </div>,
    );

    const overview = screen.getByRole('tab', { name: 'Overview' });
    const headers = screen.getByRole('tab', { name: /Headers/ });
    expect(overview).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Overview content')).toBeInTheDocument();
    expect(screen.queryByText('Hidden content')).not.toBeInTheDocument();

    overview.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenCalledWith('headers');
    await userEvent.click(headers);
    expect(onChange).toHaveBeenCalledWith('headers');
  });
});
