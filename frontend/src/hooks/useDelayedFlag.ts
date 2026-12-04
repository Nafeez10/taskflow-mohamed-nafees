import { useEffect, useState } from 'react';

/**
 * Returns true only after `active` stays true continuously for `delayMs` ms.
 */
export function useDelayedFlag(active: boolean, delayMs = 5000): boolean {
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    if (!active) return;

    const timer = window.setTimeout(() => {
      setElapsed(true);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      setElapsed(false);
    };
  }, [active, delayMs]);

  return active && elapsed;
}

