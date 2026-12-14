import { readFile } from 'node:fs/promises';
import { ProfileQuestionBankSchema, withoutLegacyBankContent } from '../src/domain/data-engineer/question-bank-contract';
import { generateExam, toPublicExam } from '../src/domain/question-generator';

async function validate(profile: 'full-stack' | 'ai-engineer') {
  const source = JSON.parse(await readFile(`.private/${profile}-question-bank.json`, 'utf8')) as unknown;
  const bank = ProfileQuestionBankSchema.parse(withoutLegacyBankContent(source));
  if (bank.profile !== profile) throw new Error(`O arquivo privado não pertence ao perfil ${profile}.`);
  const analysisCount = bank.templates.length;
  const exam = generateExam({
    seed: `validation-${profile}-a8`,
    profile,
    questionBankVersion: bank.version,
    templates: bank.templates,
    selection: { analysisCount: 6 },
  });
  const publicJson = JSON.stringify(toPublicExam(exam));
  const leakedRubric = bank.templates.some((question) => question.rubric.criteria.some((criterion) => publicJson.includes(criterion.description)));
  if (publicJson.includes('correctOptionId') || publicJson.includes('parameterValues') || publicJson.includes('rubric') || leakedRubric) {
    throw new Error(`A projeção pública de ${profile} contém campo ou texto privado.`);
  }
  console.log(`${profile}: ${bank.version}; ${analysisCount} análises; geração e projeção pública validadas.`);
}

async function main() {
  await validate('full-stack');
  await validate('ai-engineer');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao validar os bancos privados A8.');
  process.exitCode = 1;
});
