import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RequestInspector from './RequestInspector.jsx';
import { getCurl } from '../../api/endpoints.js';

vi.mock('../../api/endpoints.js', async (orig) => ({ ...(await orig()), getCurl: vi.fn() }));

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
  it('shows a JSON body as a tree by default, and as received in Raw', async () => {
    render(<RequestInspector request={base} />);
    const tree = screen.getByRole('list', { name: 'JSON body' });
    expect(tree).toHaveTextContent('"amount": 42');
    await userEvent.click(screen.getByRole('button', { name: 'Raw' }));
    expect(screen.getByRole('tabpanel').querySelector('pre').textContent).toBe('{"amount":42}');
    expect(screen.queryByRole('list', { name: 'JSON body' })).toBeNull();
  });

  it('shows the cURL view from the server when a slug is known', async () => {
    getCurl.mockResolvedValue({ curl: "curl 'http://x/hook/abc/pay'" });
    render(<RequestInspector request={base} slug="abc" />);
    await userEvent.click(screen.getByRole('button', { name: 'cURL' }));
    expect(await screen.findByTestId('curl-view')).toHaveTextContent(
      "curl 'http://x/hook/abc/pay'",
    );
    expect(getCurl).toHaveBeenCalledWith('1', 'abc', expect.anything());
  });

  it('has no cURL view without a slug', () => {
    render(<RequestInspector request={base} />);
    expect(screen.queryByRole('button', { name: 'cURL' })).toBeNull();
  });

  it('shows the metadata card with response and chaos outcome in Overview', async () => {
    render(
      <RequestInspector
        request={{
          ...base,
          ip: '203.0.113.9',
          responseStatus: 503,
          responseLatencyMs: 12,
          chaosTriggered: true,
          chaosReason: 'failRate',
        }}
      />,
    );
    expect(screen.queryByLabelText('Request details')).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: 'Overview' }));
    const card = screen.getByLabelText('Request details');
    expect(card).toHaveTextContent('203.0.113.9');
    expect(card).toHaveTextContent('13 B');
    expect(card).toHaveTextContent('503 in 12 ms');
    expect(card).toHaveTextContent('failure rate');
  });

  it('copies a header value', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    render(<RequestInspector request={base} />);
    await user.click(screen.getByRole('tab', { name: /Headers/ }));
    await user.click(screen.getByRole('button', { name: 'Copy x-trace' }));
    expect(writeText).toHaveBeenCalledWith('abc');
  });

  it('wraps its section tabs instead of hiding them in a sideways scroller on phones', () => {
    render(<RequestInspector request={base} slug="abc" />);
    const list = screen.getByRole('tablist', { name: 'Request inspector sections' });
    // jsdom has no layout; the class is what lets all 7 tabs show at 390px (see docs/BUGS.md).
    expect(list.className).toMatch(/\bflex-wrap\b/);
    expect(screen.getAllByRole('tab', { hidden: false })).toHaveLength(7);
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
