import 'server-only';
import { ObjectId } from 'mongodb';
import { summarizeAdminInsights } from '@/domain/admin-insights';
import { col, db } from './db';
import { requireAdmin } from './session';

const LOOKBACK_DAYS = 90;
const MAX_ATTEMPTS = 500;

/** Leitura limitada e acionada somente pela página administrativa. */
export async function getAdminInsights() {
  await requireAdmin();
  const database = await db();
  const since = new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
  const filter = { createdAt: { $gte: since } };
  const [totalAttempts, attempts] = await Promise.all([
    col.attempts(database).countDocuments(filter),
    col.attempts(database).find(filter, { projection: {
      userId: 1, trackId: 1, privateExam: 1, candidateAnswers: 1,
    } }).sort({ createdAt: -1 }).limit(MAX_ATTEMPTS).toArray(),
  ]);
  const ids = attempts.map((attempt) => attempt._id);
  const corrections = ids.length ? await col.aiCorrections(database).find(
    { _id: { $in: ids }, status: 'completed' }, { projection: { grade: 1 } },
  ).toArray() : [];
  const summary = summarizeAdminInsights(
    attempts.map((attempt) => ({ id: attempt._id.toHexString(), userId: attempt.userId.toHexString(),
      trackId: attempt.trackId, privateExam: attempt.privateExam, candidateAnswers: attempt.candidateAnswers })),
    corrections.filter((item) => item.grade).map((item) => ({ attemptId: item._id.toHexString(), grade: item.grade! })),
  );
  const candidateIds = [...new Set(summary.candidates.map((item) => item.userId))].map((id) => new ObjectId(id));
  const users = candidateIds.length ? await col.users(database).find(
    { _id: { $in: candidateIds } }, { projection: { name: 1, email: 1 } },
  ).toArray() : [];
  const names = new Map(users.map((user) => [user._id.toHexString(), { name: user.name, email: user.email }]));
  return { ...summary, since, totalAttempts, sampledAttempts: attempts.length,
    displayedCandidates: summary.candidates.length,
    candidates: summary.candidates.map((item) => ({ ...item,
      name: names.get(item.userId)?.name ?? 'Candidato removido',
      email: names.get(item.userId)?.email ?? '',
    })) };
}
