import { seedDataEngineerQuestionBank } from './data-engineer-question-bank-seed';

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--replace')) throw new Error('Argumento inválido. O único argumento opcional é --replace.');
  const { MONGODB_URI, MONGODB_DB = 'dataproof' } = process.env;
  if (!MONGODB_URI) throw new Error('Defina MONGODB_URI (veja .env.example).');
  const sourcePath = process.env.DATA_ENGINEER_QUESTION_BANK_SOURCE_PATH
    ?? process.env.DATA_ENGINEER_QUESTION_BANK_PATH
    ?? '.private/data-engineer-question-bank.json';

  const result = await seedDataEngineerQuestionBank({
    uri: MONGODB_URI,
    dbName: MONGODB_DB,
    sourcePath,
    replaceExisting: args.includes('--replace'),
  });
  console.log(result);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao carregar o banco privado Data Engineer.');
  process.exitCode = 1;
});
