import { MongoClient } from 'mongodb';
import { assertProductionProfileBankVersion, ProfileQuestionBankSchema } from '../src/domain/data-engineer/question-bank-contract';

async function main() {
  const { MONGODB_URI, MONGODB_DB = 'dataproof' } = process.env;
  if (!MONGODB_URI) throw new Error('Defina MONGODB_URI no ambiente privado.');
  const client = await new MongoClient(MONGODB_URI).connect();
  try {
    const collection = client.db(MONGODB_DB).collection<{
      _id: string;
      version: string;
      qualityRubric: unknown;
      templates: unknown[];
    }>('questionBanks');
    for (const profile of ['full-stack', 'ai-engineer'] as const) {
      const document = await collection.findOne({ _id: profile });
      if (!document) throw new Error(`Banco ${profile} não encontrado em ${MONGODB_DB}.`);
      const bank = ProfileQuestionBankSchema.parse({
        profile,
        version: document.version,
        qualityRubric: document.qualityRubric,
        templates: document.templates,
      });
      assertProductionProfileBankVersion(bank.version);
      const analysis = bank.templates.filter((template) => template.kind === 'analysis').length;
      const practice = bank.templates.filter((template) => template.kind === 'practice').length;
      console.log(`${profile}: ${bank.version}, ${analysis} análises e ${practice} práticas; contrato válido.`);
    }
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao verificar os bancos privados no MongoDB.');
  process.exitCode = 1;
});
