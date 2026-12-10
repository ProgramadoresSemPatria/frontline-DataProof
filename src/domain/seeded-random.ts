import { createHash, createHmac } from 'node:crypto';

export type SeededRandom = {
  next(): number;
  integer(min: number, max: number): number;
  pick<T>(values: readonly T[]): T;
  shuffle<T>(values: readonly T[]): T[];
};

/** HMAC em contador para uma sequência reproduzível sem estado de seed de 32 bits. */
export function createSeededRandom(seed: string): SeededRandom {
  if (!seed) throw new Error('A semente precisa ser informada.');

  const key = createHash('sha256').update(seed, 'utf8').digest();
  let counter = 0;

  const next = () => {
    const digest = createHmac('sha256', key).update(String(counter++)).digest();
    const value = digest.readBigUInt64BE(0) >> BigInt(11);
    return Number(value) / 2 ** 53;
  };

  const integer = (min: number, max: number) => {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
      throw new Error('O intervalo aleatório precisa conter inteiros válidos.');
    }
    return min + Math.floor(next() * (max - min + 1));
  };

  const pick = <T,>(values: readonly T[]) => {
    if (values.length === 0) throw new Error('Não é possível escolher de uma lista vazia.');
    return values[integer(0, values.length - 1)];
  };

  const shuffle = <T,>(values: readonly T[]) => {
    const shuffled = [...values];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const otherIndex = integer(0, index);
      [shuffled[index], shuffled[otherIndex]] = [shuffled[otherIndex], shuffled[index]];
    }
    return shuffled;
  };

  return { next, integer, pick, shuffle };
}
