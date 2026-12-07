# DataProof

Plataforma de certificação técnica baseada em evidências: o aluno estuda por blocos (vídeos, sem nota) e entrega um desafio prático avaliado no servidor. Trilhas previstas: Data Engineer, Full Stack Engineer e AI Engineer. (Nome de trabalho anterior: ProofStack.)

## Status

Primeiro incremento, **não é o MVP completo**. Este PR entrega:

- Fundação: autenticação (papéis aluno/admin, sessão em cookie assinado) e modelos no MongoDB.
- Catálogo com 3 trilhas; só **Data Engineer** está `available` (as outras, `in-preparation`).
- Progresso de vídeos autodeclarado, sem pontos. Vídeos são cadastrados por admin com links conferidos; o repositório não traz links do YouTube.
- Nota com três componentes e pesos definidos: funcionamento do desafio 50, qualidade técnica 15, defesa com IA 15 (normalizada para 0–100). Nota de corte 75 e mínimos ainda são **proposta** (P01). Não há testes por bloco ([decisão 0004](docs/decisions/0004-nota-sem-testes-por-bloco.md)).
- Desafio Data Engineer com variante de dados por tentativa e avaliador das saídas enviadas.
- Máquina de estados da tentativa, incluindo falha de infraestrutura recuperável.

**Ainda não existe:** execução isolada do código do candidato (P10), defesa/revisão com IA, revisão humana além do básico, emissão/verificação Open Badge 3.0, compartilhamento, entrevista com recrutador, trilhas Full Stack e AI Engineer.

Quadro completo: [docs/backlog.md](docs/backlog.md).

## Início rápido

Requisitos: Node.js >= 22, npm, Docker (para o MongoDB local).

```bash
cp .env.example .env.local
# preencha SESSION_SECRET e VARIANT_SECRET com valores gerados assim:
openssl rand -base64 48
# opcional: SEED_ADMIN_EMAIL e SEED_ADMIN_PASSWORD para criar o admin no seed

npm ci
npm run db:up      # MongoDB 7 em 127.0.0.1:27017 (docker compose)
npm run db:seed
npm run dev        # http://localhost:3000
```

`npm run db:down` para o banco.

## Testes

```bash
npm run check                    # lint + typecheck + testes unitários (vitest)

npx playwright install chromium  # uma vez
npm run test:e2e                 # exige MongoDB ativo (npm run db:up)
```

Os E2E rodam em desktop (1440×1000) e mobile (Pixel 7) e salvam prints de todas as telas em `e2e/screenshots/` (ignorado pelo git; no CI vira artefato).

## Estrutura

| Pasta | Responsabilidade |
|---|---|
| `src/domain/` | Regras de negócio puras (sem IO), testadas com vitest |
| `src/server/` | IO: MongoDB, autenticação, repositórios |
| `src/app/` | Rotas e interface (Next.js App Router) |
| `challenges/<trilha>/` | Enunciados públicos e amostras dos desafios |
| `e2e/` | Testes Playwright |
| `scripts/` | Scripts (ex.: seed) |
| `docs/` | Produto, arquitetura, backlog, decisões |

## Documentação

- [Produto](docs/product.md)
- [Arquitetura](docs/architecture.md)
- [Backlog](docs/backlog.md)
- Decisões: [0001](docs/decisions/0001-stack-e-estrutura.md), [0002](docs/decisions/0002-politica-de-nota-configuravel.md), [0003](docs/decisions/0003-desafio-data-engineer-por-saidas.md), [0004](docs/decisions/0004-nota-sem-testes-por-bloco.md)
- [Uso de IA no desenvolvimento](docs/ai-usage.md)
- [Como contribuir](CONTRIBUTING.md) · [Instruções para agentes de IA](AGENTS.md)

## Limites de confiança

- Testes e defesa aumentam a confiança técnica, mas não provam autoria nem identidade.
- Assinatura digital prova integridade e vínculo com a chave do emissor; não prova que o emissor é confiável.
- Hash guardado no mesmo banco não é prova independente de imutabilidade.
