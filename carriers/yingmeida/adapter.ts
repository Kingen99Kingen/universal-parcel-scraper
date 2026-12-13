import type { AdapterFactory } from '../../core/adapter/index.js';
import { ollogisticAdapter, ollogisticPlainTenant } from '../kuqi/ollogistic.js';

/** Yingmeida Logistics's ollogistic tenant, read as the platform's reply; no wording of its own has been seen. */
export const TENANT = ollogisticPlainTenant('yingmeida', 'Yingmeida Logistics', '105896.ollogistic.com', 4042);

export const adapter: AdapterFactory = ollogisticAdapter(TENANT);
