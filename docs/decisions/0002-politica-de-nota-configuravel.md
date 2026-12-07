# 0002 — Política de nota configurável

**Status:** aceita (os valores da política seguem em proposta até P01)

## Contexto

A nota de corte 75 e os mínimos são proposta; P01 não foi fechado. (Os pesos foram definidos depois, ver [0004](0004-nota-sem-testes-por-bloco.md).) Precisamos implementar a avaliação sem cravar valores não aprovados.

## Decisão

- A política de nota (`src/domain/scoring.ts`) tem `version`, `status` (`proposal` | `approved`), pesos, nota de corte e mínimos por componente.
- Política padrão atual: `status: 'proposal'`.
- Todo resultado registra a versão e o status da política usada.
- Nenhum certificado é emitido para resultado calculado com política em `proposal`.
- Vídeo assistido e entrevista com recrutador nunca entram na nota.

## Consequências

- Mudar pesos é mudar configuração + nova versão, sem reescrever a lógica.
- Resultados antigos continuam rastreáveis à política da época.
- Até P01 ser aprovado, "aprovado" no sistema não habilita certificado.
