import { assertProductionProfileBankVersion } from '../src/domain/data-engineer/question-bank-contract';
import { seedProfileQuestionBank } from './profile-question-bank-seed';
import { readFile } from 'node:fs/promises';

async function main() {
  const args = process.argv.slice(2);
  const profile = args.find((arg) => arg === 'full-stack' || arg === 'ai-engineer');
  if (!profile || args.some((arg) => arg !== profile && arg !== '--replace')) {
    throw new Error('Uso: npm run db:seed:profile-question-bank -- <full-stack|ai-engineer> [--replace]');
  }
  const { MONGODB_URI, MONGODB_DB = 'dataproof' } = process.env;
  if (!MONGODB_URI) throw new Error('Defina MONGODB_URI no ambiente privado.');
  const variable = profile === 'full-stack' ? 'FULL_STACK_QUESTION_BANK_SOURCE_PATH' : 'AI_ENGINEER_QUESTION_BANK_SOURCE_PATH';
  const sourcePath = process.env[variable] ?? `.private/${profile}-question-bank.json`;
  const source = JSON.parse(await readFile(sourcePath, 'utf8')) as { version?: unknown };
  if (typeof source.version !== 'string') throw new Error('A fonte do banco precisa informar a versão aprovada.');
  assertProductionProfileBankVersion(source.version);
  console.log(await seedProfileQuestionBank({
    uri: MONGODB_URI,
    dbName: MONGODB_DB,
    sourcePath,
    profile,
    replaceExisting: args.includes('--replace'),
  }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao carregar o banco privado de perfil.');
  process.exitCode = 1;
});
