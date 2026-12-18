import { translatedScanPolicy } from '../../core/status/english.js';
import { glsItalyEnglish } from './status.js';

// The service words a scan in English or Italian, as the lookup asks, and
// either locale sometimes answers in the other's words. At one instant, a scan
// in one language takes over the row stored in the other when its sentence
// translates the stored one.
export const sameInstantIdentityPolicy = translatedScanPolicy('gls-it', glsItalyEnglish);
