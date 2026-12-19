import { describe, expect, it } from 'vitest';
import { boundedText, textMatch } from './request.js';

/** An answer sent in `chunks` with no length, as a chunked reply is, counting the chunks it was asked for. */
function streamed(chunks: string[]) {
  const encoder = new TextEncoder();
  let pulled = 0;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulled === chunks.length) return controller.close();
      controller.enqueue(encoder.encode(chunks[pulled++]));
    },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  return { response: new Response(body), pulled: () => pulled, cancelled: () => cancelled };
}

describe('bounded shop platform answers', () => {
  it('reads an answer within its size whole', async () => {
    await expect(boundedText(streamed(['{"a":', '1}']).response, 16)).resolves.toBe('{"a":1}');
    await expect(boundedText(new Response(null, { status: 204 }), 16)).resolves.toBe('');
  });

  it('stops reading an answer without a length once it passes the size, and cancels the rest', async () => {
    const answer = streamed(Array.from({ length: 100 }, () => 'x'.repeat(10)));
    await expect(boundedText(answer.response, 25)).rejects.toThrow('too large');
    expect(answer.pulled()).toBeLessThan(5);
    expect(answer.cancelled()).toBe(true);
  });

  it('counts bytes, not characters', async () => {
    // Twelve characters of two bytes each: 24 bytes, past 16.
    await expect(boundedText(streamed(['é'.repeat(12)]).response, 16)).rejects.toThrow('too large');
    await expect(boundedText(streamed(['é'.repeat(8)]).response, 16)).resolves.toBe('é'.repeat(8));
  });

  it('refuses an answer whose stated length passes the size without reading it', async () => {
    const answer = streamed(['x']);
    const response = new Response(answer.response.body, { headers: { 'Content-Length': '1000' } });
    await expect(boundedText(response, 16)).rejects.toThrow('too large');
    expect(answer.pulled()).toBe(0);
  });

  it('looks for a match only as far as the size in bytes', async () => {
    await expect(textMatch(streamed(['<p>', 'key: "ab', 'c"</p>']).response, /key: "(\w+)"/, 64)).resolves.toMatchObject({ 1: 'abc' });
    const far = streamed([...Array.from({ length: 50 }, () => 'é'.repeat(10)), 'key: "abc"']);
    await expect(textMatch(far.response, /key: "(\w+)"/, 100)).resolves.toBeUndefined();
    expect(far.pulled()).toBeLessThan(10);
  });
});
