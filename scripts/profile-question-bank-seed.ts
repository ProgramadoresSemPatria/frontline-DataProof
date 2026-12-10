import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { MongoClient } from 'mongodb';
import { assertProductionProfileBankVersion, ProfileQuestionBankSchema } from '../src/domain/data-engineer/question-bank-contract';
import type { ProfileQuestionBank } from '../src/domain/data-engineer/question-bank-contract';

type ProfileId = ProfileQuestionBank['profile'];

/** Reads a private source and inserts it without replacing different content. */
export async function seedProfileQuestionBank({
  uri,
  dbName,
  sourcePath,
  profile,
  replaceExisting = false,
}: {
  uri: string;
  dbName: string;
  sourcePath: string;
  profile: ProfileId;
  replaceExisting?: boolean;
}) {
  if (!uri.trim() || !dbName.trim() || !sourcePath.trim()) throw new Error('MongoDB, banco e caminho da fonte precisam ser informados.');
  const filePath = isAbsolute(sourcePath) ? sourcePath : resolve(sourcePath);
  let source: unknown;
  try {
    source = JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'erro desconhecido';
    throw new Error(`Não foi possível ler o banco privado ${profile} em "${filePath}": ${reason}`, { cause: error });
  }
  return persistProfileQuestionBank({ uri, dbName, profile, bank: source, replaceExisting });
}

/** Validates and persists one profile document with guarded replacement semantics. */
export async function persistProfileQuestionBank({
  uri,
  dbName,
  profile,
  bank: source,
  replaceExisting = false,
}: {
  uri: string;
  dbName: string;
  profile: ProfileId;
  bank: unknown;
  replaceExisting?: boolean;
}) {
  if (!uri.trim() || !dbName.trim()) throw new Error('MongoDB e banco precisam ser informados.');
  const parsed = ProfileQuestionBankSchema.safeParse(source);
  if (!parsed.success || parsed.data.profile !== profile) {
    throw new Error(`O banco privado ${profile} não corresponde ao contrato esperado.`);
  }
  const bank = parsed.data;
  assertProductionProfileBankVersion(bank.version);
  const client = await new MongoClient(uri).connect();
  try {
    const collection = client.db(dbName).collection<{ _id: string; profile: ProfileId; version: string; templates: unknown[]; qualityRubric: unknown; updatedAt: Date }>('questionBanks');
    const existing = await collection.findOne({ _id: profile });
    const sameContent = existing && isDeepStrictEqual(
      { profile: existing.profile, version: existing.version, templates: existing.templates, qualityRubric: existing.qualityRubric },
      bank,
    );
    if (sameContent) return `Banco ${profile}/${bank.version} já estava atualizado no MongoDB.`;
    if (existing && !replaceExisting) {
      throw new Error(`Já existe banco ${profile}/${existing.version} no MongoDB. Confira a mudança e use --replace para substituí-lo.`);
    }
    const document = { _id: profile, ...bank, updatedAt: new Date() };
    if (existing) await collection.replaceOne({ _id: profile }, document);
    else await collection.insertOne(document);
    return `Banco ${profile}/${bank.version} carregado na coleção questionBanks do MongoDB.`;
  } finally {
    await client.close();
  }
}
