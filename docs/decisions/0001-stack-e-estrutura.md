# 0001 — Stack e estrutura

**Status:** aceita (sujeita a revisão no PR inicial)

## Contexto

Projeto público, com contribuidores em paralelo. O planejamento indica TypeScript, Next.js e MongoDB como stack de referência e serviço separado para execução isolada.

## Decisão

- Next.js 16 (App Router) + TypeScript, Node >= 22.
- MongoDB com driver oficial `mongodb` (sem ODM); validação com zod.
- Sessão em cookie assinado (`jose`), senhas com `bcryptjs`.
- Pastas por responsabilidade: `src/domain` (puro), `src/server` (IO), `src/app` (UI/rotas), `challenges/`, `e2e/`, `docs/`.
- Testes: vitest (unitários) e Playwright (E2E desktop 1440×1000 e Pixel 7, com prints).
- MongoDB local via `docker compose` (`mongo:7`; o 8 não inicia em kernels Linux 6.19–7.0.13, ver SERVER-121912).

## Consequências

- Regras de negócio testáveis sem banco.
- Sessão stateless: sem revogação de sessão no servidor por ora.
- Execução de código do candidato fica fora desta aplicação (P10); provedor de IA, executor e hospedagem ainda não escolhidos.
