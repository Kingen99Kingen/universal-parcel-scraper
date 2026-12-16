import { normalizeTrackingNumber } from '../../core/detection/normalize.js';
import { InvalidInputError } from '../../core/errors/index.js';

/**
 * Melhor Envio's own codes, as Melhor Rastreio's script tells them from the couriers' (`MelhorEnvioMatcher`):
 * `ME`, nine or more capitals or digits and two letters. The codes seen read `ME`, the year's two digits,
 * seven capitals or digits and `BR`.
 */
export const MELHOR_ENVIO_LAYOUT = /^ME[A-Z0-9]{9,24}[A-Z]{2}$/;

/** The code as Melhor Rastreio sends it: in capitals, without spaces or hyphens. */
export function melhorEnvioRequestNumber(raw: string): string {
  const number = typeof raw === 'string' && raw.length <= 64 ? normalizeTrackingNumber(raw) : '';
  if (!MELHOR_ENVIO_LAYOUT.test(number)) {
    throw new InvalidInputError('Melhor Envio', 'Melhor Envio codes read ME, nine or more letters or digits and two letters');
  }
  return number;
}
