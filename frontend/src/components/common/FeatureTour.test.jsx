import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FeatureTour from './FeatureTour.jsx';
import { useTour } from '../../hooks/useTour.js';

const STEPS = [
  { selector: '[data-tour="step-1"]', title: 'Step one title', description: 'Explain step one.' },
  { selector: '[data-tour="step-2"]', title: 'Step two title', description: 'Explain step two.' },
  {
    selector: '[data-tour="step-3"]',
    title: 'Step three title',
    description: 'Explain step three.',
  },
];

function Harness() {
  const tour = useTour(STEPS.length);
  return (
    <div>
      <button type="button" onClick={() => tour.start()}>
        Start guided tour
      </button>
      <div data-tour="step-1">Target 1</div>
      <div data-tour="step-2">Target 2</div>
      <div data-tour="step-3">Target 3</div>
      <FeatureTour
        open={tour.open}
        step={STEPS[tour.stepIndex]}
        stepIndex={tour.stepIndex}
        total={tour.total}
        onNext={tour.next}
        onPrev={tour.prev}
        onClose={tour.close}
      />
    </div>
  );
}

describe('FeatureTour', () => {
  it('stays closed until triggered, then steps Next -> Back -> Done and supports Skip/Esc', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.queryByRole('dialog', { name: 'Guided tour' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Start guided tour' }));
    expect(screen.getByRole('dialog', { name: 'Guided tour' })).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
    expect(screen.getByText('Step one title')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
    expect(screen.getByText('Step two title')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Step 3 of 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog', { name: 'Guided tour' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Start guided tour' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Guided tour' })).toBeNull();
  });

  it('calls optional step action handler when clicked', async () => {
    const user = userEvent.setup();
    const action = vi.fn();
    render(
      <FeatureTour
        open
        step={{
          selector: null,
          title: 'Send test',
          description: 'Try it now.',
          action: { label: 'Send sample', onClick: action },
        }}
        stepIndex={0}
        total={2}
        onNext={vi.fn()}
        onPrev={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Send sample' }));
    expect(action).toHaveBeenCalledTimes(1);
  });
});
