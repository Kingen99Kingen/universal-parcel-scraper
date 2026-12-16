import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isValidCpf } from '../../core/detection/index.js';
import { adapter, BraspressTracker, braspressTrackerUrl } from './adapter.js';
import { normalizeBraspressCpf, parseBraspress } from './parser.js';

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
// Eleven digits whose second check digit is wrong: no one's CPF, and the control Braspress's own check refuses.
const CONTROL = '12345678901';

/** A fetcher that answers each URL from the map, recording what was asked. */
function answering(pages: Record<string, { status?: number; body: string }>) {
  const asked: { url: string; referer: string | null; cookie: string | null }[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const headers = new Headers(init?.headers);
    asked.push({ url, referer: headers.get('referer'), cookie: headers.get('cookie') });
    const page = pages[url];
    const response = page ? new Response(page.body, { status: page.status ?? 200, headers: {
      'content-type': 'text/html;charset=UTF-8', 'set-cookie': 'JSESSIONID=session; Path=/',
    } }) : new Response('', { status: 404 });
    // The cookie jar files a cookie under the URL that answered.
    Object.defineProperty(response, 'url', { value: url });
    return response;
  }) as typeof fetch;
  return { fetcher, asked };
}

describe('Braspress CPF', () => {
  it('takes eleven digits with valid check digits, bare or written with dots and a dash', () => {
    expect(isValidCpf(CONTROL)).toBe(false);
    expect(isValidCpf('123.456.789-01')).toBe(false);
    expect(() => normalizeBraspressCpf(CONTROL)).toThrow(expect.objectContaining({ kind: 'invalid_input' }));
    // Eleven equal digits pass the arithmetic, and are no CPF.
    expect(isValidCpf('11111111111')).toBe(false);
    expect(isValidCpf('1234567890')).toBe(false);
    expect(isValidCpf('1234567890a')).toBe(false);
    // Of the hundred endings of nine digits, exactly one carries both check digits.
    const endings = Array.from({ length: 100 }, (_, at) => String(at).padStart(2, '0'));
    for (const base of ['123456789', '987654321', '000000017']) {
      const valid = endings.filter((ending) => isValidCpf(base + ending));
      expect(valid).toHaveLength(1);
      expect(isValidCpf(`${base.slice(0, 3)}.${base.slice(3, 6)}.${base.slice(6)}-${valid[0]}`)).toBe(true);
      expect(normalizeBraspressCpf(` ${base}${valid[0]} `)).toHaveLength(11);
    }
  });
});

describe('Braspress tracker replies', () => {
  it('reads Braspress\'s own refusal of a tax id as invalid input', () => {
    expect(() => parseBraspress(fixture('find-invalid.html'))).toThrow(expect.objectContaining({ kind: 'invalid_input' }));
  });

  it('reads the notice that nothing was found as not found', () => {
    expect(() => parseBraspress(fixture('find-none.html'))).toThrow(expect.objectContaining({ kind: 'not_found' }));
  });

  it('reads the shipment with the newest history entry of several, with its history, newest first', () => {
    const result = parseBraspress(fixture('find-synthetic.html'));
    expect(result).toMatchObject({
      status: 'in_transit', current_stage: 'in_transit', last_status_text: 'EM TRÂNSITO - FONE',
      last_update: null, last_update_local: '2026-12-15T22:30', expected_delivery: '2026-12-18', service_name: 'RODOVIÁRIO',
    });
    // A run of digits that could be a phone or tax id number is not read.
    expect(result.events!.map((event) => [event.local_time, event.description, event.stage ?? null])).toEqual([
      ['2026-12-15T22:30', 'EM TRÂNSITO - FONE', 'in_transit'],
      ['2026-12-14T08:05', 'MERCADORIA RECEBIDA PARA TRANSPORTE', 'in_transit'],
    ]);
  });

  it('reads a single shipment with every history on the page, and no expected day once delivered', () => {
    const html = fixture('find-synthetic.html')
      .replace(/<tr><td class="dt-nf">1002<\/td>.*?<\/tr>/s, '')
      .replace(/<div class="details-container">\s*<div class="vertical-time-line-date">14\/12.*?<\/div>\s*<\/div>/s, '');
    const result = parseBraspress(html);
    expect(result).toMatchObject({ status: 'delivered', current_stage: 'delivered', last_status_text: 'ENTREGA REALIZADA', expected_delivery: null });
    expect(result.events!).toHaveLength(2);
  });

  it('keeps the stage of the last staged entry under an unstaged newer one', () => {
    const html = fixture('find-synthetic.html').replace('EM TRÂNSITO - FONE 11 9876-5432', 'FINALIZADO');
    expect(parseBraspress(html)).toMatchObject({ last_status_text: 'FINALIZADO', current_stage: 'in_transit' });
  });

  it('refuses histories that do not pair with the shipments, an uneven history and an unknown page', () => {
    const unpaired = fixture('find-synthetic.html').replace(/<div class="details-container">[\s\S]*?<\/div>\s*<\/div>/, '');
    expect(() => parseBraspress(unpaired)).toThrow(expect.objectContaining({ kind: 'schema' }));
    const uneven = fixture('find-synthetic.html').replace('<div class="vertical-time-line-info">ENTREGA REALIZADA</div>', '');
    expect(() => parseBraspress(uneven)).toThrow(expect.objectContaining({ kind: 'schema' }));
    const undated = fixture('find-synthetic.html').replace('15/12/2026 22:30', '31/02/2026 22:30');
    expect(() => parseBraspress(undated)).toThrow(expect.objectContaining({ kind: 'schema' }));
    expect(() => parseBraspress('<html><body><p>Manutenção</p></body></html>')).toThrow(expect.objectContaining({ kind: 'schema' }));
    expect(() => parseBraspress('<html><body><div class="alert alert-danger">Serviço indisponível</div></body></html>'))
      .toThrow(expect.objectContaining({ kind: 'schema' }));
    expect(() => parseBraspress('<html><head><title>Access Denied</title></head><body></body></html>'))
      .toThrow(expect.objectContaining({ kind: 'challenge' }));
  });
});

