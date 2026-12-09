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
| `videos` | vídeos por trilha/bloco, cadastrados por admin com link conferido |
| `videoProgress` | marcações de vídeo assistido por tentativa (autodeclarado, sem pontos) |
| `attempts` | tentativa de certificação: aluno, trilha/versão, estado, histórico de transições |
| `submissions` | saídas entregues + avaliação por critério (evidências, versão do avaliador), vinculadas à tentativa |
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
- A2 implementa contratos e gerador no domínio. O banco real de questões e a integração com rotas/telas pertencem às tarefas posteriores A4/A5.

## Componentes

```mermaid
flowchart LR
  B[Navegador] --> APP[Next.js src/app]
  APP --> SRV[src/server: auth, repositórios, zod]
  SRV --> DOM[src/domain: regras puras]
  SRV --> DB[(MongoDB)]
  SRV -. futuro P10/P11 .-> Q[Fila de execuções]
  Q -. futuro .-> RUN[Executor isolado do código do candidato]
  SRV -. futuro P15/P29 .-> AI[Serviço de IA: defesa, revisão, entrevista]
  SRV -. futuro P18 .-> KMS[Chave de assinatura fora do banco]
  V[Verificação pública] -. futuro P20 .-> SRV
```

Linhas tracejadas: ainda não implementado. Código do candidato nunca executará no servidor web.
