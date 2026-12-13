// where the orb was last seen (the big one, or the mic that started recording): the strip orb
// flies in from there, so it reads as one orb moving, not one vanishing and another appearing
export const orbOrigin = { from: null };

// the nav mic that opened the voice screen: the stage opens out of it
let launchFrom = null;
export function takeOrigin() { const from = launchFrom; launchFrom = null; return from; }

export function launchFromMic(el) { launchFrom = el?.getBoundingClientRect() || null; }

export const easeOut = 'cubic-bezier(.16, 1, .3, 1)';
