import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ResponseBadge, extractEventLabel } from './RequestRow.jsx';

const renderBadge = (request) => render(<ResponseBadge request={request} />);

describe('ResponseBadge', () => {
  it('shows the status sent for a normal response', () => {
    renderBadge({ responseStatus: 200, chaosTriggered: false, chaosReason: null });
    expect(screen.getByText('→ 200')).toHaveAttribute('title', 'Response status sent');
  });

  it('marks a chaos failure with its status and reason', () => {
    renderBadge({ responseStatus: 503, chaosTriggered: true, chaosReason: 'failFirstN' });
    expect(screen.getByText('chaos 503')).toHaveAttribute('title', 'Chaos: fail first N');
  });

  it('names the failure rate as the reason', () => {
    renderBadge({ responseStatus: 500, chaosTriggered: true, chaosReason: 'failRate' });
    expect(screen.getByText('chaos 500')).toHaveAttribute('title', 'Chaos: failure rate');
  });

  it('shows a dropped connection', () => {
    renderBadge({ responseStatus: null, chaosTriggered: true, chaosReason: 'drop' });
    expect(screen.getByText('dropped')).toBeInTheDocument();
  });

  it('shows nothing for old requests without a recorded status', () => {
    const { container } = renderBadge({});
    expect(container).toBeEmptyDOMElement();
  });
});

describe('extractEventLabel', () => {
  it('detects Stripe, GitHub, Shopify, and generic event fields', () => {
    expect(extractEventLabel({ parsedBody: { type: 'invoice.payment_failed' } })).toBe(
      'invoice.payment_failed',
    );
    expect(extractEventLabel({ headers: { 'x-github-event': 'pull_request' } })).toBe(
      'pull_request',
    );
    expect(extractEventLabel({ headers: { 'x-shopify-topic': 'orders/paid' } })).toBe(
      'orders/paid',
    );
    expect(extractEventLabel({ parsedBody: { event: 'payment.captured' } })).toBe(
      'payment.captured',
    );
    expect(extractEventLabel({})).toBeNull();
  });
});
