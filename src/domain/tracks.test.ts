import { describe, expect, it } from 'vitest';
import { TRACKS, getBlock, getTrack } from './tracks';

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
});