describe('Braspress tracker', () => {
  it('opens the frame\'s page for the CPF, then follows its search with the session and the frame as referrer', async () => {
    const { fetcher, asked } = answering({
      [braspressTrackerUrl('', CONTROL)]: { body: fixture('frame-invalid.html') },
      [braspressTrackerUrl('find', CONTROL)]: { body: fixture('find-invalid.html') },
    });
    await expect(new BraspressTracker({ fetcher }).search(CONTROL, AbortSignal.timeout(5_000), 5_000))
      .rejects.toMatchObject({ kind: 'invalid_input' });
    expect(asked.map(({ url }) => url)).toEqual([
      `https://blue.braspress.com/w/tracking/?cpfCnpj=${CONTROL}&pedidoNf=`,
      `https://blue.braspress.com/w/tracking/find?cpfCnpj=${CONTROL}&pedidoNf=`,
    ]);
    expect(asked[0]).toMatchObject({ referer: 'https://www.braspress.com/' });
    expect(asked[1]).toMatchObject({ referer: braspressTrackerUrl('', CONTROL), cookie: 'JSESSIONID=session' });
  });

  it('follows no search for another tax id', async () => {
    const { fetcher, asked } = answering({
      [braspressTrackerUrl('', CONTROL)]: { body: fixture('frame-invalid.html').replace(`cpfCnpj=${CONTROL}`, 'cpfCnpj=12345678902') },
    });
    await expect(new BraspressTracker({ fetcher }).search(CONTROL, AbortSignal.timeout(5_000), 5_000))
      .rejects.toMatchObject({ kind: 'schema' });
    expect(asked).toHaveLength(1);
  });

  it('reads a refusal as a challenge and a moved tracker as a transport failure', async () => {
    const refused = answering({ [braspressTrackerUrl('', CONTROL)]: { status: 403, body: '' } });
    await expect(new BraspressTracker({ fetcher: refused.fetcher }).search(CONTROL, AbortSignal.timeout(5_000), 5_000))
      .rejects.toMatchObject({ kind: 'challenge' });
    const moved = answering({ [braspressTrackerUrl('', CONTROL)]: { status: 302, body: '' } });
    await expect(new BraspressTracker({ fetcher: moved.fetcher }).search(CONTROL, AbortSignal.timeout(5_000), 5_000))
      .rejects.toMatchObject({ kind: 'transport' });
  });

  it('asks nothing about a number that is not a CPF', async () => {
    const { fetcher, asked } = answering({});
    const tracker = adapter({ fetcher, recorder: undefined as never, env: {}, trawl: null, browserExecutablePath: null });
    await expect(tracker.track({ number: CONTROL })).rejects.toMatchObject({ kind: 'invalid_input' });
    await expect(tracker.track({ number: 'BR123456789' })).rejects.toMatchObject({ kind: 'invalid_input' });
    expect(asked).toEqual([]);
  });
});
