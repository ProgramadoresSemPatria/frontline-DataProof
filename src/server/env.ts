import 'server-only';
import { z } from 'zod';

const Env = z.object({
  MONGODB_URI: z.string().min(1),
  MONGODB_DB: z.string().min(1).default('dataproof'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET precisa de ao menos 32 caracteres'),
  VARIANT_SECRET: z.string().min(32, 'VARIANT_SECRET precisa de ao menos 32 caracteres'),
  /** Config Keys do Safe Exam Browser aceitas, separadas por vírgula. Vazio = prova abre no navegador comum. */
  SEB_CONFIG_KEYS: z.string().default('').transform(s => s.split(',').map(k => k.trim().toLowerCase()).filter(Boolean)),
  /** Senha de saída do SEB (vai no arquivo .seb só como hash). Opcional. */
  SEB_QUIT_PASSWORD: z.string().optional(),
});

let cached: z.infer<typeof Env> | null = null;
/** Lido sob demanda (não no import) para o build não exigir segredos. */
export function env() {
  cached ??= Env.parse(process.env);
  return cached;
}

/** Prova de certificação exige o Safe Exam Browser? */
export const sebRequired = () => env().SEB_CONFIG_KEYS.length > 0;
