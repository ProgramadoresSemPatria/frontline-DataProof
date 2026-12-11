import { describe, expect, it } from 'vitest';
import { audioInputSchema, hasAudioSignature } from './defense-audio';

describe('entrada de áudio da defesa', () => {
  it('aceita somente os três índices e os três formatos', () => {
    expect(audioInputSchema.parse({ questionIndex: '0', mimeType: 'audio/webm' }).questionIndex).toBe(0);
    expect(audioInputSchema.safeParse({ questionIndex: null, mimeType: 'audio/webm' }).success).toBe(false);
    expect(audioInputSchema.safeParse({ questionIndex: '2', mimeType: 'audio/webm' }).success).toBe(true);
    expect(audioInputSchema.safeParse({ questionIndex: '3', mimeType: 'audio/webm' }).success).toBe(false);
    expect(audioInputSchema.safeParse({ questionIndex: '1', mimeType: 'audio/mpeg' }).success).toBe(false);
  });

  it('recusa conteúdo incompatível com o tipo anunciado', () => {
    expect(hasAudioSignature('audio/webm', Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3]))).toBe(true);
    expect(hasAudioSignature('audio/webm', new TextEncoder().encode('texto'))).toBe(false);
    expect(hasAudioSignature('audio/ogg', new TextEncoder().encode('OggS'))).toBe(true);
    expect(hasAudioSignature('audio/mp4', new TextEncoder().encode('1234ftyp'))).toBe(true);
  });
});
