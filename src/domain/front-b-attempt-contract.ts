import { z } from 'zod';
import { CandidateAnswersSchema, PublicExamSchema, TrackIdSchema } from './contracts';
import { GradedCorrectionSchema } from './ai-correction';

export const FRONT_B_ATTEMPT_CONTRACT_VERSION = 'front-b-attempt-v2' as const;

export const FrontBCorrectionSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('not_requested') }).strict(),
  z.object({ status: z.literal('pending') }).strict(),
  z.object({ status: z.literal('error') }).strict(),
  z.object({ status: z.literal('completed'), grade: GradedCorrectionSchema }).strict(),
]);

/** Compatibilidade com o consumidor de entrevista da Frente B (`excerpts` + `criteria`). */
export const FrontBInterviewSourceSchema = z.object({
  excerpts: z.array(z.object({ file: z.string().min(1), text: z.string() }).strict()),
  criteria: z.array(z.object({ id: z.string().min(1), label: z.string().min(1), evidence: z.string() }).strict()),
}).strict();

/** Dados da tentativa que a Frente B precisa para defesa e decisão. Nunca inclui gabarito ou rubrica privada. */
export const FrontBAttemptContextSchema = z.object({
  contractVersion: z.literal(FRONT_B_ATTEMPT_CONTRACT_VERSION),
  attempt: z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i),
    trackId: TrackIdSchema,
    trackVersion: z.number().int().positive(),
    submittedAt: z.string().datetime(),
  }).strict(),
  exam: PublicExamSchema,
  answers: CandidateAnswersSchema,
  correction: FrontBCorrectionSchema,
  interviewSource: FrontBInterviewSourceSchema,
}).strict();

export type FrontBCorrection = z.infer<typeof FrontBCorrectionSchema>;
export type FrontBInterviewSource = z.infer<typeof FrontBInterviewSourceSchema>;
export type FrontBAttemptContext = z.infer<typeof FrontBAttemptContextSchema>;
