import 'server-only';
import { DataEngineerQuestionBankSchema, withoutLegacyBankContent } from '@/domain/data-engineer/question-bank-contract';
import { col, db } from './db';

/** Carrega e valida o banco privado diretamente da coleção MongoDB do servidor. */
export async function loadDataEngineerQuestionBank() {
  const document = await col.questionBanks(await db()).findOne({ _id: 'data-engineer' });
  if (!document) {
    throw new Error('Banco privado Data Engineer ausente no MongoDB. Execute npm run db:seed:question-bank no ambiente configurado.');
  }

  try {
    return DataEngineerQuestionBankSchema.parse(withoutLegacyBankContent({ version: document.version, templates: document.templates }));
  } catch {
    throw new Error('Banco privado Data Engineer no MongoDB não corresponde ao contrato esperado.');
  }
}
