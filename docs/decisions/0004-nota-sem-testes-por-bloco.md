# 0004 — Nota com três componentes, sem testes por bloco

**Status:** aceita (2026-12-07, definida pelo dono do produto). Pesos substituídos pelo [ADR 0010](0010-prova-sem-codigo.md) (2026-12-13): sem qualidade técnica, 50 + 15.

## Contexto

A proposta inicial tinha testes por bloco valendo 20% da nota. O dono do produto decidiu que a nota deve vir só do trabalho prático.

## Decisão

- Componentes e pesos: funcionamento do desafio prático 50, qualidade técnica da entrega 15, defesa com IA 15.
- Nota final normalizada: pontos obtidos ÷ 80 × 100.
- Não existem testes por bloco. Os blocos descrevem assuntos e objetivos da trilha; não valem pontos.
- Nota de corte (75) e mínimos de 50% por componente aprovados pelo dono do produto em 2026-12-08; critérios críticos por trilha e retentativas continuam abertos em P01.

## Consequências

- P27 removida; P28 passa a ser a fórmula da nota final.
- O código dos testes por bloco foi retirado antes do primeiro merge (sem dados a migrar).
- A política aprovada em `src/domain/scoring.ts` registra a versão `2026-12-politica-aprovada-v1`.
