import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RulesModal from './RulesModal.jsx';

function makeState(overrides = {}) {
  return {
    rules: [
      {
        id: 'r1',
        name: 'Forward orders',
        enabled: true,
        match: 'all',
        conditions: [{ path: 'body.type', op: 'eq', value: 'order.created' }],
        actions: [{ type: 'forward', targetUrl: 'http://localhost:3000/hook' }],
      },
    ],
    templates: [
      {
        id: 'high-amount',
        title: 'High amount → Respond 402',
        rule: {
          name: 'Block high amounts',
          match: 'all',
          conditions: [{ path: 'body.amount', op: 'gt', value: 1000 }],
          actions: [{ type: 'respond', status: 402, contentType: 'application/json', body: '{}' }],
          queue: { concurrency: 1, ratePerMin: 60, maxRetries: 0 },
        },
      },
    ],
    vars: [{ key: 'discord_webhook', masked: '••••' }],
    jobs: [
      {
        id: 'j1',
        ruleId: 'r1',
        ruleName: 'Forward orders',
        actionType: 'forward',
        status: 'dead',
        attempts: 4,
        maxRetries: 3,
        lastError: 'ECONNREFUSED',
      },
    ],
    jobStatus: '',
    setJobStatus: vi.fn(),
    loading: false,
    error: null,
    refreshJobs: vi.fn(),
    addRule: vi.fn(async () => ({})),
    toggleRule: vi.fn(async () => ({})),
    saveRule: vi.fn(async () => ({})),
    removeRule: vi.fn(async () => ({})),
    rerun: vi.fn(async () => ({ matched: 2, enqueued: 2 })),
    retry: vi.fn(async () => ({})),
    saveVar: vi.fn(async () => ({})),
    removeVar: vi.fn(async () => ({})),
    ...overrides,
  };
}

describe('RulesModal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('toggles, reruns, and creates a rule from a built-in template', async () => {
    const user = userEvent.setup();
    const state = makeState();
    const onNotice = vi.fn();
    render(<RulesModal rulesState={state} onClose={vi.fn()} onNotice={onNotice} />);

    await user.click(screen.getByLabelText('Toggle Forward orders'));
    expect(state.toggleRule).toHaveBeenCalledWith('r1', false);

    await user.click(screen.getByRole('button', { name: 'Re-run' }));
    expect(state.rerun).toHaveBeenCalledWith('r1', { all: true });
    expect(onNotice).toHaveBeenCalledWith('Re-run matched 2 request(s), enqueued 2 job(s)');

    await user.click(screen.getByRole('button', { name: 'New rule' }));
    await user.selectOptions(screen.getByLabelText('Use template'), 'high-amount');
    await user.click(screen.getByRole('button', { name: 'Save rule' }));

    expect(state.addRule).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Block high amounts',
        actions: [expect.objectContaining({ type: 'respond', status: 402 })],
      }),
    );
  });

  it('lists jobs and retries a dead job', async () => {
    const user = userEvent.setup();
    const state = makeState();
    render(<RulesModal rulesState={state} onClose={vi.fn()} />);

    await user.click(screen.getByRole('tab', { name: /Jobs/ }));
    expect(screen.getByText('ECONNREFUSED', { exact: false })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(state.retry).toHaveBeenCalledWith('j1');
  });

  it('shows masked variables and saves/removes variables', async () => {
    const user = userEvent.setup();
    const state = makeState();
    render(<RulesModal rulesState={state} onClose={vi.fn()} />);

    await user.click(screen.getByRole('tab', { name: 'Variables' }));
    expect(screen.getByText('discord_webhook')).toBeInTheDocument();
    expect(screen.getByText('••••')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Variable name'), 'api_key');
    await user.type(screen.getByLabelText('Variable value'), 'secret-val');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(state.saveVar).toHaveBeenCalledWith('api_key', 'secret-val');

    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(state.removeVar).toHaveBeenCalledWith('discord_webhook');
  });

  it('edits an existing rule, keeping its fields and saving new headers', async () => {
    const user = userEvent.setup();
    const state = makeState({
      rules: [
        {
          id: 'r1',
          name: 'Call API',
          enabled: true,
          match: 'all',
          conditions: [{ path: 'method', op: 'eq', value: 'POST' }],
          actions: [
            {
              type: 'http_request',
              method: 'POST',
              url: '{{vars.api}}',
              headers: [{ key: 'X-Key', value: '{{vars.key}}' }],
              body: '{}',
            },
          ],
          queue: { concurrency: 2, ratePerMin: 30, maxRetries: 0 },
        },
      ],
    });
    const onNotice = vi.fn();
    render(<RulesModal rulesState={state} onClose={vi.fn()} onNotice={onNotice} />);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const headers = screen.getByLabelText('Request headers');
    expect(headers).toHaveValue('X-Key: {{vars.key}}');
    await user.type(headers, '\nX-Env: test');
    await user.click(screen.getByRole('button', { name: 'Save rule' }));
    expect(state.saveRule).toHaveBeenCalledWith('r1', {
      name: 'Call API',
      match: 'all',
      conditions: [{ path: 'method', op: 'eq', value: 'POST' }],
      actions: [
        {
          type: 'http_request',
          method: 'POST',
          url: '{{vars.api}}',
          headers: [
            { key: 'X-Key', value: '{{vars.key}}' },
            { key: 'X-Env', value: 'test' },
          ],
          body: '{}',
        },
      ],
      queue: { concurrency: 2, ratePerMin: 30, maxRetries: 0 },
    });
    expect(onNotice).toHaveBeenCalledWith('Rule saved');
  });

  it('shows a malformed header line instead of saving', async () => {
    const user = userEvent.setup();
    const state = makeState();
    render(<RulesModal rulesState={state} onClose={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'New rule' }));
    await user.type(screen.getByLabelText('Rule name'), 'x');
    await user.selectOptions(screen.getByLabelText('Action 1 type'), 'http_request');
    await user.type(screen.getByLabelText('Request headers'), 'no colon here');
    await user.click(screen.getByRole('button', { name: 'Save rule' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Header line 1');
    expect(state.addRule).not.toHaveBeenCalled();
  });

  it('reports a failed re-run instead of failing silently', async () => {
    const user = userEvent.setup();
    const state = makeState({ rerun: vi.fn(async () => Promise.reject(new Error('Server down'))) });
    const onNotice = vi.fn();
    render(<RulesModal rulesState={state} onClose={vi.fn()} onNotice={onNotice} />);
    await user.click(screen.getByRole('button', { name: 'Re-run' }));
    expect(onNotice).toHaveBeenCalledWith('Server down', 'error');
  });

  it('asks before deleting a rule', async () => {
    const user = userEvent.setup();
    const state = makeState();
    const confirm = vi
      .spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    render(<RulesModal rulesState={state} onClose={vi.fn()} onNotice={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(state.removeRule).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(state.removeRule).toHaveBeenCalledWith('r1');
    confirm.mockRestore();
  });
});
