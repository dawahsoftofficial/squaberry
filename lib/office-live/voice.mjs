// Who hears whom in the Squaberry Office. The live service decides, so a voice never reaches someone who shouldn't
// hear it: in a room or the meeting room everyone inside, in the corridor and outside only people close by.
export const FULL = 2.5, NEAR = 7; // metres: full volume up to the first, silent from the second

/** How loudly `b` hears `a`, 0 to 1. `inArena`: has Office Arena open, where everyone hears each other and nobody else. */
export function loudness(a, b) {
  if (a === b || Boolean(a.inArena) !== Boolean(b.inArena)) return 0;
  if (a.inArena) return 1;
  if (a.space !== b.space) return 0;
  if (a.space !== 'hall' && a.space !== 'outside') return 1; // a room, the meeting room or the Laser Yard
  const d = Math.hypot(a.x - b.x, a.z - b.z);
  return d >= NEAR ? 0 : d <= FULL ? 1 : 1 - (0.85 * (d - FULL)) / (NEAR - FULL);
}
