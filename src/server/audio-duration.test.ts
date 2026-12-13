import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { audioDurationSeconds, MAX_ANSWER_SECONDS } from './audio-duration';

function syntheticAudio(seconds: number, format: 'ogg' | 'webm' | 'mp4' = 'ogg'): Uint8Array {
  const codec = format === 'mp4' ? ['-c:a', 'aac', '-movflags', 'frag_keyframe+empty_moov'] : ['-c:a', 'libopus', '-b:a', '8k'];
  return execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=8000:cl=mono', '-t', String(seconds), ...codec, '-f', format, 'pipe:1'], { maxBuffer: 5 * 1024 * 1024 });
}

describe('duração da defesa medida pelo servidor', () => {
  it('mede a mídia real e distingue 75 de 76 segundos', { timeout: 25_000 }, async () => {
    expect(await audioDurationSeconds(syntheticAudio(75))).toBeLessThanOrEqual(MAX_ANSWER_SECONDS + 1);
    expect(await audioDurationSeconds(syntheticAudio(77))).toBeGreaterThan(MAX_ANSWER_SECONDS + 1);
  });
  it.each(['webm', 'mp4'] as const)('mede também áudio %s', { timeout: 15_000 }, async format => {
    expect(await audioDurationSeconds(syntheticAudio(2, format))).toBeGreaterThan(1);
  });
  it('recusa bytes sem mídia válida', async () => {
    await expect(audioDurationSeconds(new TextEncoder().encode('OggSdummy'))).rejects.toThrow('Duração');
  });

  it('encerra ffprobe em timeout, excesso de saída e trata erro de stdin', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    const kill = vi.fn();
    const stdout = new EventEmitter() as EventEmitter & { setEncoding: ReturnType<typeof vi.fn> };
    stdout.setEncoding = vi.fn();
    const stdin = new EventEmitter() as EventEmitter & { end: ReturnType<typeof vi.fn> };
    stdin.end = vi.fn();
    const proc = Object.assign(new EventEmitter(), { stdout, stdin, kill });

    vi.doMock('node:child_process', () => ({ spawn: () => proc }));
    const { audioDurationSeconds: mockedDuration } = await import('./audio-duration');

    const promise = mockedDuration(new Uint8Array([1, 2, 3]));
    stdin.emit('error', new Error('EPIPE'));
    stdout.emit('data', 'x'.repeat(500_001));
    expect(kill).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(kill).toHaveBeenCalledTimes(2);
    proc.emit('close', 0);
    await expect(promise).rejects.toThrow('Duração');

    vi.doUnmock('node:child_process');
    vi.useRealTimers();
  });
});
