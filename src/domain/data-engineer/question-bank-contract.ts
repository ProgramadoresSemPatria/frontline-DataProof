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

/** Contrato reservado para os bancos ainda não expostos no fluxo público. */
export const ProfileQuestionBankSchema = z.object({
  profile: z.enum(['full-stack', 'ai-engineer']),
  version: z.string().trim().min(1).max(120),
  qualityRubric: RubricSchema,
  templates: QuestionBankSchema,
}).strict().superRefine(({ profile, templates }, context) => {
  const own = templates.filter(template => template.profile === profile);
  if (own.length !== templates.length) context.addIssue({ code: 'custom', path: ['templates'], message: 'O banco só pode conter questões do perfil declarado.' });
  if (own.filter(template => template.kind === 'analysis').length < 8) context.addIssue({ code: 'custom', path: ['templates'], message: 'O banco precisa de 8 questões de análise.' });
  if (own.filter(template => template.kind === 'practice').length < 3) context.addIssue({ code: 'custom', path: ['templates'], message: 'O banco precisa de 3 questões práticas.' });
  if (own.some(template => template.kind === 'practice' && template.language !== (profile === 'full-stack' ? 'typescript' : 'python'))) {
    context.addIssue({ code: 'custom', path: ['templates'], message: 'A linguagem das práticas não corresponde ao perfil.' });
  }
});

export type ProfileQuestionBank = z.infer<typeof ProfileQuestionBankSchema>;

/** Production sources must not be marked as demo drafts. */
export function assertProductionProfileBankVersion(version: string) {
  if (version.includes('-demo-draft-')) {
    throw new Error('Fonte de demonstração bloqueada. Rascunhos não podem ser carregados no Mongo de produção.');
  }
}
