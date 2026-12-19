import { describe, expect, it, vi } from 'vitest';
import { recognizeSpeech, speechRecognitionUrl } from './speech.js';

const URL = 'https://speech.invalid/recognize?output=json&lang=en-US&key=KEY';
const PCM = new Uint8Array([1, 0, 2, 0]);
const reply = (body: string, status = 200) => vi.fn<typeof fetch>().mockResolvedValue(new Response(body, { status }));

describe('speech recognition', () => {
  it('sends the clip as 16 kHz linear samples and takes the final line\'s first words, in lower case', async () => {
    const fetcher = reply('{"result":[]}\n{"result":[{"alternative":[{"transcript":"Seven  Two\\tNine","confidence":0.9},{"transcript":"other"}],"final":true}],"result_index":0}\n');
    await expect(recognizeSpeech(PCM, { url: URL, timeoutMs: 1_000, fetcher })).resolves.toBe('seven two nine');
    const [address, init] = fetcher.mock.calls[0]!;
    expect(address).toBe(URL);
    expect(init).toMatchObject({ method: 'POST', redirect: 'error', headers: { 'Content-Type': 'audio/l16; rate=16000' }, body: PCM });
  });

  it('hears nothing in an empty answer, a refusal, a broken reply, a failed request or an empty clip', async () => {
    for (const fetcher of [reply('{"result":[]}\n'), reply('', 403), reply('{"result":[{"alternative":[{"transcript":'), reply(`{"result":[{"alternative":[{"transcript":"${'a'.repeat(201)}"}]}]}`)]) {
      await expect(recognizeSpeech(PCM, { url: URL, timeoutMs: 1_000, fetcher })).resolves.toBeNull();
    }
    await expect(recognizeSpeech(PCM, { url: URL, timeoutMs: 1_000, fetcher: vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed')) })).resolves.toBeNull();
    const unused = reply('');
    await expect(recognizeSpeech(new Uint8Array(), { url: URL, timeoutMs: 1_000, fetcher: unused })).resolves.toBeNull();
    expect(unused).not.toHaveBeenCalled();
  });

  it('lets the caller\'s cancellation through', async () => {
    const controller = new AbortController();
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => { controller.abort(new Error('stopped')); throw new Error('aborted'); });
    await expect(recognizeSpeech(PCM, { url: URL, timeoutMs: 1_000, signal: controller.signal, fetcher })).rejects.toThrow('stopped');
  });

  it('takes only an HTTPS address, and never repeats one it refuses', () => {
    expect(speechRecognitionUrl(URL)).toBe(URL);
    for (const raw of ['http://speech.invalid/?key=SECRET', 'https://user:SECRET@speech.invalid/', 'https://speech.invalid/?key=SECRET#x', 'SECRET']) {
      expect(() => speechRecognitionUrl(raw)).toThrow(new TypeError('The speech recognition address must be an HTTPS URL'));
    }
  });
});
