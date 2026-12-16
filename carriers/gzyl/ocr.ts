import { OcrWorker } from '../../core/transport/ocrWorker.js';

/** The Hualei picture check's four capitals and digits, read by the shared text model once a picture needs reading. */
export class HualeiOcr extends OcrWorker {
  constructor(provider = 'Hualei') {
    super(provider, new URL('../../core/transport/text-captcha-worker.mjs', import.meta.url), { profile: 'hualei' });
  }

  override async solve(bytes: Uint8Array, signal: AbortSignal): Promise<string> {
    return (await super.solve(bytes, signal)).toUpperCase();
  }
}
