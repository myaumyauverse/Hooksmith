// Why: Render-styled spotlight walkthrough highlighting real UI targets step by step with Next/Back controls.
import { useCallback, useEffect, useState } from 'react';
import Button from './Button.jsx';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from './icons.jsx';
import SectionLabel from './SectionLabel.jsx';

const CARD_WIDTH = 360;
const CARD_EST_HEIGHT = 250;
const VIEWPORT_PAD = 16;
const TARGET_PAD = 6;

function computeLayout(rect) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const cardWidth = Math.min(CARD_WIDTH, Math.max(260, vw - VIEWPORT_PAD * 2));

  if (!rect || (rect.width === 0 && rect.height === 0)) {
    return {
      highlight: null,
      cardStyle: {
        width: `${cardWidth}px`,
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
      },
    };
  }

  const top = Math.max(4, rect.top - TARGET_PAD);
  const left = Math.max(4, rect.left - TARGET_PAD);
  const width = Math.min(vw - left - 4, rect.width + TARGET_PAD * 2);
  const height = Math.min(vh - top - 4, rect.height + TARGET_PAD * 2);

  const spaceBelow = vh - (top + height);
  const placeBelow =
    spaceBelow >= CARD_EST_HEIGHT + VIEWPORT_PAD || top < CARD_EST_HEIGHT + VIEWPORT_PAD;
  const cardTop = placeBelow
    ? Math.min(vh - CARD_EST_HEIGHT - VIEWPORT_PAD, top + height + 12)
    : Math.max(VIEWPORT_PAD, top - CARD_EST_HEIGHT - 12);

  const idealLeft = left;
  const cardLeft = Math.min(vw - cardWidth - VIEWPORT_PAD, Math.max(VIEWPORT_PAD, idealLeft));

  return {
    highlight: { top, left, width, height },
    cardStyle: {
      width: `${cardWidth}px`,
      top: `${Math.max(VIEWPORT_PAD, cardTop)}px`,
      left: `${cardLeft}px`,
    },
  };
}

export default function FeatureTour({ open, step, stepIndex, total, onNext, onPrev, onClose }) {
  const [layout, setLayout] = useState(() => computeLayout(null));

  const measure = useCallback(() => {
    if (!open || !step) return;
    const el = step.selector ? document.querySelector(step.selector) : null;
    if (el) {
      el.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      const rect = el.getBoundingClientRect?.();
      setLayout(computeLayout(rect));
      return;
    }
    setLayout(computeLayout(null));
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    measure();
    const el = step?.selector ? document.querySelector(step.selector) : null;
    const ro = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, step, measure]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        onNext();
      } else if (e.key === 'ArrowLeft' && stepIndex > 0) {
        onPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, stepIndex, onClose, onNext, onPrev]);

  if (!open || !step) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex >= total - 1;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Guided tour">
      {layout.highlight ? (
        <div
          aria-hidden="true"
          data-testid="tour-highlight"
          className="pointer-events-none fixed rounded-[var(--radius-panel)] border-2 border-fg transition-all duration-200 ease-out"
          style={{
            top: `${layout.highlight.top}px`,
            left: `${layout.highlight.left}px`,
            width: `${layout.highlight.width}px`,
            height: `${layout.highlight.height}px`,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.72)',
          }}
        />
      ) : (
        <div aria-hidden="true" className="fixed inset-0 bg-black/72" onClick={onClose} />
      )}

      <div
        aria-hidden="true"
        className="fixed inset-0"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      />

      <div
        style={layout.cardStyle}
        className="fixed z-10 rounded-[var(--radius-panel)] border border-border-strong bg-surface p-4 text-fg shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <SectionLabel>
            Step {stepIndex + 1} of {total}
          </SectionLabel>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tour"
            className="rounded-[var(--radius-control)] p-1 text-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <CloseIcon size={14} />
          </button>
        </div>

        <div className="mt-2 flex gap-1" aria-hidden="true">
          {Array.from({ length: total }, (_, idx) => (
            <span
              key={idx}
              className={`h-1 flex-1 rounded-[2px] transition-colors ${
                idx <= stepIndex ? 'bg-fg' : 'bg-border'
              }`}
            />
          ))}
        </div>

        <h2 className="mt-3 text-base font-semibold tracking-tight text-fg">{step.title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.description}</p>

        {step.action && (
          <div className="mt-3">
            <Button
              variant="secondary"
              size="sm"
              disabled={step.action.disabled}
              onClick={step.action.onClick}
            >
              {step.action.label}
            </Button>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-medium text-muted transition-colors hover:text-fg"
            >
              Skip tour
            </button>
            {!isFirst && (
              <Button variant="ghost" size="sm" onClick={onPrev}>
                <ChevronLeftIcon size={13} />
                <span>Back</span>
              </Button>
            )}
          </div>
          <Button variant="primary" size="sm" onClick={onNext}>
            <span>{isLast ? 'Done' : 'Next'}</span>
            {!isLast && <ChevronRightIcon size={13} />}
          </Button>
        </div>
      </div>
    </div>
  );
}
