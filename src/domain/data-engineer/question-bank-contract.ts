import { z } from 'zod';
import { QuestionBankSchema, withoutLegacyPractice } from '../contracts';

/** Metadados e templates privados carregados exclusivamente pelo servidor. A prova só tem questões de análise. */
export const DataEngineerQuestionBankSchema = z.object({
  version: z.string().trim().min(1).max(120),
  templates: QuestionBankSchema,
}).strict().superRefine(({ templates }, context) => {
  const profileTemplates = templates.filter((template) => template.profile === 'data-engineer');

  if (profileTemplates.length !== templates.length) {
    context.addIssue({
      code: 'custom',
      path: ['templates'],
      message: 'O banco Data Engineer não pode conter questões de outros perfis.',
    });
  }
  if (profileTemplates.length < 8) {
    context.addIssue({
      code: 'custom',
      path: ['templates'],
      message: 'O banco Data Engineer precisa de pelo menos 8 questões de análise.',
    });
  }
});

export type DataEngineerQuestionBank = z.infer<typeof DataEngineerQuestionBankSchema>;

/** Contrato reservado para os bancos ainda não expostos no fluxo público. */
export const ProfileQuestionBankSchema = z.object({
  profile: z.enum(['full-stack', 'ai-engineer']),
  version: z.string().trim().min(1).max(120),
  templates: QuestionBankSchema,
}).strict().superRefine(({ profile, templates }, context) => {
  const own = templates.filter(template => template.profile === profile);
  if (own.length !== templates.length) context.addIssue({ code: 'custom', path: ['templates'], message: 'O banco só pode conter questões do perfil declarado.' });
  if (own.length < 8) context.addIssue({ code: 'custom', path: ['templates'], message: 'O banco precisa de 8 questões de análise.' });
});

export type ProfileQuestionBank = z.infer<typeof ProfileQuestionBankSchema>;

/** Production sources must not be marked as demo drafts. */
export function assertProductionProfileBankVersion(version: string) {
  if (version.includes('-demo-draft-')) {
    throw new Error('Fonte de demonstração bloqueada. Rascunhos não podem ser carregados no Mongo de produção.');
  }
}

/** Fontes e documentos antigos trazem questões `practice` e `qualityRubric`; ambos são descartados antes da validação. */
export function withoutLegacyBankContent(source: unknown): unknown {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return source;
  const bank: Record<string, unknown> = { ...source };
  delete bank.qualityRubric;
  return { ...bank, templates: withoutLegacyPractice(bank.templates) };
}
