import type { BestRegion } from '../best-express-vn/parser.js';

export const PROVIDER = 'BEST Express Malaysia';

export const BEST_MY: BestRegion = {
  carrier: 'best-express-my', provider: PROVIDER, site: 'https://www.best-inc.my',
  // Malaysia's gateway asks for Cloudflare Turnstile, which the page itself answers, and never for
  // BEST's picture service; the page asks for its scans in English.
  appKey: '', language: {},
  timezone: 'Asia/Kuala_Lumpur',
  // A delivery photographed rather than signed reads "Photo sign POD", without a name.
  signer: /^(?!Photo sign POD$)(\S.*?)\s+POD$/u,
};
