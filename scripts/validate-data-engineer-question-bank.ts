import { loadDataEngineerQuestionBank } from '../src/server/data-engineer-question-bank';
import { generateExam, toPublicExam } from '../src/domain/question-generator';
import { closeDb } from '../src/server/db';

async function main() {
  try {
    const bank = await loadDataEngineerQuestionBank();
    const analysisCount = bank.templates.filter((template) => template.kind === 'analysis').length;
    const practiceCount = bank.templates.filter((template) => template.kind === 'practice').length;
    const exam = generateExam({
      seed: 'validacao-local-data-engineer',
      profile: 'data-engineer',
      questionBankVersion: bank.version,
      templates: bank.templates,
    });
    const publicExam = JSON.stringify(toPublicExam(exam));
    const privateFieldNames = ['correctOptionId', 'parameterValues', 'rubric'];
    const leakedField = privateFieldNames.find((field) => publicExam.includes(field));
    const leakedRubricText = bank.templates
      .flatMap((template) => template.rubric.criteria.map((criterion) => criterion.description))
      .concat(bank.qualityRubric?.criteria.map((criterion) => criterion.description) ?? [])
      .find((description) => publicExam.includes(description));
    if (leakedField || leakedRubricText) throw new Error('A projeção pública contém conteúdo reservado do banco.');

    console.log(`Banco ${bank.version} válido: ${analysisCount} questões de análise, ${practiceCount} práticas; prova gerada e projeção pública sem campos privados.`);
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao validar o banco privado.');
  process.exitCode = 1;
});
