import type { AdapterFactory } from '../../core/adapter/index.js';
import { ollogisticAdapter, ollogisticPlainTenant } from '../kuqi/ollogistic.js';

/** Baoshihang's ollogistic tenant, read as the platform's reply; no wording of its own has been seen. */
export const TENANT = ollogisticPlainTenant('baoshihang', 'Baoshihang', '965202.ollogistic.com', 3665);

export const adapter: AdapterFactory = ollogisticAdapter(TENANT);
