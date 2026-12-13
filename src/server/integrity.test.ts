import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { CONSENT_VERSION } from '@/domain/integrity';
import type { AttemptDoc } from './db';
import type { Session } from './session';

vi.mock('server-only', () => ({}));

const mocked = vi.hoisted(() => ({
  db: vi.fn(),
  getOwnAttempt: vi.fn(),
  PolicyError: class PolicyError extends Error {},
  attemptsUpdateOne: vi.fn(),
  attemptsFindOneAndUpdate: vi.fn(),
  attemptsFindToArray: vi.fn(),
  eventsInsertMany: vi.fn(),
  eventsInsertOne: vi.fn(),
  eventsFindToArray: vi.fn(),
  eventsAggregateToArray: vi.fn(),
  photosInsertOne: vi.fn(),
  checkInUpdateOne: vi.fn(),
  photosFindToArray: vi.fn(),
  photosFindOne: vi.fn(),
  usersFindToArray: vi.fn(),
}));

vi.mock('./db', () => ({
  db: mocked.db,
  col: {
    attempts: () => ({
      updateOne: mocked.attemptsUpdateOne,
      findOneAndUpdate: mocked.attemptsFindOneAndUpdate,
      find: () => ({ toArray: mocked.attemptsFindToArray }),
    }),
    integrityEvents: () => ({
      insertMany: mocked.eventsInsertMany,
      insertOne: mocked.eventsInsertOne,
      find: () => ({ sort: () => ({ toArray: mocked.eventsFindToArray }) }),
      aggregate: () => ({ toArray: mocked.eventsAggregateToArray }),
    }),
    integrityPhotos: () => ({
      insertOne: mocked.photosInsertOne,
      find: () => ({ sort: () => ({ toArray: mocked.photosFindToArray }) }),
      findOne: mocked.photosFindOne,
    }),
    checkInPhotos: () => ({
      updateOne: mocked.checkInUpdateOne,
      find: () => ({ sort: () => ({ toArray: mocked.photosFindToArray }) }),
      findOne: mocked.photosFindOne,
    }),
    users: () => ({ find: () => ({ toArray: mocked.usersFindToArray }) }),
  },
}));
vi.mock('./learning', () => ({ getOwnAttempt: mocked.getOwnAttempt, PolicyError: mocked.PolicyError }));

import {
  acceptConsent,
  beatExamSession,
  disqualifyOnIntegrityViolation,
  getPhoto,
  integritySummary,
  isOpen,
  listFlaggedAttempts,
  listPhotos,
  recordEvents,
  saveCheckInPhoto,
  savePhoto,
  startExamSession,
} from './integrity';

const userId = new ObjectId();
const attemptId = new ObjectId();
const session: Session = { userId, role: 'student', name: 'Aluna' };

const openAttempt = (overrides: Partial<AttemptDoc> = {}): AttemptDoc => ({
  _id: attemptId, userId, trackId: 'data-engineer', trackVersion: 1, state: 'in_progress', active: true,
  createdAt: new Date(), updatedAt: new Date(),
  consent: { version: CONSENT_VERSION, acceptedAt: new Date() },
  checkIn: { selfie: new Date(), documento: new Date() },
  ...overrides,
});

