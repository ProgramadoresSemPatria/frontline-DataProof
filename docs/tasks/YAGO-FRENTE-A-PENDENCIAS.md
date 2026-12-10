# Frente A — entregas restantes para Yago

Base: a branch `Frente-A-Prova-com-questões-variáveis-execução-no-navegador-e-correção-com-IA-(Yago-ferreira)` já está incorporada à `main`. Este quadro registra apenas o motor de avaliação e as três trilhas, escopo da frente A em `docs/hackathon.md`. Não repetir a implementação existente.

## Já presente na `main`

- Política de nota aprovada (50 funcionamento, 15 qualidade, 15 defesa; corte 75 e mínimos de 50%) em `src/domain/scoring.ts`. A frente A não precisa redefinir os pesos.
- Gerador de questões por semente, variantes e projeção pública sem gabarito em `src/domain/question-generator.ts`; banco privado Data Engineer carregado pelo servidor em `src/server/data-engineer-exam.ts`.
- Tela Data Engineer com respostas salvas e envio final em `src/components/ExamAnswers.tsx` e `src/server/exam-submission.ts`; execução local de exemplos Python/SQL em `src/components/ExecutionEditor.tsx`. Essa execução é **informativa** e não calcula nota.
- Avaliação preliminar das saídas CSV Data Engineer em `src/domain/data-engineer/evaluate.ts` e `src/server/challenge.ts`.

## Próximas tasks da frente A

| Ordem | Entrega | Aceite e prova exigida |
|---|---|---|
| A7 · P0 | Fechar a avaliação Data Engineer no servidor: associar as respostas finais e o código à tentativa; corrigir questões e saídas sem aceitar nota ou gabarito vindos do navegador. | Uma prova enviada produz critérios e evidências reproduzíveis, incluindo casos corretos, incorretos e em branco; testes unitários e E2E demonstram que alterar o cliente não altera a nota. |
| A8 · P0 | Registrar a qualidade técnica do código entregue, normalizada de 0 a 1 (exibida como até 15 pontos), com justificativa e versão do avaliador. A frente B espera `submission.qualityAssessment`; IA e rubrica precisam usar dados da tentativa. Falha ou resposta inválida do modelo não pode virar aprovação. | Testes para código bom, fraco, resposta inválida e serviço indisponível; E2E mostra a justificativa e a nota persistida. Se usar modelo externo, documentar configuração sem valores de segredo. |
| A9 · P0 | Completar Full Stack e AI Engineer com enunciado por variante, banco privado, rubrica e envio de código + saída, reutilizando apenas os contratos que servirem às três trilhas. | E2E de cada perfil: variante fixa na tentativa, envio próprio, isolamento entre candidatos, ausência de gabarito no cliente e avaliação registrada. Casos de referência e falhas conhecidas cobrem os critérios definidos. |
| A10 · P1 | Fechar a integração A → B: publicar para a defesa os artefatos imutáveis da tentativa (código, saída, variante, avaliação e versão), sem calcular a nota de defesa na frente A. | Teste de contrato entre as frentes e E2E provam que a defesa lê exatamente a entrega submetida. A decisão e a contestação continuam sob responsabilidade da frente B. |

## Dependências e limites

- Antes de fechar A8/A9, confirmar rubricas e critérios críticos por trilha (P01–P05). A política de pesos já está aprovada, mas essas regras ainda aparecem abertas em `docs/backlog.md`.
- P10/P11 (executor isolado no servidor e fila) são a evolução da avaliação, fora da demo de uma semana em `docs/hackathon.md`. O worker atual roda no navegador, não é prova confiável para nota e não tem cotas rígidas de CPU/memória no servidor.
- A frente B calcula defesa, decisão e contestação; a D emite certificado após aprovação. Não duplicar esses fluxos na frente A.
- Cada entrega deve atualizar `docs/backlog.md`, registrar uso de IA em `docs/ai-usage.md` quando aplicável, passar `npm run check` e `npm run test:e2e` com prints desktop/mobile de telas alteradas.
