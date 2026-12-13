# 0010 — Prova sem código

**Status:** aceita (2026-12-13). Substitui a parte de nota do [ADR 0004](0004-nota-sem-testes-por-bloco.md) e o desafio por saídas do [ADR 0003](0003-desafio-data-engineer-por-saidas.md).

## Contexto

A prova tinha três partes: questões de análise, questões práticas com editor e execução no navegador e, no Data Engineer, envio de CSVs para avaliação preliminar. Código e CSV exigiam runtimes pesados no navegador (Pyodide, sql.js, Monaco), uma rubrica de qualidade e um avaliador de saídas que não compunha a nota. A decisão de produto é que a prova não tenha nenhuma parte de código.

## Decisão

- A prova tem só questões de análise: uma alternativa e uma justificativa curta por questão.
- Foram removidos o editor e os executores de código, as questões `practice`, a rubrica de qualidade, o envio de CSV (`/desafio/lote`) e o avaliador de saídas.
- Política `2026-12-politica-sem-codigo-v2`: funcionamento 50 + defesa 15 = 65 pontos, normalizados para 0–100. Corte 75 e mínimo de 50% em cada componente.
- Funcionamento = pontos das alternativas de análise, normalizados para 50 (`functionalityPoints`). A IA só confere a coerência das justificativas e sinais de manipulação; ela não altera a nota das alternativas.
- A entrevista usa as alternativas escolhidas e as justificativas escritas.
- A similaridade entre envios (`envio_similar`) compara só as justificativas.

## Consequências

- Dados antigos no MongoDB continuam legíveis: itens `practice` em provas, respostas, bancos e correções, além de `qualityRubric`, são descartados na leitura. Esses itens não entram na nota nem na entrevista.
- Decisões gravadas com a política anterior continuam no histórico, mas a emissão de credencial exige a política vigente. Tentativas antigas que só tinham CSV, sem prova final, não recebem decisão automática.
- O termo de consentimento passou para `lgpd-2026-12-v5`; o texto não menciona mais código nem seletor de arquivos.

- Na integração com o check-in (F8), que também havia usado `lgpd-2026-12-v5` com outro texto, o termo único combinado (sem código, com check-in) passou para `lgpd-2026-12-v6`.
