import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RequestInspector from './RequestInspector.jsx';

const base = {
  id: '1',
  seq: 7,
  method: 'POST',
  path: '/pay',
  fullUrl: '/hook/abc/pay?x=1',
  headers: { 'content-type': 'application/json', 'x-trace': 'abc' },
  query: { x: '1', tags: ['a', 'b'] },
  contentType: 'application/json',
  rawBody: '{"amount":42}',
  parsedBody: { amount: 42 },
  sizeBytes: 13,
  receivedAt: '2026-01-01T00:00:00Z',
};

describe('RequestInspector', () => {
  it('pretty-prints a JSON body by default', () => {
    render(<RequestInspector request={base} />);
    expect(screen.getByRole('tabpanel').querySelector('pre').textContent).toBe(
      '{\n  "amount": 42\n}',
    );
  });

  it('switches to headers and query tabs', async () => {
    render(<RequestInspector request={base} />);
    await userEvent.click(screen.getByRole('tab', { name: /Headers/ }));
    expect(screen.getByRole('rowheader', { name: 'x-trace' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Query/ }));
    expect(screen.getByText('["a","b"]')).toBeInTheDocument();
  });

  it('shows malformed JSON raw with a notice', () => {
    render(<RequestInspector request={{ ...base, rawBody: '{bad json', parsedBody: null }} />);
    expect(screen.getByText(/not valid JSON/)).toBeInTheDocument();
    expect(screen.getByText('{bad json')).toBeInTheDocument();
  });

  it('renders HTML in a body as text, never as markup', () => {
    const evil = '<script>window.__pwned = true</script><img src=x onerror="alert(1)">';
    const { container } = render(
      <RequestInspector request={{ ...base, contentType: 'text/html', rawBody: evil }} />,
    );
    expect(screen.getByText(evil)).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(window.__pwned).toBeUndefined();
  });

  it('labels binary bodies and handles empty bodies', () => {
    const { rerender } = render(
      <RequestInspector
        request={{ ...base, isBinary: true, rawBody: 'AAEC', contentType: 'image/png' }}
      />,
    );
    expect(screen.getByText(/Binary body \(image\/png\)/)).toBeInTheDocument();
    rerender(<RequestInspector request={{ ...base, rawBody: '' }} />);
    expect(screen.getByText('Empty body')).toBeInTheDocument();
  });

  it('has a Replay tab with the replay count and history', async () => {
    const replayHistory = [
      {
        targetUrl: 'http://t/',
        status: 200,
        latencyMs: 4,
        error: null,
        replayedAt: '2026-01-01T00:00:00Z',
      },
    ];
    render(<RequestInspector request={{ ...base, replayHistory }} slug="abc" manageToken="tok" />);
    const tab = screen.getByRole('tab', { name: /Replay/ });
    expect(tab).toHaveTextContent('1');
    await userEvent.click(tab);
    expect(screen.getByRole('button', { name: 'Replay' })).toBeEnabled();
    expect(screen.getByRole('list', { name: 'Replay history' })).toHaveTextContent('http://t/');
  });
});

describe('RequestInspector: compare and signature', () => {
  it('offers the other requests to compare with, and reports the choice', async () => {
    const onCompare = vi.fn();
    const others = [base, { ...base, id: '2', seq: 3, path: '/old' }];
    const user = userEvent.setup();
    render(<RequestInspector request={base} slug="abc" others={others} onCompare={onCompare} />);

    const select = screen.getByLabelText('Compare with another request');
    expect(select.querySelectorAll('option')).toHaveLength(2);
    await user.selectOptions(select, '2');

    expect(onCompare).toHaveBeenCalledWith('2');
  });

  it('shows the signature badge and a Signature tab', async () => {
    const user = userEvent.setup();
    render(
      <RequestInspector
        request={{ ...base, signature: { checked: true, valid: true, scheme: 'github' } }}
      />,
    );
    expect(screen.getByText('✔ sig')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Signature/ }));
    expect(screen.getByText('Checked on arrival')).toBeInTheDocument();
  });
});
