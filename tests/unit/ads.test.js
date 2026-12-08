import { describe, it, expect } from 'vitest';
import { pickAd } from '../../src/lib/ads.js';

const ads = [
  { position: 'top', sponsor: 'A', from: '2027-01-01', until: '2027-01-31' },
  { position: 'side', sponsor: 'B' },
];

describe('რეკლამის არჩევა', () => {
  it('ვადის გარეთ რეკლამა არ ჩანს', () => {
    expect(pickAd(ads, 'top', '2026-12-31')).toBeNull();
    expect(pickAd(ads, 'top', '2027-02-01')).toBeNull();
  });
  it('ვადის პირველ და ბოლო დღეს ჩანს', () => {
    expect(pickAd(ads, 'top', '2027-01-01').sponsor).toBe('A');
    expect(pickAd(ads, 'top', '2027-01-31').sponsor).toBe('A');
  });
  it('უვადო რეკლამა ყოველთვის ჩანს, სხვა პოზიციაზე კი არა', () => {
    expect(pickAd(ads, 'side', '2030-01-01').sponsor).toBe('B');
    expect(pickAd(ads, 'feed', '2030-01-01')).toBeNull();
  });
  it('ცარიელ სიაზე null', () => expect(pickAd([], 'top')).toBeNull());
});
