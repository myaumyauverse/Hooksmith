// Why: decides whether one hit should fail, as a pure function: the hit number and the random source
// are inputs, so every branch is testable without timing or luck. The catcher applies the decision.

export const NO_CHAOS = Object.freeze({ fail: false, status: null, reason: null, drop: false });

/**
 * @param {{ hitNumber: number, chaos?: { failRatePct?: number, failStatus?: number,
 *           failFirstN?: number, dropConnection?: boolean }, rng?: () => number }} input
 *   hitNumber: 1 for the first hit since the chaos settings were last saved
 *   rng: returns [0, 1), like Math.random
 * @returns {{ fail: boolean, status: number|null, reason: 'failFirstN'|'failRate'|'drop'|null,
 *             drop: boolean }}
 */
export function decide({ hitNumber, chaos = {}, rng = Math.random }) {
  const firstN = chaos.failFirstN ?? 0;
  const ratePct = chaos.failRatePct ?? 0;

  let reason = null;
  // Deterministic first: "fail the first 2" must fail exactly hits 1 and 2, whatever the rate says.
  if (hitNumber >= 1 && hitNumber <= firstN) reason = 'failFirstN';
  // rng() < 1 always, so 100% always fails and 0% never does.
  else if (ratePct > 0 && rng() * 100 < ratePct) reason = 'failRate';

  if (!reason) return NO_CHAOS;
  // A drop replaces the failure status: the caller sees a reset connection, never a response.
  if (chaos.dropConnection) return { fail: true, status: null, reason: 'drop', drop: true };
  const status = chaos.failStatus ?? 503;
  return { fail: true, status, reason, drop: false };
}
