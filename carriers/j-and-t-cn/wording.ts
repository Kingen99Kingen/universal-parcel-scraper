/**
 * J&T Express China's scan sentences (`customerTracking`), kept only in the forms the tracker
 * writes. Each form is rebuilt from its own words and the network's hubs and sites it names in
 * 【】, the first of which is where the scan was made. Couriers, signers, recipients, pickup
 * stations and their addresses, phones and the service lines that follow are left out: a form
 * names them in its own places, which nothing rebuilt keeps. A sentence in no known form gives
 * way to the scan's status.
 */

/** A hub or site's name: no brackets and no run of three digits, as a phone or an address has. */
const SITE = String.raw`【([^【】]{1,60})】`;
const SITE_NAME = /^(?!.*\d{3})[^【】]{1,60}$/u;
// The pickup points a courier leaves a parcel at, by kind, longest first: a point is named by the kind its name
// ends with, or else as a pickup point (代收点), never by its own name, which can place the recipient.
const PICKUP_KINDS = ['京东快递柜', '丰巢快递柜', '丰巢智能柜', '菜鸟驿站', '妈妈驿站', '快宝驿站', '中邮驿站', '兔喜生活', '熊猫快收', '近邻宝',
  '快递柜', '智能柜', '代收点', '丰巢', '兔喜', '驿站'];

function pickupKind(name: string): string {
  const point = name.trim();
  return PICKUP_KINDS.find((kind) => point.endsWith(kind)) ?? '代收点';
}

// Each form's pattern, its words rebuilt from a match, and the groups that are hubs or sites, the scan's own first.
type Form = { pattern: RegExp; words: (match: RegExpExecArray) => string; sites?: readonly number[] };

const FORMS: readonly Form[] = [
  // Left a hub or site for the next: "您的快件已离开【…】，正发往【…】", "快件离开【…】已发往【…】".
  { pattern: new RegExp(String.raw`^(您的快件已离开|快件离开)${SITE}([，,]?)\s*(正|已)?发往${SITE}`, 'u'),
    words: (m) => `${m[1]}【${m[2]}】${m[3] ? '，' : ''}${m[4] ?? ''}发往【${m[5]}】`, sites: [2, 5] },
  { pattern: new RegExp(String.raw`^快件(已)?到达${SITE}`, 'u'), words: (m) => `快件${m[1] ?? ''}到达【${m[2]}】`, sites: [2] },
  { pattern: new RegExp(String.raw`^您的快件已抵达${SITE}[，,](正在积极为您安排派送|正在分拣处理中[，,]即将发往下一站)`, 'u'),
    words: (m) => `您的快件已抵达【${m[1]}】，${m[2]!.replace(',', '，')}`, sites: [1] },
  { pattern: new RegExp(String.raw`^您的快件在${SITE}已揽收`, 'u'), words: (m) => `您的快件在【${m[1]}】已揽收`, sites: [1] },
  { pattern: new RegExp(String.raw`^快件在${SITE}(二次)?安检已通过`, 'u'), words: (m) => `快件在【${m[1]}】${m[2] ?? ''}安检已通过`, sites: [1] },
  // A site's courier, whom the sentence names, on the round or collecting the parcel.
  { pattern: new RegExp(String.raw`^${SITE}的(兔兔)?快递员[^。；;！!]{0,60}?正在为您(派送|派件)`, 'u'),
    words: (m) => `【${m[1]}】的${m[2] ?? ''}快递员正在为您${m[3]}`, sites: [1] },
  { pattern: new RegExp(String.raw`^${SITE}的[^，,。；;！!]{0,60}?已(取件|揽收|揽件)`, 'u'), words: (m) => `【${m[1]}】已${m[2]}`, sites: [1] },
  // A pickup point keeping the parcel, giving it to its recipient or back to the courier for a new round.
  { pattern: /^您的快件已暂存于【([^【】]{1,100})】/u, words: (m) => `您的快件已暂存于${pickupKind(m[1]!)}，请凭取件码及时领取` },
  { pattern: /^快件已由兔兔快递员[^，,。；;！!]{0,40}?送达([^，,。；;！!]{1,20}?)暂存/u,
    words: (m) => `快件已由兔兔快递员送达${pickupKind(m[1]!)}暂存，请及时取件` },
  { pattern: /^您的包裹已等候多时，暂由【([^【】]{1,100})】为您代为保管/u, words: (m) => `您的包裹已等候多时，暂由${pickupKind(m[1]!)}为您代为保管` },
  { pattern: /^您的快件已从【([^【】]{1,100})】取出[（(]凭取件码[)）]/u, words: (m) => `您的快件已从${pickupKind(m[1]!)}取出（凭取件码）` },
  { pattern: /^您的包裹已从【([^【】]{1,100})】重新取出/u, words: (m) => `您的包裹已从${pickupKind(m[1]!)}重新取出，兔兔快递员将继续为您派件` },
  { pattern: /^您的快件驿站即将为您送货上门/u, words: () => '您的快件驿站即将为您送货上门' },
  { pattern: /^您的包裹已送达【[^【】]{1,100}】[，,]将由中转仓换单发往目的地/u, words: () => '您的包裹已送达中转仓，将由中转仓换单发往目的地' },
  // Delivered: who signed, received or took it stays out.
  { pattern: /^(您的快件已送达|您的快件已签收|快件已签收)(?=[，,。！!]|$)/u, words: (m) => m[1]! },
  { pattern: /^包裹已签收[！!]?[（(]凭取件码[)）]/u, words: () => '包裹已签收！（凭取件码）' },
  { pattern: /^包裹已按址投递(?=[！!，,。]|$)/u, words: () => '包裹已按址投递！' },
];

/**
 * A scan's sentence in its known form, with the hub or site it names first as its place, or
 * null for a sentence in no known form or naming a hub as no hub is named.
 */
export function jAndTCnSentence(sentence: string): { description: string; location?: string } | null {
  const text = sentence.trim();
  for (const form of FORMS) {
    const match = form.pattern.exec(text);
    if (!match) continue;
    const sites = (form.sites ?? []).map((group) => match[group]!.trim());
    if (sites.some((site) => !SITE_NAME.test(site))) return null;
    for (const group of form.sites ?? []) match[group] = match[group]!.trim();
    return { description: form.words(match), ...(sites[0] ? { location: sites[0] } : {}) };
  }
  return null;
}
