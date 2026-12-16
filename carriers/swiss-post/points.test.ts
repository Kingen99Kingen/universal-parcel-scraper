import { describe, expect, it } from 'vitest';
import points from './points.json' with { type: 'json' };
import { swissPostPoint } from './points.js';

describe('swissPostPoint', () => {
  it('finds every listed point by its own name, with its address', () => {
    for (const [name, street, zip, town] of points) {
      expect(swissPostPoint(name!)).toBe(`${name}\n${street}\n${zip} ${town}`);
    }
  });

  it('reads a scan\'s place in its own word order, without the network\'s name', () => {
    expect(swissPostPoint('Zürich City PickMup 8001')).toBe('PickMup Zürich City\nLöwenstrasse 35\n8001 Zürich');
    expect(swissPostPoint('Zürich Sihlpost My Post 24 8004')).toBe('My Post 24 8004 Zürich Sihlpost\nKasernenstrasse 97\n8004 Zürich');
    // The former tracker ended the name with the site number.
    expect(swissPostPoint('Zürich Sihlpost My Post 24 800473')).toBe('My Post 24 8004 Zürich Sihlpost\nKasernenstrasse 97\n8004 Zürich');
  });

  it('matches the postcode the listed name carries or the address\'s, and nothing else', () => {
    // Listed as "My Post Service 8325 Effretikon MPS Distributionsbasis", at Vogelsangstrasse 14, 8307 Effretikon.
    const effretikon = 'My Post Service 8325 Effretikon MPS Distributionsbasis\nVogelsangstrasse 14\n8307 Effretikon';
    expect(swissPostPoint('Effretikon MPS Distributionsbasis 8325')).toBe(effretikon);
    expect(swissPostPoint('Effretikon MPS Distributionsbasis 8307')).toBe(effretikon);
    expect(swissPostPoint('Effretikon MPS Distributionsbasis 8000')).toBe('Effretikon MPS Distributionsbasis 8000');
  });
});
