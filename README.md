# DataProof

Plataforma de certificação prática: o candidato faz uma prova variável por trilha (Data Engineer, Full Stack, AI Engineer), defende a entrega numa entrevista e recebe uma decisão calculada só no servidor. A aprovação permite emitir uma credencial verificável assinada (`OpenBadgeCredential` com `DataIntegrityProof` `eddsa-rdfc-2022`).

Documentação detalhada em [`docs/`](docs/): [arquitetura](docs/architecture.md), [credenciais](docs/credentials.md), [correção por IA](docs/ai-grading.md), [integridade](docs/integrity.md), [execução no navegador](docs/browser-execution.md), [decisões (ADRs)](docs/decisions/) e [backlog](docs/backlog.md).

## Stack

| Camada | Tecnologia |
|---|---|
| Web | Next.js 16 (App Router, server actions), React 19, TypeScript |
| Banco | MongoDB (driver oficial), local via `docker compose` |
| Validação | zod em toda entrada do servidor |
| Sessão | cookie JWT assinado (`jose`), senhas com `bcryptjs` |
| Editor e execução | Monaco; Pyodide, sql.js e TypeScript em Web Workers no navegador |
| Integridade | Safe Exam Browser (fork em [`dataproof-exam/`](dataproof-exam/)), MediaPipe para fotos, eventos de integridade |
| Correção por IA (A7) | OpenAI com saída em JSON Schema, opt-in por `A7_AI_ENABLED=1` |
| Credencial | `@digitalbazaar/*` (Data Integrity, Ed25519 Multikey, RDFC), lista de status de revogação, QR code |
| Testes | vitest (domínio e servidor), Playwright (E2E desktop e mobile) |
| Deploy | Vercel ([guia](docs/deploy-vercel.md)) |

## Estrutura

```
src/
  domain/        Regras puras, sem IO, todas com teste vitest
                 attempt.ts (máquina de estados), scoring.ts (política de nota),
                 question-generator.ts (prova determinística por semente),
                 contracts.ts, candidate-answers.ts, decision.ts, credential.ts,
                 integrity.ts, seb-config.ts, tracks.ts, data-engineer/
  server/        Único ponto que fala com o banco; valida com zod; `server-only`
                 db.ts, env.ts, session.ts, learning.ts (tentativas),
                 exam-submission.ts, ai-correction.ts + ai-grading.ts (A7),
                 defense-*.ts, interview.ts, transcription.ts (defesa),
                 decision.ts, appeals.ts, integrity.ts,
                 credential*.ts + status-list.ts (emissão, assinatura, verificação, revogação),
                 email.ts, admin-insights.ts
  app/           Rotas, páginas e server actions (não calculam nota)
                 trilhas/, tentativas/[id]/{instrucoes,desafio,defesa,decisao,resultado,eventos,fotos,sessao},
                 verify/[id], credentials/[id], issuers/dataproof, status/dataproof,
                 admin/{credenciais,contestacoes,indicadores,integridade}, dataproof.seb, sair-prova
  components/    UI (ExamMode, ExamAnswers, Header, ...)
  workers/       Web Workers de execução: python, ai-python, sql, typescript
challenges/      Enunciados e amostras públicas por trilha (nada reservado)
scripts/         Seeds, validação dos bancos de questões, cópia de assets do navegador
e2e/             Specs Playwright e fixtures
dataproof-exam/  Fork do Safe Exam Browser (C#/.NET) usado no modo prova
docs/            Arquitetura, ADRs, backlog, uso de IA
```

Regras que valem em todo o código:

- `src/domain/` é puro; IO fica em `src/server/`.
- Nota, correção, decisão e permissões só no servidor. Gabarito, rubricas e parâmetros nunca vão ao navegador: a tela recebe apenas a projeção `toPublicExam`.
- Estados da tentativa só mudam por `transition()` em `src/domain/attempt.ts`.
- Chave privada de assinatura só no ambiente (`CREDENTIAL_SIGNING_KEY_JSON`), nunca no MongoDB.

### Coleções MongoDB

`users`, `attempts`, `submissions`, `decisions`, `appeals`, `defenseAnswers`, `integrityEvents`, `integrityPhotos`, `questionBanks`, `aiCorrections`, `aiBudget`, `credentials`, `statusListCounters`. Índices em [`src/server/db.ts`](src/server/db.ts).

## Workflow 1: tentativa até a decisão

O candidato inicia a trilha e o servidor gera e guarda uma variante privada da prova. As respostas são salvas automaticamente e o envio final encerra a tentativa de forma atômica. Com A7 ligado, o servidor corrige com a rubrica privada. Depois da defesa avaliada, `decideAttempt` calcula a nota com a política vigente, considera os eventos de integridade e grava a primeira decisão (idempotente por tentativa).

