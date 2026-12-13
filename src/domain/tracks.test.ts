import { describe, expect, it } from 'vitest';
import { TRACKS, getBlock, getTrack, hasDefense } from './tracks';

describe('catálogo de trilhas e blocos', () => {
  it('encontra trilha existente e retorna null para inexistente', () => {
    const track = getTrack('data-engineer');
    expect(track?.id).toBe('data-engineer');
    expect(getTrack('trilha-inexistente')).toBeNull();
  });

  it('encontra bloco existente na trilha e retorna null para inexistente', () => {
    const track = TRACKS[0];
    expect(getBlock(track, 'de-ingestao')?.id).toBe('de-ingestao');
    expect(getBlock(track, 'bloco-inexistente')).toBeNull();
  });

  it('a entrevista vale para os três perfis pelo catálogo e não para trilhas desconhecidas', () => {
    expect(TRACKS.map(track => hasDefense(track.id))).toEqual([true, true, true]);
    expect(hasDefense('trilha-inexistente')).toBe(false);
  });
});
