// TRAWL 1.13 moved to the official Camoufox launcher and stopped passing `humanize`, which TRAWL's own
// slider and hCaptcha solvers still count on. The helpers' drags and clicks were tuned on that motion:
// without it a one-move slider drag jumps straight to its end.
const COOP = '      disable_coop: true,\n';

export function humanizePointer(source) {
  if (/^\s*humanize\s*:/m.test(source)) throw new Error('TRAWL launches Camoufox with humanize again: drop the pointer patch');
  if (source.split(COOP).length !== 2) throw new Error('TRAWL Camoufox launch changed: review the pointer patch');
  return source.replace(COOP, '      humanize: true,\n' + COOP);
}
