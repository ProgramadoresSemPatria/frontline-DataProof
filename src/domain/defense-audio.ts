import { z } from 'zod';

export const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
export const audioInputSchema = z.object({
  questionIndex: z.enum(['0', '1', '2']).transform(Number),
  mimeType: z.enum(['audio/webm', 'audio/ogg', 'audio/mp4']),
});

export function hasAudioSignature(mimeType: z.infer<typeof audioInputSchema>['mimeType'], bytes: Uint8Array) {
  if (mimeType === 'audio/webm') return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  const text = new TextDecoder();
  if (mimeType === 'audio/ogg') return text.decode(bytes.slice(0, 4)) === 'OggS';
  return text.decode(bytes.slice(4, 8)) === 'ftyp';
}
