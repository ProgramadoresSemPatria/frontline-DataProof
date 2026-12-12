import 'server-only';
import { spawn } from 'node:child_process';

export const MAX_ANSWER_SECONDS = 75;

/** Lê a duração real do arquivo recebido sem guardar o áudio em disco. */
export function audioDurationSeconds(bytes: Uint8Array): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = spawn('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'packet=pts_time,duration_time', '-of', 'csv=p=0', 'pipe:0'], { stdio: ['pipe', 'pipe', 'ignore'] });
    let output = '';
    const timer = setTimeout(() => probe.kill(), 10_000);
    probe.stdout.setEncoding('utf8');
    probe.stdout.on('data', (part: string) => { output += part; if (output.length > 500_000) probe.kill(); });
    probe.on('error', reject);
    probe.on('close', code => {
      clearTimeout(timer);
      const seconds = Math.max(...output.trim().split(/\r?\n/).map(line => {
        const [start, length] = line.split(',').map(Number);
        return Number.isFinite(start) && Number.isFinite(length) ? start + length : 0;
      }));
      if (code !== 0 || !Number.isFinite(seconds) || seconds <= 0) reject(new Error('Duração de áudio inválida ou indisponível.'));
      else resolve(seconds);
    });
    probe.stdin.on('error', () => {});
    probe.stdin.end(bytes);
  });
}
