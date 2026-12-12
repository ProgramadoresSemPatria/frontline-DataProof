import 'server-only';
import { z } from 'zod';

const optionalNonEmpty = z
  .string()
  .optional()
  .transform(value => {
    const trimmed = value?.trim();
    return trimmed ? trimmed : undefined;
  });

const Env = z.object({
  MONGODB_URI: z.string().min(1),
  MONGODB_DB: z.string().min(1).default('dataproof'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET precisa de ao menos 32 caracteres'),
  VARIANT_SECRET: z.string().min(32, 'VARIANT_SECRET precisa de ao menos 32 caracteres'),
  A7_AI_ENABLED: z.enum(['0', '1']).default('0'),
  OPENAI_API_KEY: z.string().optional(),
  /** Link opcional do pacote/instalador do DataProof Exam exibido na tela de instruções. */
  DATAPROOF_EXAM_DOWNLOAD_URL: optionalNonEmpty.pipe(z.string().url().optional()),
  /** Senha de saída opcional do arquivo .seb do Plano B (gravada apenas como hash SHA-256). */
  SEB_QUIT_PASSWORD: optionalNonEmpty,
  /** Salt em Base64 opcional para alinhar a Config Key de `/dataproof.seb` a uma chave rotacionada. */
  SEB_EXAM_KEY_SALT: optionalNonEmpty,
});

let cached: z.infer<typeof Env> | null = null;
/** Lido sob demanda (não no import) para o build não exigir segredos. */
export function env() {
  cached ??= Env.parse(process.env);
  return cached;
}
