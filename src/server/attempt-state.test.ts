import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { InvalidTransitionError } from '@/domain/attempt';

vi.mock('server-only', () => ({}));
const updateOne = vi.hoisted(() => vi.fn());
vi.mock('./db', () => ({ col: { attempts: () => ({ updateOne }) } }));

import { advanceAttemptState } from './attempt-state';

describe('advanceAttemptState', () => {
  const id = new ObjectId();
  beforeEach(() => updateOne.mockReset());

  it('filtra pelo estado anterior: só a primeira escrita concorrente muda a tentativa', async () => {
    updateOne.mockResolvedValueOnce({ modifiedCount: 1 }).mockResolvedValueOnce({ modifiedCount: 0 });
    const results = await Promise.all([1, 2].map(() => advanceAttemptState({} as never, id, ['submitted'], 'approved')));
    expect(results.sort()).toEqual([false, true]);
    expect(updateOne).toHaveBeenCalledWith({ _id: id, state: { $in: ['submitted'] } },
      { $set: { state: 'approved', updatedAt: expect.any(Date) } });
  });

  it('recusa transição fora da máquina de estados sem tocar no banco', async () => {
    await expect(advanceAttemptState({} as never, id, ['failed'], 'approved')).rejects.toBeInstanceOf(InvalidTransitionError);
    expect(updateOne).not.toHaveBeenCalled();
  });
});
