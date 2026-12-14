import 'server-only';
import type { TrackId } from '@/domain/tracks';
import { assertProductionProfileBankVersion, ProfileQuestionBankSchema, withoutLegacyBankContent } from '@/domain/data-engineer/question-bank-contract';
import { col, db } from './db';

/** Busca e valida conteúdo reservado de Full Stack/AI Engineer no Mongo do servidor. */
export async function loadProfileQuestionBank(profile: Extract<TrackId, 'full-stack' | 'ai-engineer'>) {
  const document = await col.questionBanks(await db()).findOne({ _id: profile });
  if (!document) throw new Error(`Banco privado ${profile} ausente no MongoDB.`);
  try {
    const bank = ProfileQuestionBankSchema.parse(withoutLegacyBankContent({ profile, version: document.version, templates: document.templates }));
    assertProductionProfileBankVersion(bank.version);
    return bank;
  } catch {
    throw new Error(`Banco privado ${profile} no MongoDB não corresponde ao contrato esperado.`);
  }
}
