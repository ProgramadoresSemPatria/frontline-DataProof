# 0003 — Desafio Data Engineer avaliado por saídas (temporário)

**Status:** substituída pelo [ADR 0010](0010-prova-sem-codigo.md) (2026-12-13): não há mais envio de CSV.

## Contexto

Executar o código do candidato exige executor isolado (P10), ainda não construído. Não se executa entrega no servidor web.

## Decisão

- Enquanto P10 não existir, o candidato envia as **saídas** do pipeline e o servidor as avalia contra o esperado para a variante.
- Cada tentativa recebe uma variante de dados com semente HMAC(`VARIANT_SECRET`, attemptId): reproduzível no servidor, diferente entre tentativas.
- Resultado esperado é calculado no servidor; nada reservado é commitado (`challenges/` só tem enunciado e amostras).

## Consequências

- Risco: o candidato pode produzir as saídas manualmente, sem pipeline real. Mitigação futura: defesa técnica (P15/P34) e execução isolada (P10/P14) com reexecução.
- Se `VARIANT_SECRET` vazar, variantes ficam previsíveis: tratar como segredo e rotacionar com nova versão.
