# Desafio prático — Data Engineer: pipeline de vendas

Você vai construir um pipeline que recebe um lote CSV de vendas com linhas inválidas e duplicadas, produz dados limpos e um agregado de receita diária, e pode ser **reexecutado no mesmo lote sem duplicar registros**.

> `sample.csv` é **apenas um exemplo** público (gerado com a seed fixa `amostra-publica`). Cada tentativa recebe a sua própria **variante** do lote (mesma dificuldade, dados diferentes). A variante da sua tentativa e os resultados esperados **não são públicos**.

## Entrada

CSV UTF-8, separador vírgula, com cabeçalho:

```
order_id,order_date,store_id,customer_id,product_sku,quantity,unit_price
```

## Regras de validade

Antes de validar, apare espaços de todos os campos (`' S01 '` → `S01`) e converta `store_id` e `product_sku` para MAIÚSCULAS (`sku-617` → `SKU-617`). Uma linha é **inválida** (deve ficar fora do resultado limpo) se:

- `order_id`, `customer_id` ou `product_sku` estiverem vazios;
- `order_date` não for uma data real no formato `YYYY-MM-DD` (ex.: `2026-02-30` é inválida);
- `store_id` não for uma das lojas `S01`…`S06`;
- `quantity` não for inteiro maior que zero;
- `unit_price` não for decimal positivo com até 2 casas (ex.: `-40.75` é inválido).

## Regra de deduplicação

Considere apenas as linhas **válidas**. Se o mesmo `order_id` aparecer mais de uma vez (cópia exata ou conteúdo diferente), vale a **última ocorrência na ordem do arquivo**.

## Saídas obrigatórias

Valores em dinheiro sempre em **centavos inteiros** (nunca float). Datas em `YYYY-MM-DD`. A ordem das colunas e das linhas é livre; o cabeçalho é obrigatório.

1. `clean.csv`:
   `order_id,order_date,store_id,customer_id,product_sku,quantity,unit_price_cents,total_cents`
   (`total_cents = quantity × unit_price_cents`)
2. `daily_revenue.csv`:
   `date,store_id,revenue_cents,orders`
   (soma de `total_cents` e quantidade de pedidos por data e loja, a partir de `clean.csv`)

## Reexecução (idempotência)

Rode o pipeline no lote, guarde as saídas (execução 1), rode **de novo no mesmo lote** sobre o mesmo destino e envie também o estado final. A reexecução deve produzir exatamente os mesmos dados, sem anexar duplicatas.

Enquanto a execução isolada do código não existe, você envia 4 arquivos: `clean.csv` e `daily_revenue.csv` da execução 1 e da reexecução. Limite: 2 MB e 20 mil linhas por arquivo.

## O que é avaliado

| Critério | Peso | Crítico |
|---|---|---|
| Colunas e tipos das saídas | 1 | não |
| Linhas inválidas fora do resultado limpo | 2 | **sim** |
| Duplicatas removidas (última ocorrência vence) | 2 | **sim** |
| Registros limpos corretos (crédito parcial) | 3 | não |
| Receita diária por loja em centavos (crédito parcial) | 2 | não |
| Reexecução não duplica registros | 2 | **sim** |

Falhar em um critério crítico bloqueia a aprovação, mesmo com nota alta nos demais.

## Uso de IA

IA é permitida, desde que declarada (proposta de política; decisão final pendente em P01). Você pode ter que explicar e defender suas escolhas.
