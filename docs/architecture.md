# Arquitetura

Decisão de stack: [ADR 0001](decisions/0001-stack-e-estrutura.md).

## Camadas

| Pasta | Responsabilidade | Regra |
|---|---|---|
| `src/domain/` | Estados da tentativa, política de nota, catálogo de trilhas, regras de correção | Puro, sem IO; testado com vitest |
| `src/server/` | Conexão MongoDB, repositórios, sessão, autorização | Valida entrada com zod; único ponto que fala com o banco |
| `src/app/` | Rotas, server actions e UI (Next.js App Router) | Chama `src/server`; não calcula nota |
| `challenges/<trilha>/` | Enunciado e amostras públicas | Nada reservado aqui |
| `scripts/` | Seed e utilitários | |
| `e2e/` | Playwright desktop + mobile | |

## Sessão

Sem coleção `sessions`: a sessão é um cookie assinado (JWT via `jose`, chave `SESSION_SECRET`), stateless. Senhas com `bcryptjs`. Consequência: logout invalida o cookie no navegador, mas revogar sessão no servidor exigiria lista de bloqueio (não implementado).

## Modelo de dados (MongoDB)

| Coleção | Conteúdo |
|---|---|
| `users` | e-mail, hash da senha, papel (`student`/`admin`) |
| `attempts` | tentativa de certificação: aluno, trilha/versão, estado, histórico de transições, variante privada da prova e respostas do candidato; envio final registra `submittedAt` e encerra a tentativa |
| `submissions` | saídas entregues + avaliação por critério (evidências, versão do avaliador), vinculadas à tentativa |
| `questionBanks` | banco privado versionado de questões e rubricas, consultado apenas pelo servidor |
| `aiCorrections` | correção privada A7 por tentativa, com notas por critério, versões e consumo de tokens |
| `aiBudget` | contador atômico das chamadas automáticas A7 |
| `credentials` | (futuro, P18) credencial emitida, hash, status, datas |

Trilhas e blocos ficam versionados em código (`src/domain/tracks.ts`).

## Invariantes

- Aluno só lê/escreve as próprias tentativas; admin tem permissões separadas, checadas no servidor.
- Respostas corretas e dados reservados nunca vão ao navegador.
- Nota calculada no servidor, determinística, registrando versão e status da política.
- Semente da variante do desafio = HMAC(`VARIANT_SECRET`, attemptId): reproduzível pelo servidor, imprevisível para o aluno.
- Transições de estado só pelas permitidas em `src/domain/attempt.ts`.
- (Futuro) Chave privada de assinatura fora do MongoDB; emissão idempotente por tentativa.

## Contrato das provas variáveis (A2)

