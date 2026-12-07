import 'server-only';
import { z } from 'zod';

const Env = z.object({
  MONGODB_URI: z.string().min(1),
  MONGODB_DB: z.string().min(1).default('dataproof'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET precisa de ao menos 32 caracteres'),
  VARIANT_SECRET: z.string().min(32, 'VARIANT_SECRET precisa de ao menos 32 caracteres'),
});

let cached: z.infer<typeof Env> | null = null;
/** Lido sob demanda (não no import) para o build não exigir segredos. */
export function env() {
  cached ??= Env.parse(process.env);
  return cached;
}
