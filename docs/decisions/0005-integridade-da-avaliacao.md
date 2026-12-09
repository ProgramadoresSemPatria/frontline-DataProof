# 0005 — Integridade da avaliação (modelo inspirado no OnVUE)

Status: proposta (aguarda aprovação do produto e revisão de privacidade/LGPD).

## Contexto

A nota vem só do desafio (50), qualidade (15) e defesa com IA (15). Precisamos de confiança de que quem entrega é quem fez, sem tornar a prova impossível de rodar no navegador.

O OnVUE (prova online da Pearson VUE) usa: checagem do equipamento, documento com foto + selfie, fotos do ambiente, webcam e microfone ligados o tempo todo, navegador travado, fiscal humano com alertas automáticos e janela de horário fixa. No navegador não dá para travar a máquina; então copiamos as camadas que funcionam na web e compensamos o resto com o desenho da prova.

## Decisão: cinco camadas

| Camada | OnVUE | DataProof |
|---|---|---|
| 1. Prova difícil de colar | itens de banco | lote único por tentativa (variante HMAC, já feito), correção no servidor, dados esperados nunca expostos |
| 2. Identidade | documento + selfie | check-in: selfie + documento antes de liberar o desafio; a IA confere rosto x documento |
| 3. Ambiente | fotos do ambiente, sistema travado | teste de câmera/microfone, tela cheia obrigatória, uma sessão ativa por aluno, relógio da prova no servidor |
| 4. Monitoramento | webcam contínua + fiscal | fotos da webcam em intervalos aleatórios; eventos registrados: saída da tela cheia, troca de aba, perda de foco, colar texto grande, segunda sessão, rosto ausente ou mais de um rosto |
| 5. Defesa | — | defesa com IA ao vivo sobre o código **e** a variante do próprio aluno, com câmera ligada; perguntas geradas do envio, tempo de resposta curto |

Regras (decisão do produto, 07/12/2026):

- A **IA decide** reprovar ou anular a tentativa, com base nos eventos, fotos, defesa e similaridade. Toda decisão registra motivo, evidência, versão do modelo/prompt e nível de confiança.
- O aluno é avisado do motivo e pode **contestar**; a contestação é revisada por uma pessoa (LGPD art. 20: direito de revisão de decisão automatizada).
- Divergência forte (outra pessoa na câmera, defesa incompatível com o código, envio igual ao de outro aluno) anula a tentativa.
- IA no desafio segue a decisão aberta 1 do backlog: se permitida, é declarada e cobrada na defesa.
- Similaridade entre envios (código e saídas) é verificada entre tentativas da mesma trilha.

## Privacidade (obrigatório antes de ligar câmera)

Imagem do rosto e documento são dados pessoais sensíveis (LGPD art. 11). Exige: consentimento explícito na tela de check-in, finalidade só de integridade, retenção curta (proposta: 90 dias após o resultado), acesso só de revisores, armazenamento criptografado fora do repositório público e opção de prova presencial/agendada para quem não consentir.

## Consequências

- Remove os maiores tipos de cola (copiar resposta de outro, outra pessoa fazer, consultar durante a defesa) sem exigir instalar programa.
- Não impede um segundo computador fora da câmera; a defesa ao vivo é o que cobre esse caso.
- Custa armazenamento de imagens e revisão humana só nas contestações; falsos positivos da IA precisam ser medidos (evals) antes de ligar a decisão automática; detecção de rosto pode rodar no navegador para reduzir envio de imagens.
