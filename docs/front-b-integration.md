# Contrato A10 da Frente A para a Frente B

O módulo server-only `src/server/front-b-attempt-context.ts` expõe `getFrontBAttemptContext(session, attemptId)` para os serviços da Frente B. As duas frentes estão no mesmo aplicativo, então a integração é uma chamada interna entre módulos do servidor, sem endpoint público nem nova credencial.

O retorno usa o contrato versionado `front-b-attempt-v2` (`src/domain/front-b-attempt-contract.ts`) e reúne:

- `exam`: questões públicas da tentativa, sem gabarito, parâmetros gerados ou rubricas privadas;
- `answers`: respostas de análise persistidas pelo candidato (itens antigos de código são descartados);
- `correction`: estado da correção A7 e, quando concluída, o resultado validado e versionado.
- `interviewSource`: projeção no formato já consumido pela Frente B (`excerpts` + `criteria`), construída a partir das alternativas, das justificativas e da correção concluída. A v2 removeu `executions`, porque a prova não tem mais código.

O módulo só entrega tentativas enviadas ao próprio candidato autenticado. Questões e respostas ausentes, tentativa aberta ou dados malformados não geram contexto utilizável.

Na jornada Data Engineer, a geração de perguntas chama `getFrontBAttemptContext` no servidor e usa a projeção `interviewSource`. Um registro identificado por `source: 'exam'` mantém as perguntas, o acompanhamento e a avaliação vinculados à prova final. A decisão usa a nota A7 validada e a avaliação da defesa. Registros legados com entrevista iniciada mantêm o vínculo já salvo.

O esquema valida a versão do contrato. O módulo fica no servidor e a interface recebe apenas as perguntas, os trechos citados e o progresso da entrevista. `src/server/front-b-attempt-context.test.ts` verifica o formato, a projeção pública, a correção A7, a guarda de envio final e o isolamento por conta. `e2e/voice-chat.spec.ts` cobre o fluxo da prova enviada ao resultado calculado no servidor, com o provedor simulado.

As alterações da A10 não executam código no servidor, não fazem chamadas à API de IA e não alteram o fluxo de prova ou envio.
