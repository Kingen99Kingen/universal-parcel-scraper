/** The sample rate of the clips `recognizeSpeech` takes. */
export const SPEECH_SAMPLE_RATE = 16_000;
/** Ten seconds of speech or so; a longer reply or clip is not a challenge's. */
const MAX_CLIP_BYTES = 2_000_000;
const MAX_REPLY_BYTES = 100_000;

/**
 * Checks a speech recognition address at setup, so a mistyped one fails there with a message that
 * leaves its key out: Google's speech API v2 `recognize` address with its key, as Chrome's own
 * speech input asked it.
 */
export function speechRecognitionUrl(raw: string): string {
  let url: URL;
  try { url = new URL(raw); } catch { throw new TypeError('The speech recognition address must be an HTTPS URL'); }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.hash) {
    throw new TypeError('The speech recognition address must be an HTTPS URL');
  }
  return url.href;
}

/**
 * The words a clip says, in lower case with single spaces, or null when the service heard none or
 * did not answer. The clip is 16 kHz mono 16-bit little-endian samples. The address, which holds
 * its key, is never put in an error.
 */
export async function recognizeSpeech(pcm: Uint8Array, options: { url: string; timeoutMs: number; signal?: AbortSignal; fetcher?: typeof fetch }): Promise<string | null> {
  if (!pcm.byteLength || pcm.byteLength > MAX_CLIP_BYTES) return null;
  const timeout = AbortSignal.timeout(Math.max(1, Math.floor(options.timeoutMs)));
  try {
    const response = await (options.fetcher ?? fetch)(options.url, { method: 'POST', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': `audio/l16; rate=${SPEECH_SAMPLE_RATE}` }, body: pcm as Uint8Array<ArrayBuffer>,
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout });
    if (!response.ok) { await response.body?.cancel().catch(() => {}); return null; }
    const reply = await response.text();
    if (reply.length > MAX_REPLY_BYTES) return null;
    // One JSON object a line: an empty result first, then the final one.
    for (const line of reply.split('\n').reverse()) {
      if (!line.startsWith('{')) continue;
      let said: unknown;
      try { said = (JSON.parse(line) as { result?: { alternative?: { transcript?: unknown }[] }[] }).result?.[0]?.alternative?.[0]?.transcript; }
      catch { continue; }
      const words = typeof said === 'string' ? said.toLowerCase().replace(/\s+/g, ' ').trim() : '';
      if (words && words.length <= 200) return words;
    }
    return null;
  } catch {
    options.signal?.throwIfAborted();
    return null;
  }
}
