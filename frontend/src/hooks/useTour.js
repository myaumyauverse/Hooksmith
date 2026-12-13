// Why: pure state controller for the opt-in interactive workspace tour (starts only on explicit click).
import { useCallback, useState } from 'react';

export function useTour(totalSteps) {
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  const start = useCallback(
    (initialIndex = 0) => {
      const safe = Math.max(0, Math.min(initialIndex, Math.max(0, totalSteps - 1)));
      setStepIndex(safe);
      setOpen(true);
    },
    [totalSteps],
  );

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  const next = useCallback(() => {
    setStepIndex((i) => {
      if (i >= totalSteps - 1) {
        setOpen(false);
        return i;
      }
      return i + 1;
    });
  }, [totalSteps]);

  const prev = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  return { open, stepIndex, total: totalSteps, start, close, next, prev };
}
