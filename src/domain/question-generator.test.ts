import { describe, expect, it } from 'vitest';
import { PublicExamSchema } from './contracts';
import { generateExam, toPublicExam } from './question-generator';
import type { GenerateExamInput } from './contracts';

const rubric = {
  version: 'rubrica-teste-v1',
  criteria: [{ id: 'justificativa', description: 'Justifica usando {{marker}}.', maxPoints: 1 }],
};

const analysisTemplate = (index: number) => ({
  id: `analise-${index}`,
  profile: 'data-engineer' as const,
  kind: 'analysis' as const,
  points: 2,
  parameters: [
    { key: 'value', values: [7, 13, 29, 41] },
    { key: 'correct', values: ['a', 'b', 'c', 'd'] },
    { key: 'marker', values: ['origem', 'tipo', 'limite', 'chave'] },
  ],
  promptTemplate: 'Para o valor {{value}}, qual alternativa é correta? A opção correta tem id {{correct}}.',
  options: [
    { id: 'a', textTemplate: 'Alternativa A para {{value}}' },
    { id: 'b', textTemplate: 'Alternativa B para {{value}}' },
    { id: 'c', textTemplate: 'Alternativa C para {{value}}' },
    { id: 'd', textTemplate: 'Alternativa D para {{value}}' },
  ],
  correctOptionIdTemplate: '{{correct}}',
  wrongAnswerPenalty: 1 / 3,
  rubric,
});

const practiceTemplate = (index: number) => ({
  id: `pratica-${index}`,
  profile: 'data-engineer' as const,
  kind: 'practice' as const,
  points: 10,
  parameters: [
    { key: 'table', values: ['orders', 'sales', 'events', 'payments'] },
    { key: 'marker', values: ['dedupe', 'sort', 'group', 'filter'] },
  ],
  language: 'python' as const,
  promptTemplate: 'Implemente a transformação da tabela {{table}} e explique {{marker}}.',
  visibleExamples: [
    { id: 'exemplo-1', description: 'Entrada com {{marker}}.', inputTemplate: '{{table}}: [1, 2]', expectedOutputTemplate: '{{table}}: [1]' },
    { id: 'exemplo-2', description: 'Entrada sem duplicatas.', inputTemplate: '{{table}}: [3, 4]', expectedOutputTemplate: '{{table}}: [3, 4]' },
  ],
  rubric,
});

const templates = [
  ...Array.from({ length: 8 }, (_, index) => analysisTemplate(index + 1)),
  ...Array.from({ length: 3 }, (_, index) => practiceTemplate(index + 1)),
];

const request = (seed: string, overrides: Partial<GenerateExamInput> = {}): GenerateExamInput => ({
  seed,
  profile: 'data-engineer',
  questionBankVersion: 'de-test-v1',
  templates,
  selection: { analysisCount: 8, practiceCount: 3 },
  ...overrides,
});

describe('geração de prova por semente', () => {
  it('gera a mesma prova com a mesma semente, mesmo se o banco vier em outra ordem', () => {
    const first = generateExam(request('semente-repetivel'));
    const shuffledBank = [...templates].reverse();
    const repeated = generateExam(request('semente-repetivel', { templates: shuffledBank }));

    expect(repeated).toEqual(first);
  });

  it('gera questões e ordem de alternativas diferentes para sementes diferentes', () => {
    const first = generateExam(request('candidato-ana'));
    const second = generateExam(request('candidato-bia'));
    const sameQuestionOptionOrders = first.questions
      .filter((question) => question.kind === 'analysis')
      .map((question) => {
        const other = second.questions.find((candidate) => candidate.id === question.id);
        if (!other || other.kind !== 'analysis') return false;
        return question.options.map((option) => option.id).join(',') === other.options.map((option) => option.id).join(',');
      });

    expect(first).not.toEqual(second);
    expect(first.questions.map((question) => question.id)).not.toEqual(second.questions.map((question) => question.id));
    expect(sameQuestionOptionOrders).toContain(false);
  });

  it('seleciona 6–8 questões de análise e 2–3 práticas conforme o contrato', () => {
    const exam = generateExam(request('quantidades-padrao', {
      selection: { analysisCount: 6, practiceCount: 2 },
    }));

    expect(exam.questions.filter((question) => question.kind === 'analysis')).toHaveLength(6);
    expect(exam.questions.filter((question) => question.kind === 'practice')).toHaveLength(2);
  });

  it('mantém a alternativa correta vinculada ao id após embaralhar e resolve todos os parâmetros', () => {
    const exam = generateExam(request('consistencia-das-questoes'));

    for (const question of exam.questions) {
      expect(question.prompt).not.toMatch(/\{\{.*\}\}/);
      expect(question.rubric.criteria.every((criterion) => !criterion.description.includes('{{'))).toBe(true);
      if (question.kind === 'analysis') {
        expect(question.options.some((option) => option.id === question.correctOptionId)).toBe(true);
        expect(question.options.every((option) => !option.text.includes('{{'))).toBe(true);
      } else {
        expect(question.visibleExamples.every((example) => ![example.description, example.input, example.expectedOutput].some((value) => value.includes('{{')))).toBe(true);
      }
    }
  });

  it('não envia gabarito, rubrica ou valores internos na projeção pública', () => {
    const exam = generateExam(request('projecao-publica'));
    const publicExam = toPublicExam(exam);
    const serialized = JSON.stringify(publicExam);

    expect(PublicExamSchema.parse(publicExam)).toEqual(publicExam);
    expect(serialized).not.toContain('correctOptionId');
    expect(serialized).not.toContain('parameterValues');
    expect(serialized).not.toContain('rubric');
    expect(serialized).not.toContain('rubrica-teste-v1');
    expect(serialized).not.toContain('wrongAnswerPenalty');
    expect(() => PublicExamSchema.parse({
      ...publicExam,
      questions: publicExam.questions.map((question) => question.kind === 'analysis'
        ? { ...question, correctOptionId: 'a' }
        : question),
    })).toThrow();
  });

  it('rejects a generated correct answer that is absent from the option list', () => {
    const invalidTemplates = [
      { ...analysisTemplate(1), correctOptionIdTemplate: 'missing' },
      ...templates.slice(1),
    ];

    expect(() => generateExam(request('invalid-correct-option', { templates: invalidTemplates })))
      .toThrow(/alternativa correta inexistente/);
  });

  it('recusa um banco menor que a quantidade solicitada', () => {
    expect(() => generateExam(request('banco-curto', {
      templates: templates.slice(0, 7),
    }))).toThrow(/Banco insuficiente/);

    expect(() => generateExam(request('praticas-curtas', {
      templates: templates.slice(0, 10),
    }))).toThrow(/questões práticas/);
  });

  it('recusa placeholders sem parâmetro correspondente ou com formato inválido', () => {
    const invalidTemplates = [
      { ...analysisTemplate(1), promptTemplate: 'Questão com {{naoDefinido}}.' },
      ...templates.slice(1),
    ];

    expect(() => generateExam(request('parametro-ausente', { templates: invalidTemplates })))
      .toThrow(/parâmetro não definido/);

    const malformedTemplates = [
      { ...analysisTemplate(1), promptTemplate: 'Questão com {{123invalido}}.' },
      ...templates.slice(1),
    ];

    expect(() => generateExam(request('parametro-malformado', { templates: malformedTemplates })))
      .toThrow(/formato inválido/);
  });
});
