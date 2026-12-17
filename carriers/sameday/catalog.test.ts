import { describe, expect, it } from 'vitest';
import { detectCarrierMatch } from '../../core/detection/index.js';

describe('Sameday detection', () => {
  it('offers Sameday for an AWB whose client code holds a digit before LN, LL or HD', () => {
    for (const number of ['1ZZ9LN999999980', '1XZ9LN000000000001', '1ZZ9LL000000001', '1XZ9LL999999999980', '1Q9QHD999999990', '1Q9QHD999999999001']) {
      expect(detectCarrierMatch(number), number).toMatchObject({
        carrier: 'unknown', confidence: 'low', candidates: ['sameday'],
      });
    }
  });

  it('needs a letter to open the client code, LN, LL or HD after it and nine to twelve digits before any parcel suffix', () => {
    for (const number of ['10Z9LN000000001', '1ZZ9LX000000001', '1ZZ9NL000000001', '1ZZ9LN00000001', '1ZZ9LL0000000000101', '1Q9QDH999999990', '1Q9QHD99999999', '10Q9HD999999990']) {
      expect(detectCarrierMatch(number).candidates).not.toContain('sameday');
    }
  });

  it('offers Sameday for an AWB that starts with 2 or 4 only when LN, LL or HD follows the client code', () => {
    for (const number of ['2QXZLN99999999990', '2Q9ZLL999999990', '2QXZHD999999999001', '4QXZLN999999990', '4QXZLN999999999990', '4Q9ZHD999999990']) {
      expect(detectCarrierMatch(number), number).toMatchObject({ carrier: 'unknown', confidence: 'low', candidates: ['sameday'] });
    }
    for (const number of ['2QXZZ99999999990', '2QXZZZ99999999990', '3QXZLN99999999990', '20XZLN99999999990',
      '4QXZZ99999999990', '4QXZZZ999999990', '40XZLN999999990', '5QXZLN999999990', '4QXZLN99999999']) {
      expect(detectCarrierMatch(number).candidates ?? [], number).not.toContain('sameday');
    }
  });

  it('offers Sameday for a parcel number, the AWB and a three-digit suffix starting with 0', () => {
    for (const number of ['1ZZZ0000000001001', '1ZZZZ000000000001012', '1ZZ9LN0000000001001', '1ZZZ000000001001']) {
      expect(detectCarrierMatch(number), number).toMatchObject({ carrier: 'unknown', confidence: 'low', candidates: ['sameday'] });
    }
    for (const number of ['1ZZZ0000000001101', '1ZZZ0000000000001001', '1ZZ9LN0000000001101']) {
      expect(detectCarrierMatch(number).candidates ?? [], number).not.toContain('sameday');
    }
  });
});
