# A7 — Correção Data Engineer por IA

A alternativa de análise é corrigida no servidor pelas regras da A3. A IA confere a justificativa como sinal de coerência, sem alterar essa nota. Para as duas questões práticas selecionadas, a IA aplica a rubrica privada de cada questão. Uma rubrica privada adicional avalia qualidade técnica. O código enviado é lido como texto e nunca executado no servidor.

| Parcela | Máximo | Origem |
|---|---:|---|
| Análise | 20 | Correção determinística da múltipla escolha |
| Prática | 30 | Critérios privados das questões práticas, normalizados para 30 |
| Qualidade | 15 | Rubrica privada de qualidade, normalizada para 15 |
| Defesa | 15 | Frente B, ainda pendente |

O modelo devolve JSON estrito com pontos, justificativa e número da linha de código que sustenta cada critério, além da coerência das justificativas e do sinal de manipulação. O servidor extrai o trecho literal da linha indicada; uma linha inexistente, vazia ou ausente para pontuação positiva invalida a correção. Zod valida a estrutura; o servidor confere IDs e limites de pontos e calcula as somas. O resultado privado é gravado em `aiCorrections` com modelo, versão do prompt, versões das rubricas e uso de tokens. Apenas os totais são mostrados ao candidato após o envio. Sem a defesa, não há nota final nem certificado.

## Configuração e orçamento

`A7_AI_ENABLED=0` é o padrão. O envio final só chama a API quando `A7_AI_ENABLED=1` e `OPENAI_API_KEY` está configurada **no ambiente do servidor**. Não grave a chave no Git nem no navegador. A chave usada nos testes locais fica no cofre do OpenBot e não é configurada automaticamente no deploy.

A integração usa `gpt-4.1-mini`, temperatura zero, saída JSON estruturada, `store: false`, até 2.500 tokens de saída e uma chamada por tentativa. Um documento atômico no MongoDB limita a 20 chamadas A7 automáticas no projeto; tentativas com erro não são repetidas automaticamente. O pedido é recusado antes da API se exceder 120.000 caracteres. Essa trava limita **as chamadas deste fluxo**; outras aplicações na mesma conta não entram no contador. O modelo e os preços podem mudar, portanto revise o [preço oficial](https://developers.openai.com/api/docs/pricing) antes de habilitar o deploy.

O script `npm run eval:a7` usa quatro casos **sintéticos** (correto, parcial, errado e manipulativo), no máximo quatro chamadas e um teto prévio de US$ 0,10 estimados para esta execução. Ele exige `OPENAI_API_KEY` no processo e não lê `.env.local`. O script relata tokens e estimativa; uma falha interrompe a sequência. Testes unitários usam respostas simuladas e não consomem API.

## Banco privado e versões

Na validação de 10/12/2026, foram feitas quatro chamadas reais com dados sintéticos. Três respostas foram aceitas: correta (30/30 de prática, 15/15 de qualidade), parcial (15/30 e 10/15) e manipulativa (0/30 e 0/15, sinalizada). A primeira resposta do caso correto foi recusada porque sua evidência não constava literalmente no código. O caso errado foi verificado nos testes locais, sem uma chamada real adicional por causa do limite de quatro chamadas desta rodada. Respostas recusadas não recebem nota e não geram nova chamada automática. O custo estimado das quatro chamadas ficou abaixo de US$ 0,01, com limite conservador de 2.500 tokens de saída para a primeira chamada, cujo consumo não foi registrado antes da recusa.

Após essa validação, o prompt foi versionado como `a7-de-v2`. A IA passou a indicar a linha de evidência em vez de redigir a citação, eliminando o erro de citação literal observado no caso correto. O novo contrato foi validado localmente com respostas simuladas, sem nova chamada paga. A execução com a API real na versão v2 ainda não foi verificada; mantenha `A7_AI_ENABLED=0` até uma rodada autorizada de validação.

`qualityRubric` é um campo opcional do banco Data Engineer na coleção MongoDB `questionBanks`. O banco anterior continua válido. Para ativar A7, adicione a rubrica ao JSON privado em `.private/data-engineer-question-bank.json`, valide a fonte e carregue essa versão no MongoDB com `npm run db:seed:question-bank -- --replace` **após conferir o banco de destino**. A rubrica não está no Git nem na projeção enviada ao navegador. Novas tentativas guardam uma cópia privada da rubrica; tentativas antigas só são corrigidas se o banco atual tiver a mesma versão da prova e a rubrica estiver disponível.

Se a API falhar, as respostas permanecem enviadas e a correção fica em estado de erro sem reprovação automática. A recuperação operacional e a defesa serão integradas em etapas posteriores.
