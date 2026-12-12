import { execFileSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { audioDurationSeconds, MAX_ANSWER_SECONDS } from './audio-duration';

function syntheticAudio(seconds: number, format: 'ogg' | 'webm' | 'mp4' = 'ogg'): Uint8Array {
  const codec = format === 'mp4' ? ['-c:a', 'aac', '-movflags', 'frag_keyframe+empty_moov'] : ['-c:a', 'libopus', '-b:a', '8k'];
  return execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=8000:cl=mono', '-t', String(seconds), ...codec, '-f', format, 'pipe:1'], { maxBuffer: 5 * 1024 * 1024 });
}

describe('duração da defesa medida pelo servidor', () => {
  it('mede a mídia real e distingue 75 de 76 segundos', async () => {
    expect(await audioDurationSeconds(syntheticAudio(75))).toBeLessThanOrEqual(MAX_ANSWER_SECONDS + 1);
    expect(await audioDurationSeconds(syntheticAudio(77))).toBeGreaterThan(MAX_ANSWER_SECONDS + 1);
  });
  it.each(['webm', 'mp4'] as const)('mede também áudio %s', async format => {
    expect(await audioDurationSeconds(syntheticAudio(2, format))).toBeGreaterThan(1);
  });
  it('recusa bytes sem mídia válida', async () => {
    await expect(audioDurationSeconds(new TextEncoder().encode('OggSdummy'))).rejects.toThrow('Duração');
  });
});
