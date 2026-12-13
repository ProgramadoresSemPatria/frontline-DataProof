import { describe, expect, it } from 'vitest';
import { checkInKindSchema, hasCheckIn } from './checkin';

describe('check-in', () => {
  it('só conclui com selfie e documento', () => {
    expect(hasCheckIn(undefined)).toBe(false);
    expect(hasCheckIn({})).toBe(false);
    expect(hasCheckIn({ selfie: new Date() })).toBe(false);
    expect(hasCheckIn({ documento: new Date() })).toBe(false);
    expect(hasCheckIn({ selfie: new Date(), documento: new Date() })).toBe(true);
  });

  it('aceita só os tipos conhecidos', () => {
    expect(checkInKindSchema.safeParse('selfie').success).toBe(true);
    expect(checkInKindSchema.safeParse('sem_rosto').success).toBe(false);
  });
});
