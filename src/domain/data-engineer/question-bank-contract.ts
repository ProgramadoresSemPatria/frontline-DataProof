import { z } from 'zod';
import { QuestionBankSchema, RubricSchema } from '../contracts';

/** Metadados e templates privados carregados exclusivamente pelo servidor. */
export const DataEngineerQuestionBankSchema = z.object({
  version: z.string().trim().min(1).max(120),
  qualityRubric: RubricSchema.optional(),
  templates: QuestionBankSchema,
}).strict().superRefine(({ templates }, context) => {
  const profileTemplates = templates.filter((template) => template.profile === 'data-engineer');
  const otherProfileTemplates = templates.filter((template) => template.profile !== 'data-engineer');
  const analysisCount = profileTemplates.filter((template) => template.kind === 'analysis').length;
  const practiceCount = profileTemplates.filter((template) => template.kind === 'practice').length;

  if (otherProfileTemplates.length > 0) {
    context.addIssue({
      code: 'custom',
      path: ['templates'],
      message: 'O banco Data Engineer não pode conter questões de outros perfis.',
    });
  }
  if (analysisCount < 8) {
    context.addIssue({
      code: 'custom',
      path: ['templates'],
      message: 'O banco Data Engineer precisa de pelo menos 8 questões de análise.',
    });
  }
  if (practiceCount < 3) {
    context.addIssue({
      code: 'custom',
      path: ['templates'],
      message: 'O banco Data Engineer precisa de pelo menos 3 questões práticas.',
    });
  }
});

export type DataEngineerQuestionBank = z.infer<typeof DataEngineerQuestionBankSchema>;