- `src/domain/contracts.ts` valida modelos de questões de análise e prática, rubricas, parâmetros, seleção por perfil, perguntas públicas e respostas enviadas pelo candidato. Campos extras são recusados.
- `src/domain/question-generator.ts` recebe uma semente opaca fornecida pelo servidor e gera a mesma prova para a mesma semente, independentemente da ordem dos modelos de entrada. A seleção e o embaralhamento usam fluxos determinísticos separados por questão.
- A prova interna inclui respostas corretas, rubricas e valores dos parâmetros. `toPublicExam` constrói explicitamente a projeção enviada ao navegador, sem esses campos; respostas do candidato não aceitam nota ou campos de correção controlados pelo cliente.
- A2 implementa contratos e gerador no domínio. A A4 carrega o banco privado Data Engineer na coleção MongoDB `questionBanks` por `npm run db:seed:question-bank`; a fonte JSON fica em `.private`, fora do Git, e é usada apenas para importar. O servidor gera e persiste uma variante privada por tentativa; a tela recebe somente `toPublicExam`. O deploy precisa carregar o documento no MongoDB configurado antes de iniciar tentativas; não há fallback com banco público. Ver decisão [0008](decisions/0008-banco-privado-data-engineer-mongodb.md).
- `npm run db:seed:question-bank` importa a fonte privada para a coleção `questionBanks`. A primeira carga não substitui dados; para atualizar um documento existente, a pessoa responsável revisa a alteração e executa explicitamente `npm run db:seed:question-bank -- --replace`.
- `npm run validate:question-bank` lê o documento privado do MongoDB, gera uma prova reproduzível e confirma que a projeção pública não contém gabarito, rubrica ou parâmetros internos.
- A8 aceita bancos privados Full Stack e AI Engineer na mesma coleção `questionBanks`, com `_id` igual ao perfil. As fontes privadas aprovadas pelo responsável ficam em `.private/full-stack-question-bank.json` e `.private/ai-engineer-question-bank.json`, fora do Git. `npm run validate:profile-question-banks` valida quantidade, geração determinística e projeção pública. `npm run db:seed:profile-question-bank -- full-stack` ou `-- ai-engineer` valida e insere sem substituir um documento diferente; `--replace` exige substituição explícita. A9 libera os três perfis no fluxo comum; cada ambiente precisa ter seus documentos carregados antes de iniciar tentativas.
- A5 salva automaticamente as respostas validadas do candidato no próprio documento de `attempts`. O envio final grava as respostas e `submittedAt` numa atualização condicionada ao estado `in_progress`, transiciona a tentativa para `submitted` e desativa sua condição de ativa. O navegador recebe somente enunciados e respostas públicas; gabarito, rubricas, parâmetros e penalidade configurada permanecem no servidor. Código é armazenado como texto e não é executado nesta etapa.
- A7 corrige práticas e qualidade no servidor com rubricas privadas e JSON validado; a alternativa de análise mantém correção determinística e a IA confere a justificativa. O envio só chama a API quando `A7_AI_ENABLED=1`. A resposta do candidato é tratada como dado não confiável e nunca é executada no servidor. A defesa e a nota final dependem da Frente B. Veja [Correção por IA](ai-grading.md).
- A10 fornece à Frente B um contexto server-only versionado da tentativa enviada, com questões públicas, respostas, resumos de execução identificados como relatos do navegador e correção A7. Gabarito e rubricas privadas não saem no objeto de questões. Veja [Integração com a Frente B](front-b-integration.md).
- A avaliação Data Engineer não inclui chaves esperadas de data/loja nas evidências; `toPublicEvaluation` também sanitiza avaliações antigas antes da exibição.

## Componentes

```mermaid
flowchart LR
  B[Navegador] --> APP[Next.js src/app]
  APP --> SRV[src/server: auth, repositórios, zod]
  SRV --> DOM[src/domain: regras puras]
  SRV --> DB[(MongoDB)]
  SRV -. futuro P10/P11 .-> Q[Fila de execuções]
  Q -. futuro .-> RUN[Executor isolado do código do candidato]
  SRV -. A7 opt-in .-> AI[Serviço de IA: prática e qualidade]
  SRV -. futuro P18 .-> KMS[Chave de assinatura fora do banco]
  V[Verificação pública] -. futuro P20 .-> SRV
```

Linhas tracejadas: ainda não implementado. Código do candidato nunca executará no servidor web.

## Abertura da prova em cliente seguro

A decisão para o fluxo de autenticação e retomada está em [ADR 0009](decisions/0009-fluxo-de-abertura-e-retomada.md). O diagrama mostra a fronteira de confiança; o identificador da tentativa no link não substitui sessão, autorização ou conferência de estado no servidor.

```mermaid
flowchart LR
  C[Candidato] -->|link associado à tentativa| X[DataProof Exam ou SEB]
  X -->|abre instruções da tentativa| WEB[Next.js]
  WEB --> AUTH{Sessão válida?}
  AUTH -->|não| LOGIN[Login/cadastro com returnTo interno]
  LOGIN --> CHECK[Autenticar e validar destino]
  AUTH -->|sim| CHECK
  CHECK --> OWNER{Tentativa pertence ao usuário e está aberta?}
  OWNER -->|sim| CH[Desafio]
  OWNER -->|não| STOP[Exibir estado; não reiniciar]
  CHECK --> DB[(MongoDB)]
```

**Estado no candidato de Preview:** a rota de instruções e o gerador `.seb` existem. O gerador aponta para a raiz, `/instrucoes` exige sessão, `requireUser()` manda a pessoa sem sessão para `/entrar` e as ações de autenticação terminam em `/trilhas`. Assim, o `returnTo` do diagrama ainda não existe e o retorno à tentativa falha. A rota de eventos não verifica o hash C7; só classifica a origem pela presença do cabeçalho. O diagrama é o fluxo desejado, não prova de implementação completa.
