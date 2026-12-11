import { expect, it } from 'vitest';
import { writtenDefenseLines } from './defense-material';

it('aceita somente trechos escritos e não usa o identificador marcado como justificativa', () => {
  expect(writtenDefenseLines('opcao-marcada', 'opcao-marcada')).toEqual([]);
  expect(writtenDefenseLines('opcao-marcada\n  ', 'opcao-marcada')).toEqual([]);
  expect(writtenDefenseLines('opcao-marcada\n Comparei as duas séries. ', 'opcao-marcada')).toEqual(['Comparei as duas séries.']);
  expect(writtenDefenseLines('  print(42)\n')).toEqual(['print(42)']);
});
