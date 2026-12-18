import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { recognitionAskedCarriers, recognitionCandidates } from '../../core/catalog/recognition.js';
import { detectCarrierMatch } from '../../core/detection/index.js';
import { NOOP_RECORDER } from '../../core/telemetry/index.js';
import { outsideCountryLast } from '../../core/testing/recognition.js';
import { GLSNationalTracker, glsNationalOverviewUrl } from '../gls-hu/national.js';
import { adapter, SLOVENIA } from './adapter.js';
import delivered from './fixtures/delivered.json' with { type: 'json' };
import notFound from './fixtures/not-found.json' with { type: 'json' };

const NUMBER = delivered.tuStatus[0]!.tuNo;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const make = (response: Response) => {
  const fetcher = vi.fn().mockResolvedValue(response);
  return { fetcher, instance: adapter({ fetcher, env: {}, recorder: NOOP_RECORDER, trawl: null, browserExecutablePath: null }) };
};

describe('GLS Slovenia', () => {
  it('asks the Slovenian path of the overview and reads the public parcel\'s status as a summary', async () => {
    const { fetcher, instance } = make(json(delivered));
    await expect(instance.track({ number: NUMBER })).resolves.toMatchObject({
      status: 'delivered', current_stage: 'delivered', canonical_tracking_number: NUMBER,
      summary_only: true, timezone: 'Europe/Ljubljana', events: [], last_status_text: 'The parcel has been delivered.',
    });
    // GLS Online answers the second request; this mock's JSON is no page of it, so the overview's summary stands.
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[1]![0])).toBe(`https://online.gls-slovenia.com/tt_page.php?tt_value=${NUMBER}`);
    expect(String(fetcher.mock.calls[0]![0])).toMatch(/^https:\/\/gls-group\.eu\/app\/service\/open\/rest\/SI\/en\/rstt029\?match=\d+&/);
    expect(new Headers(fetcher.mock.calls[0]![1]!.headers).get('Referer')).toBe('https://gls-group.com/SI/sl/sledenje-posiljki/');
  });

  it("adds GLS Online's scans of the same public parcel", async () => {
    const page = readFileSync(new URL('./fixtures/online-locker-pickup.html', import.meta.url), 'utf8');
    const fetcher = vi.fn().mockResolvedValueOnce(json(delivered)).mockResolvedValueOnce(new Response(page, { headers: { 'Content-Type': 'text/html' } }));
    const instance = adapter({ fetcher, env: {}, recorder: NOOP_RECORDER, trawl: null, browserExecutablePath: null });
    const result = await instance.track({ number: NUMBER });
    expect(result).toMatchObject({ status: 'delivered', current_stage: 'delivered', timezone: 'Europe/Ljubljana' });
    expect(result.summary_only).toBeUndefined();
    expect(result.events?.map((scan) => scan.provider_code)).toEqual(['05', '04', '01', '86', '85', '84', '97', '51']);
    expect(result.events?.[0]).toMatchObject({ stage: 'delivered', description: 'Delivered' });
    expect(result.last_update_local).toBe(result.events?.[0]?.local_time);
  });

  it('keeps a delivered parcel delivered when GLS then calls off a collection under its number', async () => {
    // Synthetic: the public parcel's page with a collection's driver finding nothing to take after the delivery, and the
    // overview's heading then reading CANCELED, as it does for such a collection.
    const page = readFileSync(new URL('./fixtures/online-locker-pickup.html', import.meta.url), 'utf8').replace('<tr class="colored_0">',
      '<tr class="colored_0"><td align=center>2026-11-03 11:07:00</td><td align=left>87-No parcel for pick-up</td><td align=left>17 Kranj</td>\n<td align=left>-</td>\n</tr>\n<tr class="colored_1">');
    const cancelled = structuredClone(delivered);
    const bar = cancelled.tuStatus[0]!.progressBar;
    Object.assign(bar, { statusText: 'Cancelled', statusInfo: 'CANCELED' });
    Object.assign(bar.statusBar.at(-1)!, { status: 'CANCELED', statusText: 'The parcel has been cancelled.', imageText: 'Cancelled' });
    const fetcher = vi.fn().mockResolvedValueOnce(json(cancelled)).mockResolvedValueOnce(new Response(page, { headers: { 'Content-Type': 'text/html' } }));
    const instance = adapter({ fetcher, env: {}, recorder: NOOP_RECORDER, trawl: null, browserExecutablePath: null });
    const result = await instance.track({ number: NUMBER });
    expect(result).toMatchObject({ status: 'delivered', current_stage: 'delivered', last_status_text: 'Delivered' });
    expect(result.events?.slice(0, 2).map((scan) => [scan.provider_code, scan.stage, scan.stage_source])).toEqual([['87', 'delivered', 'none'], ['05', 'delivered', 'carrier_map']]);
    // Without a delivery scan, the cancel stands.
    const undelivered = page.replace(/<tr class="colored_1"><td align=center>2026-11-03 09:42:00<\/td><td align=left>05-Delivered[\s\S]*?<\/tr>\n/, '');
    const again = vi.fn().mockResolvedValueOnce(json(cancelled)).mockResolvedValueOnce(new Response(undelivered, { headers: { 'Content-Type': 'text/html' } }));
    await expect(adapter({ fetcher: again, env: {}, recorder: NOOP_RECORDER, trawl: null, browserExecutablePath: null }).track({ number: NUMBER }))
      .resolves.toMatchObject({ status: 'exception', current_stage: 'exception' });
  });

  it('reads GLS\'s own not-found reply as not found, and only that', async () => {
    await expect(make(json(notFound, 404)).instance.track({ number: '0000000001' })).rejects.toMatchObject({ kind: 'not_found' });
    await expect(make(new Response('<html>Not Found</html>', { status: 404 })).instance.track({ number: '0000000001' }))
      .rejects.toMatchObject({ kind: 'indeterminate' });
    await expect(make(new Response('<html>maintenance</html>', { status: 200 })).instance.track({ number: '0000000001' }))
      .rejects.not.toMatchObject({ kind: 'not_found' });
    await expect(make(json({ tuStatus: [] })).instance.track({ number: '0000000001' })).rejects.toMatchObject({ kind: 'indeterminate' });
  });

  it('binds the row to the whole requested number', async () => {
    const other = { tuStatus: [{ ...delivered.tuStatus[0]!, tuNo: `0${NUMBER}` }] };
    await expect(make(json(other)).instance.track({ number: NUMBER })).rejects.toMatchObject({ kind: 'schema' });
  });

  it('takes 10- and 11-digit numbers only', async () => {
    const { fetcher, instance } = make(json(delivered));
    await expect(instance.track({ number: '123456789' })).rejects.toMatchObject({ kind: 'invalid_input' });
    await expect(instance.track({ number: 'ZZ123456789SI' })).rejects.toMatchObject({ kind: 'invalid_input' });
    expect(fetcher).not.toHaveBeenCalled();
    expect(glsNationalOverviewUrl(SLOVENIA, '0000000001', 1)).toBe(
      'https://gls-group.eu/app/service/open/rest/SI/en/rstt029?match=0000000001&type=&caller=witt002&millis=1');
  });

  it('recognizes the parcel by its day in Ljubljana time', async () => {
    await expect(new GLSNationalTracker(SLOVENIA, { fetcher: vi.fn().mockResolvedValue(json(delivered)) }).recognize(NUMBER))
      .resolves.toEqual({ known: true, lastActivityAt: null, lastActivityLocal: `${delivered.tuStatus[0]!.date}T00:00:00`, finished: true });
  });

  it('is suggested for ten digits from 70, and asked about them from Slovenia beside the others, from elsewhere or no country only last', () => {
    const number = '7000000001';
    expect(detectCarrierMatch(number).candidates).toContain('gls-si');
    for (const miss of ['07000000001', '7100000001', '700000001']) expect(detectCarrierMatch(miss).candidates ?? [], miss).not.toContain('gls-si');
    const asked = recognitionAskedCarriers(number, { countryHint: 'SI' });
    expect(asked).toContain('gls-si');
    expect(recognitionCandidates(number, { countryHint: 'SI' }).find(({ carrier }) => carrier === 'gls-si')).toEqual(expect.objectContaining({ countryMatch: 'home' }));
    for (const options of [{}, { countryHint: 'FR' }, { countryHint: 'DE' }]) {
      expect(recognitionAskedCarriers(number, options)).not.toContain('gls-si');
      expect(outsideCountryLast(number, 'gls-si', options)).toBe(true);
    }
  });
});