describe('serviços de integridade, sessão de prova e fotos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.db.mockResolvedValue({});
    mocked.getOwnAttempt.mockResolvedValue(openAttempt());
    mocked.attemptsUpdateOne.mockResolvedValue({ matchedCount: 1 });
    mocked.eventsInsertMany.mockResolvedValue({});
    mocked.eventsInsertOne.mockResolvedValue({});
    mocked.photosInsertOne.mockResolvedValue({});
  });

  it('valida isOpen, recordEvents, cota de eventos e desclassificação imediata', async () => {
    expect(isOpen(openAttempt({ state: 'created' }))).toBe(true);
    expect(isOpen(openAttempt({ state: 'submitted' }))).toBe(false);

    // Eventos comuns
    await recordEvents(session, attemptId.toHexString(), [{ type: 'perdeu_foco', durationMs: 1000 }], 'navegador');
    expect(mocked.eventsInsertMany).toHaveBeenCalledTimes(1);

    // Eventos mistos (outros + violação de desclassificação)
    await recordEvents(
      session,
      attemptId.toHexString(),
      [{ type: 'tentou_colar' }, { type: 'trocou_aba', durationMs: 500 }],
      'navegador',
    );
    expect(mocked.eventsInsertMany).toHaveBeenCalledTimes(2);
    expect(mocked.eventsInsertOne).toHaveBeenCalledTimes(1);

    // Apenas violação sem outros eventos
    await recordEvents(session, attemptId.toHexString(), [{ type: 'saiu_tela_cheia' }], 'navegador');
    expect(mocked.eventsInsertOne).toHaveBeenCalledTimes(2);

    // Cota de eventos esgotada
    mocked.attemptsUpdateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(recordEvents(session, attemptId.toHexString(), [{ type: 'perdeu_foco' }], 'navegador'))
      .rejects.toThrow(/Limite de eventos/);

    // Conta alheia e tentativa encerrada
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ userId: new ObjectId() }));
    await expect(recordEvents(session, attemptId.toHexString(), [{ type: 'perdeu_foco' }], 'navegador'))
      .rejects.toThrow(/própria tentativa/);

    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ state: 'submitted' }));
    await expect(recordEvents(session, attemptId.toHexString(), [{ type: 'perdeu_foco' }], 'navegador'))
      .rejects.toThrow(/Tentativa encerrada/);
  });

  it('cobre idempotência, corrida e erros em disqualifyOnIntegrityViolation', async () => {
    // Outra conta
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ userId: new ObjectId() }));
    await expect(disqualifyOnIntegrityViolation(session, attemptId.toHexString(), 'trocou_aba'))
      .rejects.toThrow(/própria tentativa/);

    // Já desclassificada pelo mesmo motivo + erro 11000 no insertOne ignorado
    const audit = { reason: 'trocou_aba' as const, at: new Date(), eventId: new ObjectId() };
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ state: 'disqualified', disqualification: audit }));
    mocked.eventsInsertOne.mockRejectedValueOnce({ code: 11000 });
    await disqualifyOnIntegrityViolation(session, attemptId.toHexString(), 'trocou_aba');

    // Erro diferente de 11000 no insertOne propaga
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ state: 'disqualified', disqualification: audit }));
    mocked.eventsInsertOne.mockRejectedValueOnce(new Error('erro inserção'));
    await expect(disqualifyOnIntegrityViolation(session, attemptId.toHexString(), 'trocou_aba'))
      .rejects.toThrow('erro inserção');

    // Tentativa já encerrada (não in_progress)
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ state: 'submitted' }));
    await expect(disqualifyOnIntegrityViolation(session, attemptId.toHexString(), 'trocou_aba'))
      .rejects.toThrow(/já foi encerrada/);

    // Corrida: updateOne retorna matchedCount 0, mas getOwnAttempt confirma mesmo motivo
    mocked.getOwnAttempt
      .mockResolvedValueOnce(openAttempt({ state: 'in_progress' }))
      .mockResolvedValueOnce(openAttempt({ state: 'disqualified', disqualification: audit }));
    mocked.attemptsUpdateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await disqualifyOnIntegrityViolation(session, attemptId.toHexString(), 'trocou_aba');

    // Corrida: updateOne retorna matchedCount 0 e tentativa mudou para outro estado
    mocked.getOwnAttempt
      .mockResolvedValueOnce(openAttempt({ state: 'in_progress' }))
      .mockResolvedValueOnce(openAttempt({ state: 'submitted' }));
    mocked.attemptsUpdateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(disqualifyOnIntegrityViolation(session, attemptId.toHexString(), 'trocou_aba'))
      .rejects.toThrow(/já foi encerrada/);
  });

  it('gera resumo de integridade, aceita consentimento, inicia/renova/bate sessão de prova e gerencia fotos', async () => {
    mocked.eventsFindToArray.mockResolvedValueOnce([
      { type: 'perdeu_foco', durationMs: 0, evidence: 'a', origin: 'navegador', at: new Date() },
      { type: 'perdeu_foco', durationMs: 0, evidence: 'b', origin: 'navegador', at: new Date() },
    ]);
    const summary = await integritySummary(attemptId);
    expect(summary.counts.perdeu_foco).toBe(2);
    expect(summary.events).toHaveLength(2);

    await acceptConsent(session, attemptId.toHexString());
    expect(mocked.attemptsUpdateOne).toHaveBeenCalled();

    // startExamSession sem consentimento
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ consent: undefined }));
    await expect(startExamSession(session, attemptId.toHexString())).rejects.toThrow(/Aceite o termo/);

    // startExamSession sem check-in concluído: bloqueio no servidor, nada é gravado
    mocked.attemptsFindOneAndUpdate.mockClear();
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ checkIn: undefined }));
    await expect(startExamSession(session, attemptId.toHexString())).rejects.toThrow(/check-in/);
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ checkIn: { selfie: new Date() } }));
    await expect(startExamSession(session, attemptId.toHexString())).rejects.toThrow(/check-in/);
    expect(mocked.attemptsFindOneAndUpdate).not.toHaveBeenCalled();

    // Retoma sessão existente com resumeId
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ examSession: { id: 'sess-old', seenAt: new Date() } }));
    mocked.attemptsFindOneAndUpdate.mockResolvedValueOnce({ examSession: { id: 'sess-old' } });
    expect(await startExamSession(session, attemptId.toHexString(), 'sess-old')).toBe('sess-old');

    // Retomada falha (sessão trocada) -> cria nova sessão e registra segunda_sessao se anterior estava viva
    mocked.getOwnAttempt.mockResolvedValue(openAttempt({ examSession: { id: 'sess-old', seenAt: new Date() } }));
    mocked.attemptsFindOneAndUpdate
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ examSession: { id: 'sess-other', seenAt: new Date() } });
    const newId = await startExamSession(session, attemptId.toHexString(), 'sess-old');
    expect(newId).toBeTruthy();
    expect(mocked.eventsInsertMany).toHaveBeenCalled();

    // Nova sessão quando tentativa encerrou no meio (before === null)
    mocked.attemptsFindOneAndUpdate.mockResolvedValueOnce(null);
    await expect(startExamSession(session, attemptId.toHexString())).rejects.toThrow(/já foi encerrada/);

    // Nova sessão sem sessão anterior viva (não registra segunda_sessao)
    mocked.eventsInsertMany.mockClear();
    mocked.attemptsFindOneAndUpdate.mockResolvedValueOnce({ examSession: undefined });
    await startExamSession(session, attemptId.toHexString());
    expect(mocked.eventsInsertMany).not.toHaveBeenCalled();

    // beatExamSession: sessão substituída -> false
    mocked.attemptsFindOneAndUpdate.mockResolvedValueOnce(null);
    expect(await beatExamSession(session, attemptId.toHexString(), 'sess-x')).toBe(false);

    // beatExamSession: sem gap -> true sem novo evento
    mocked.attemptsFindOneAndUpdate.mockResolvedValueOnce({ examSession: { seenAt: new Date() } });
    expect(await beatExamSession(session, attemptId.toHexString(), 'sess-x')).toBe(true);
    expect(mocked.eventsInsertMany).not.toHaveBeenCalled();

    // beatExamSession: com gap > 30s -> registra sem_batimento
    mocked.attemptsFindOneAndUpdate.mockResolvedValueOnce({ examSession: { seenAt: new Date(Date.now() - 60_000) } });
    expect(await beatExamSession(session, attemptId.toHexString(), 'sess-x')).toBe(true);
    expect(mocked.eventsInsertMany).toHaveBeenCalledTimes(1);

    // savePhoto sucesso e limite de fotos
    await savePhoto(session, attemptId.toHexString(), 'dois_rostos', new Uint8Array([1, 2]));
    expect(mocked.photosInsertOne).toHaveBeenCalledTimes(1);

    mocked.attemptsUpdateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(savePhoto(session, attemptId.toHexString(), 'dois_rostos', new Uint8Array([1])))
      .rejects.toThrow(/Limite de fotos/);

    // listPhotos e getPhoto
    mocked.photosFindToArray.mockResolvedValueOnce([{ _id: new ObjectId() }]);
    expect(await listPhotos(attemptId)).toHaveLength(1);
    const photoId = new ObjectId();
    mocked.photosFindOne.mockResolvedValueOnce({ _id: photoId });
    expect(await getPhoto(attemptId, photoId)).toEqual({ _id: photoId });

    // listFlaggedAttempts (com tentativa conhecida e tentativa/usuário órfãos)
    const id1 = new ObjectId();
    const id2 = new ObjectId();
    mocked.eventsAggregateToArray.mockResolvedValueOnce([
      { _id: id1, count: 2, last: new Date() },
      { _id: id2, count: 1, last: new Date() },
    ]);
    mocked.attemptsFindToArray.mockResolvedValueOnce([{ _id: id1, userId, trackId: 'data-engineer' }]);
    mocked.usersFindToArray.mockResolvedValueOnce([{ _id: userId, name: 'Aluna' }]);
    mocked.eventsFindToArray.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    const flagged = await listFlaggedAttempts();
    expect(flagged).toEqual([
      expect.objectContaining({ attemptId: id1.toHexString(), student: 'Aluna', track: 'Data Engineer' }),
      expect.objectContaining({ attemptId: id2.toHexString(), student: '—', track: '—' }),
    ]);
  });

  it('check-in: exige termo e tentativa aberta, grava a foto e marca o tipo na tentativa', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ consent: undefined }));
    await expect(saveCheckInPhoto(session, attemptId.toHexString(), 'selfie', jpeg)).rejects.toThrow(/Aceite o termo/);
    mocked.getOwnAttempt.mockResolvedValueOnce(openAttempt({ state: 'submitted' }));
    await expect(saveCheckInPhoto(session, attemptId.toHexString(), 'selfie', jpeg)).rejects.toThrow(/encerrada/);
    expect(mocked.checkInUpdateOne).not.toHaveBeenCalled();

    await saveCheckInPhoto(session, attemptId.toHexString(), 'documento', jpeg);
    expect(mocked.checkInUpdateOne).toHaveBeenCalledWith({ attemptId, kind: 'documento' }, expect.anything(), { upsert: true });
    expect(mocked.attemptsUpdateOne).toHaveBeenCalledWith({ _id: attemptId }, { $set: expect.objectContaining({ 'checkIn.documento': expect.any(Date) }) });
  });
});
