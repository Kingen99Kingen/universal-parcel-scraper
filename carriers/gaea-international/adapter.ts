import { normalizeTrackingNumber } from '../../core/detection/index.js';
import { InvalidInputError } from '../../core/errors/index.js';
import { ginfoAdapter, ginfoLookupUrl, type GinfoTenant } from '../hgd/ginfo.js';
import { ginfoStatus } from '../hgd/ginfoStatus.js';
import statuses from './statuses.json' with { type: 'json' };

export const PROVIDER = 'GAEA International';
/** GAEA International's tracking server, which also serves its site, over plain HTTP only. */
export const GAEA_API = 'http://www.gaea-cn.com/cgi-bin/GInfo.dll';
/** The site's tracking page, whose form opens the server's page. */
export const GAEA_SITE = 'http://www.gaea-cn.com/cgi-bin/GInfo.dll?DispInfo&w=shyingze&nid=5';
// No GAEA International number has been seen: letters and digits, with a digit, as the site's form takes them.
const NUMBER = /^(?=[A-Z]*\d)[A-Z0-9]{8,30}$/;

/** A waybill on GAEA International's tracker, without spaces or hyphens. */
export function normalizeGaeaNumber(raw: string): string {
  const number = typeof raw === 'string' && raw.length <= 64 ? normalizeTrackingNumber(raw) : '';
  if (!NUMBER.test(number)) throw new InvalidInputError(PROVIDER, 'GAEA International waybills are 8 to 30 letters and digits');
  return number;
}

/** No GAEA International row has been seen: the map is the wordings in `statuses.json`, then the shared wording rules. */
export const { stage: gaeaStage, statusMap: GAEA_MAP } = ginfoStatus(statuses.entries);

/** GAEA International's tenant of the GInfo server, which answers in GB like the pages it serves. */
export const GAEA: GinfoTenant = {
  carrier: 'gaea-international', provider: PROVIDER, api: GAEA_API, site: GAEA_SITE, normalize: normalizeGaeaNumber,
  stage: gaeaStage, statusMap: GAEA_MAP, encoding: 'gb18030',
};

/** The record the tracking server gives for one number. */
export function gaeaLookupUrl(number: string): string {
  return ginfoLookupUrl(GAEA_API, number);
}

export const adapter = ginfoAdapter(GAEA);
