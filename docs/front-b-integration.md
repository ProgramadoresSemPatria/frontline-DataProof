# Contrato A10 da Frente A para a Frente B

O módulo server-only `src/server/front-b-attempt-context.ts` expõe `getFrontBAttemptContext(session, attemptId)` para os serviços da Frente B. As duas frentes estão no mesmo aplicativo, então a integração é uma chamada interna entre módulos do servidor, sem endpoint público nem nova credencial.

O retorno usa o contrato versionado `front-b-attempt-v1` (`src/domain/front-b-attempt-contract.ts`) e reúne:

- `exam`: questões públicas da tentativa, sem gabarito, parâmetros gerados ou rubricas privadas;
- `answers`: respostas persistidas pelo candidato;
- `executions`: resumos de testes visíveis, com horário, linguagem, estado e totais;
- `correction`: estado da correção A7 e, quando concluída, o resultado validado e versionado.
- `interviewSource`: projeção no formato já consumido pela Frente B (`excerpts` + `criteria`), construída a partir das respostas e da correção concluída.

O módulo só entrega tentativas enviadas ao próprio candidato autenticado. `executions` são relatos do navegador e vêm marcadas como `client_reported`; não provam execução íntegra e não devem servir como nota ou decisão autoritativa. O conteúdo detalhado de stdout/stderr não é persistido pelo A6 e, portanto, não faz parte do contrato. Questões e respostas ausentes, tentativa aberta ou dados malformados não geram contexto utilizável.

Para integrar a Frente B, o serviço de defesa/decisão deve chamar `getFrontBAttemptContext` no servidor, conferir `contractVersion` e usar `interviewSource` no formato que a geração de perguntas já espera. Nunca importe o módulo em componentes cliente nem envie a correção completa ou respostas para uma rota pública. A validação em `src/server/front-b-attempt-context.test.ts` cobre o formato integrado, a projeção sem campos privados, os resumos de execução, a correção A7, tentativa ainda aberta, isolamento por conta e compatibilidade com o formato de entrevista da Frente B.

As alterações da A10 não executam código no servidor, não fazem chamadas à API de IA e não alteram o fluxo de prova ou envio.
