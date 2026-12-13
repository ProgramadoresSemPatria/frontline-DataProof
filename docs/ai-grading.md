# A7 — Correção por IA (prova sem código)

A prova só tem questões de análise ([ADR 0010](decisions/0010-prova-sem-codigo.md)). A alternativa é corrigida no servidor pelas regras da A3 e os pontos são normalizados para 50 (`functionalityPoints`). A IA confere a coerência de cada justificativa e procura sinais de manipulação, sem alterar a nota das alternativas. Não há código, questões práticas nem rubrica de qualidade.

| Parcela | Máximo | Origem |
|---|---:|---|
| Questões de análise | 50 | Correção determinística da múltipla escolha, normalizada para 50 |
| Defesa | 15 | Entrevista com IA (Frente B) |

O modelo devolve JSON estrito com a coerência de cada justificativa, um trecho literal de evidência e o sinal de manipulação. Uma evidência que não consta da resposta invalida a correção. Zod valida a estrutura; o servidor confere IDs e calcula as somas. O resultado privado é gravado em `aiCorrections` com modelo, versão do prompt (`a7-de-v3-analise` ou `a9-profiles-v2-analise`), versões das rubricas e uso de tokens. Correções antigas com campos de prática e qualidade continuam legíveis; esses campos são descartados. Apenas o total é mostrado ao candidato após o envio. Sem a defesa, não há nota final nem certificado.

## Configuração e orçamento

`A7_AI_ENABLED=0` é o padrão. O envio final só chama a API quando `A7_AI_ENABLED=1` e `OPENAI_API_KEY` está configurada **no ambiente do servidor**. Não grave a chave no Git nem no navegador. A chave usada nos testes locais fica no cofre do OpenBot e não é configurada automaticamente no deploy.

A integração usa `gpt-4.1-mini`, temperatura zero, saída JSON estruturada, `store: false`, até 2.500 tokens de saída e uma chamada por tentativa. Um documento atômico no MongoDB limita a 20 chamadas A7 automáticas no projeto; tentativas com erro não são repetidas automaticamente. O pedido é recusado antes da API se exceder 120.000 caracteres. Essa trava limita **as chamadas deste fluxo**; outras aplicações na mesma conta não entram no contador. O modelo e os preços podem mudar, portanto revise o [preço oficial](https://developers.openai.com/api/docs/pricing) antes de habilitar o deploy.

O script `npm run eval:a7` usa quatro casos **sintéticos** (correto, parcial, errado e manipulativo), no máximo quatro chamadas e um teto prévio de US$ 0,10 estimados para esta execução. Ele exige `OPENAI_API_KEY` no processo e não lê `.env.local`. O script relata tokens e estimativa; uma falha interrompe a sequência. Testes unitários usam respostas simuladas e não consomem API.

## Banco privado e versões

As validações reais de 10/12/2026 usaram o formato anterior, com código e rubrica de qualidade, e não valem para o prompt atual. O prompt só de análise foi validado localmente com respostas simuladas, sem chamada paga. Mantenha `A7_AI_ENABLED=0` até uma rodada autorizada de validação.

Bancos antigos no MongoDB podem trazer questões `practice` e `qualityRubric`; ambos são descartados ao carregar o banco e ao validar a fonte. Nenhuma rubrica fica no Git nem na projeção enviada ao navegador.

Se a API falhar, as respostas permanecem enviadas e a correção fica em falha de infraestrutura, sem reprovação automática, e pode ser reprocessada.
