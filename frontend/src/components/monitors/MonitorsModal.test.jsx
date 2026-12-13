import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MonitorsModal from './MonitorsModal.jsx';

describe('MonitorsModal', () => {
  it('lists monitors, triggers Check now, toggles, and deletes', async () => {
    const runCheck = vi.fn(async () => ({ id: 'm1', name: 'Health', state: 'up' }));
    const toggleMonitor = vi.fn(async () => ({ id: 'm1', enabled: false }));
    const removeMonitor = vi.fn(async () => {});
    const onNotice = vi.fn();

    render(
      <MonitorsModal
        monitorsState={{
          monitors: [
            {
              id: 'm1',
              name: 'Health',
              url: 'https://api.example.com/health',
              method: 'GET',
              intervalSeconds: 60,
              enabled: true,
              state: 'up',
              history: [{ state: 'up', status: 200, latencyMs: 42 }],
            },
          ],
          loading: false,
          error: null,
          addMonitor: vi.fn(),
          toggleMonitor,
          removeMonitor,
          runCheck,
        }}
        onClose={vi.fn()}
        onNotice={onNotice}
      />,
    );

    expect(screen.getByText('Health')).toBeInTheDocument();
    expect(screen.getByText('up')).toBeInTheDocument();
    expect(screen.getByText(/Last: 200 · 42ms/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Check now' }));
    expect(runCheck).toHaveBeenCalledWith('m1');
    expect(onNotice).toHaveBeenCalledWith('Health: UP', 'success');

    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(toggleMonitor).toHaveBeenCalledWith('m1', false);

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(removeMonitor).toHaveBeenCalledWith('m1');
  });

  it('submits a new monitor with notification settings', async () => {
    const addMonitor = vi.fn(async (input) => ({ id: 'm2', state: 'unknown', ...input }));
    const onNotice = vi.fn();

    render(
      <MonitorsModal
        monitorsState={{
          monitors: [],
          loading: false,
          error: null,
          addMonitor,
          toggleMonitor: vi.fn(),
          removeMonitor: vi.fn(),
          runCheck: vi.fn(),
        }}
        onClose={vi.fn()}
        onNotice={onNotice}
      />,
    );

    await userEvent.type(screen.getByLabelText('Name'), 'Billing API');
    await userEvent.type(screen.getByLabelText('Target URL'), 'https://api.example.com/billing');
    await userEvent.type(screen.getByLabelText('Keyword (optional)'), 'healthy');
    await userEvent.click(screen.getByLabelText(/Alert Slack \/ Discord/));
    await userEvent.type(
      screen.getByLabelText('Alert webhook URL'),
      'https://discord.com/api/webhooks/123/abc',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Add monitor' }));

    expect(addMonitor).toHaveBeenCalledWith({
      name: 'Billing API',
      url: 'https://api.example.com/billing',
      method: 'GET',
      intervalSeconds: 60,
      expectedStatus: 200,
      keyword: 'healthy',
      notify: {
        enabled: true,
        provider: 'discord',
        webhookUrl: 'https://discord.com/api/webhooks/123/abc',
      },
    });
    expect(onNotice).toHaveBeenCalledWith('Monitor created', 'success');
  });
});
