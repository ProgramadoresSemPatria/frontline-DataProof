import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { MongoClient } from 'mongodb';
import { DataEngineerQuestionBankSchema } from '../src/domain/data-engineer/question-bank-contract';
import type { DataEngineerQuestionBank } from '../src/domain/data-engineer/question-bank-contract';

const BANK_ID = 'data-engineer' as const;

type SeedQuestionBankInput = {
  uri: string;
  dbName: string;
  sourcePath: string;
  replaceExisting?: boolean;
};

/** Importa o JSON privado na coleção sem substituir conteúdo diferente por acidente. */
export async function seedDataEngineerQuestionBank({ uri, dbName, sourcePath, replaceExisting = false }: SeedQuestionBankInput) {
  if (!uri.trim() || !dbName.trim() || !sourcePath.trim()) throw new Error('MongoDB, banco e caminho da fonte precisam ser informados.');
  const filePath = isAbsolute(sourcePath) ? sourcePath : resolve(sourcePath);

  let source: unknown;
  try {
    source = JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'erro desconhecido';
    throw new Error(`Não foi possível ler a fonte privada do banco Data Engineer em "${filePath}": ${reason}`, { cause: error });
  }

  return persistDataEngineerQuestionBank({ uri, dbName, bank: source, replaceExisting });
}

/** Persiste um banco validado, usado também pelo E2E com dados sintéticos no CI. */
export async function persistDataEngineerQuestionBank({
  uri,
  dbName,
  bank: source,
  replaceExisting = false,
}: {
  uri: string;
  dbName: string;
  bank: unknown;
  replaceExisting?: boolean;
}) {
  if (!uri.trim() || !dbName.trim()) throw new Error('MongoDB e banco precisam ser informados.');
  let bank: DataEngineerQuestionBank;
  try {
    bank = DataEngineerQuestionBankSchema.parse(source);
  } catch {
    throw new Error('O banco Data Engineer não corresponde ao contrato esperado.');
  }

  const client = await new MongoClient(uri).connect();
  try {
    const collection = client.db(dbName).collection<{ _id: string; version: string; templates: unknown[]; qualityRubric?: unknown; updatedAt: Date }>('questionBanks');
    const existing = await collection.findOne({ _id: BANK_ID });
    const sameContent = existing && isDeepStrictEqual(
      { version: existing.version, templates: existing.templates, qualityRubric: existing.qualityRubric },
      bank,
    );

    if (sameContent) return `Banco ${bank.version} já estava atualizado no MongoDB.`;
    if (existing && !replaceExisting) {
      throw new Error(`Já existe banco ${existing.version} no MongoDB. Confira a mudança e use --replace para substituí-lo.`);
    }

    const document = { _id: BANK_ID, ...bank, updatedAt: new Date() };
    if (existing) await collection.replaceOne({ _id: BANK_ID }, document);
    else await collection.insertOne(document);
    return `Banco ${bank.version} carregado na coleção questionBanks do MongoDB.`;
  } finally {
    await client.close();
  }
}
