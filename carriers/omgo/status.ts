import type { Stage } from '../../core/status/index.js';
import { normalizeStatusWording, type CarrierStatusMap } from '../../core/status/statusMap.js';
import statuses from './statuses.json' with { type: 'json' };

// The line's sorting centre in China names its city, "Parcel received at Example City Sorting Centre.", or leaves it
// out, "Parcel received at Sorting Centre.". The map keys the row with an ellipsis for the city either way.
const SORTING_CENTRE = /^(parcel (?:received at|processed at|departure in) )(?:[a-z][a-z ]{1,30} )?(sorting centre\.?)$/;
// An air line's sort facility names the bag or pallet it scans the parcel into in brackets, "Inbound scan【…】": the map
// holds the reference as an ellipsis.
const REFERENCE = /【[^【】]{1,80}】/g;
const scanKey = (wording: string): string => normalizeStatusWording(wording).replace(SORTING_CENTRE, '$1… $2').replace(REFERENCE, '【…】');

const STAGES = new Map<string, Stage>(statuses.entries.map(entry =>
  [scanKey(entry.wording), entry.stage as Stage]));

export const omgoStage = (wording: string): Stage | undefined => STAGES.get(scanKey(wording));
export const statusMap: CarrierStatusMap = { stage: (_code, wording) => omgoStage(wording), gaps: [] };
