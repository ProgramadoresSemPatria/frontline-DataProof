import { describe, expect, it } from 'vitest';
import { createSeededRandom } from './seeded-random';

describe('gerador pseudoaleatório determinístico por semente', () => {
  it('produz sequência reproduzível e valida argumentos', () => {
    const a = createSeededRandom('semente-fixa');
    const b = createSeededRandom('semente-fixa');

    expect(a.next()).toBe(b.next());
    expect(a.integer(1, 10)).toBe(b.integer(1, 10));
    expect(a.pick(['x', 'y', 'z'])).toBe(b.pick(['x', 'y', 'z']));
    expect(a.shuffle([1, 2, 3, 4])).toEqual(b.shuffle([1, 2, 3, 4]));
  });

  it('rejeita semente vazia, intervalo inválido e lista vazia', () => {
    expect(() => createSeededRandom('')).toThrow(/semente precisa ser informada/i);

    const rng = createSeededRandom('semente-valida');
    expect(() => rng.integer(5, 2)).toThrow(/inteiros válidos/i);
    expect(() => rng.integer(1.5, 3)).toThrow(/inteiros válidos/i);
    expect(() => rng.integer(1, 3.5)).toThrow(/inteiros válidos/i);
    expect(() => rng.pick([])).toThrow(/lista vazia/i);
  });
});
