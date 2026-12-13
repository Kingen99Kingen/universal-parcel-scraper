import { smartKargoAdapter } from '../akasa-air-cargo/adapter.js';
import type { SmartKargoPortal } from '../akasa-air-cargo/smartKargo.js';
import { stageForWording } from '../akasa-air-cargo/status.js';

/** Widerøe's SmartKargo tracker, opened from its link with the prefix 701; the milestones are the platform's. */
export const WIDEROE: SmartKargoPortal = {
  provider: 'wideroe-cargo', tracker: 'https://wf.smartkargo.com/FrmAWBTracking.aspx', prefix: '701', route: 'link', stageForWording,
};

// No recognition: every airline's waybills share the format, so no detection rule offers Widerøe Cargo.
export const adapter = smartKargoAdapter(WIDEROE);
