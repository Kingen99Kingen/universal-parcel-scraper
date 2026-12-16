/**
 * Yibai Supply Chain's (义乌市易佰供应链管理有限公司) tracking page, `183.134.79.152:8282/track.html`, which its site's
 * 物流跟踪 link opens, is the guest tracker of Niumai's 国际快递助手 order system, read by
 * [niumai.ts](../ywycgj/niumai.ts) with the API base its page names.
 */
import { niumaiAdapter, type NiumaiTenant } from '../ywycgj/niumai.js';

export const YIBAI: NiumaiTenant = {
  carrier: 'yibai-supply-chain', provider: 'Yibai Supply Chain',
  page: 'http://183.134.79.152:8282/track.html', api: 'http://183.134.79.152:3000/api/',
};

export const adapter = niumaiAdapter(YIBAI);