```mermaid
sequenceDiagram
  actor C as Candidato
  participant SA as Server actions (app/)
  participant SRV as src/server
  participant DOM as src/domain
  participant DB as MongoDB
  participant AI as OpenAI (A7)

  C->>SA: startTrack(trackId) em /trilhas
  SA->>SRV: startAttempt
  SRV->>DB: busca tentativa ativa (índice único parcial)
  alt nenhuma ativa
    SRV->>DB: lê banco privado (questionBanks)
    SRV->>DOM: question-generator(semente = HMAC(VARIANT_SECRET, attemptId))
    SRV->>DB: insere attempt {state: in_progress, privateExam}
  end
  SA-->>C: /tentativas/[id] → instruções, SEB, /desafio (só toPublicExam)

  loop Autosave
    C->>SA: saveCandidateAnswersAction
    SA->>SRV: saveCandidateAnswers
    SRV->>DOM: validateCandidateAnswers(privateExam, input)
    SRV->>DB: updateOne onde state = in_progress
  end

  C->>SA: submitCandidateAnswersAction
  SA->>SRV: submitCandidateAnswers
  SRV->>DOM: transition(in_progress → submitted)
  SRV->>DB: updateOne atômico {candidateAnswers, submitted, active: false, submittedAt}
  opt A7_AI_ENABLED=1
    SRV->>DB: aiCorrections {pending} (idempotente) + reserva em aiBudget
    SRV->>AI: prova privada + respostas
    AI-->>SRV: notas por critério (JSON Schema)
    SRV->>DB: aiCorrections {completed | error}
  end

  C->>SA: defesa em /defesa (entrevista com perguntas sobre a entrega)
  SRV->>DB: defenseEvaluation na submissão
  SA->>SRV: finalizeDecisionWhenReady → decideAttempt
  alt correção pendente ou defesa ausente
    SRV-->>C: aguarda (DecisionPendingError / PolicyError)
  else pronto
    SRV->>DOM: readyScore / computeScore (questões de análise, defesa, política)
    SRV->>DB: lê integrityEvents
    SRV->>DOM: resolveDecision(score, eventos)
    SRV->>DB: upsert decisions ($setOnInsert, um por tentativa)
  end
  SRV-->>C: /decisao e /resultado (contestação opcional → appeals)
```

Estados da tentativa modelados em `src/domain/attempt.ts`. Hoje o servidor aplica `in_progress → submitted` (envio) e `in_progress → disqualified` (integridade); o resultado final fica registrado em `decisions`.

```mermaid
stateDiagram-v2
  [*] --> in_progress: startAttempt
  created --> in_progress
  in_progress --> submitted: envio final
  in_progress --> disqualified: integridade
  submitted --> queued
  queued --> evaluating
  queued --> infra_failure
  evaluating --> awaiting_defense
  evaluating --> awaiting_review
  evaluating --> failed
  evaluating --> infra_failure
  awaiting_defense --> awaiting_review
  awaiting_defense --> approved
  awaiting_defense --> failed
  awaiting_defense --> infra_failure
  awaiting_review --> approved
  awaiting_review --> failed
  infra_failure --> queued: sem penalizar o aluno
  approved --> [*]
  failed --> [*]
  disqualified --> [*]
```

## Workflow 2: credencial (emissão, verificação e revogação)

A emissão parte de `/tentativas/[id]/resultado`. O servidor confere entrega final, decisão `aprovar` (ou revisão da contestação), nota aprovada na versão vigente da política e se a decisão corresponde à última submissão. A credencial é assinada com a chave Ed25519 do ambiente, ganha um índice na lista de status e é única por tentativa. A verificação pública confere origem, emissor, chave, assinatura, validade e estado atual; o admin revoga em `/admin/credenciais`.

```mermaid
sequenceDiagram
  actor T as Titular
  actor V as Verificador
  actor A as Admin
  participant SRV as src/server
  participant DOM as src/domain
  participant DB as MongoDB

  rect rgb(240, 245, 255)
  note over T,DB: Emissão (credential.ts)
  T->>SRV: issueCredentialAction → issueApprovedCredential
  SRV->>DB: tentativa, decisions, última submissão, appeals
  alt não elegível (canIssueCredential = false)
    SRV-->>T: PolicyError
  else já emitida para a tentativa
    SRV-->>T: credencial existente
  else emitir
    SRV->>DB: allocateStatusListIndex (contador atômico)
    SRV->>DOM: buildBadge (OpenBadgeCredential, subject urn:uuid opaco)
    SRV->>SRV: signBadge com CREDENTIAL_SIGNING_KEY_JSON (eddsa-rdfc-2022)
    SRV->>DB: reconfere elegibilidade e insere credentials {status: active}
    note right of DB: duplicata (11000) é relida, sem segunda emissão
    SRV-->>T: e-mail de aviso + redirect /verify/[id]
  end
  end

  rect rgb(240, 255, 245)
  note over V,DB: Verificação pública
  V->>SRV: GET /verify/[id] ou /credentials/[id]
  SRV->>DB: busca credentials por _id
  SRV->>SRV: trustedKey (id, issuer, controller, verificationMethod × CREDENTIAL_BASE_URL)
  SRV->>SRV: verifyBadgeSignature + validFrom / validUntil
  SRV-->>V: valid | revoked | invalid | not_yet_valid | expired | not_found
  V->>SRV: GET /issuers/dataproof (chaves públicas, antigas mantidas)
  V->>SRV: GET /status/dataproof (lista de status assinada)
  end

  rect rgb(255, 245, 240)
  note over A,DB: Revogação
  A->>SRV: revokeCredentialAction(credentialId, motivo 20 a 1000 caracteres)
  SRV->>DB: confere role = admin no banco
  SRV->>DB: updateOne onde status = active → revoked, revokedAt, revokedBy, motivo
  note right of SRV: próxima verificação e lista de status já mostram revoked
  end
```

## Rodando localmente

Requisitos: Node 22+, Docker.

```powershell
npm install
```

```powershell
npm run db:up
```

```powershell
npm run db:seed
```

```powershell
npm run dev
```

Os bancos privados de questões ficam fora do Git (`.private/`) e são carregados com `npm run db:seed:question-bank` e `npm run db:seed:profile-question-bank -- <perfil>`; sem eles não é possível iniciar tentativas.

## Verificação

```powershell
npm run check
```

```powershell
npm run test:e2e
```

`check` roda lint, typecheck e vitest; `test:e2e` roda Playwright (precisa do MongoDB via `npm run db:up`). Regras de contribuição em [CONTRIBUTING.md](CONTRIBUTING.md).


##link em prod: https://dataproof-preview-fork.vercel.app/cadastro
