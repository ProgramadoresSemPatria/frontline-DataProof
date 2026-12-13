# Plano do hackathon (1 semana)

Este arquivo preserva o plano e a linguagem do hackathon de 07/12/2026; não é o estado operacional atual. Use [docs/tasks/BOARD.md](tasks/BOARD.md) para status/evidências. Itens não comprovados no código ou em ambiente real são metas, não capacidades disponíveis.

Decisões do produto (07/12/2026):

- Hackathon de 1 semana; o objetivo é uma demo ponta a ponta que funcione de verdade.
- **O servidor decide** pela política de nota e pelos sinais de integridade aplicáveis. O aluno vê a justificativa e pode pedir revisão humana.
- Envio de **código + saída** (fecha a brecha da decisão 0003): saída corrigida pelo servidor (50), código revisado pela IA (15), defesa em áudio cruzando código, saída e resposta (15).
- **DataProof Exam (fork do SEB)** em paralelo, com uma pessoa dedicada. A demo também funciona no navegador e no SEB original, então o fork não bloqueia a entrega.
- Fora da demo (continuam no escopo do produto): entrevista simulada (P29, P30), executor isolado (P10, P11).

## Frentes e responsáveis

| Frente | Pessoa | Entrega no fim da semana |
|---|---|---|
| A. Motor de avaliação + 3 perfis | dev 1 | Data Engineer completo; Full Stack e AI Engineer com enunciado por variante, envio de código + saída e rubrica |
| B. Defesa em áudio com IA + decisão | dev 2 | 2 perguntas sobre a entrega, resposta em áudio (60–90 s), transcrição, rubrica justificada, decisão do servidor com motivo |
| C. Antifraude no navegador + painel | dev 3 | Modo prova (tela cheia, pausa, bloqueio de colar), MediaPipe (sem rosto / 2 rostos), índice de integridade 0–100, painel de eventos ao vivo, validação do SEB no servidor |
| D. Certificado verificável | dev 2 ou 3 (após B/C) | Open Badge 3.0 assinado (Ed25519), `/verify/[id]`, QR Code, chave pública exposta, revogação ao vivo |
| E. DataProof Exam (fork) | pessoa dedicada | Ver abaixo |

## Frente E — fork em 1 semana (escopo realista)

O fork completo leva de 6 a 10 semanas. Na semana dá para entregar uma **primeira versão para um sistema só**:

| Dia | Entrega |
|---|---|
| 1 | Confirmar licença (MPL 2.0), escolher o sistema (o das máquinas da demo), compilar o SEB original |
| 2 | Marca DataProof: nome, ícone, textos, créditos MPL |
| 3 | Configuração embutida (URL da prova, bloqueios, câmera/microfone liberados) + link `dataproof://` |
| 4 | Chave do exame enviada em cada acesso + validação no servidor (integra com a frente C) |
| 5 | Lista de programas proibidos (acesso remoto, câmera virtual, apps de IA) |
| 6–7 | Testes na máquina da demo, ajustes, vídeo de backup |

Riscos: sem assinatura de código o sistema mostra aviso de "app não confiável" (aceitável na demo, citar no pitch como próximo passo). **Plano B:** se o fork não estabilizar até o dia 5, a demo usa o SEB original com a mesma validação no servidor.

## Cronograma geral

| Dia | Marco |
|---|---|
| 1 | Fechar P01 (corte 75, mínimos 50%); dividir as frentes; envio de código + saída no Data Engineer |
| 2–3 | Defesa em áudio, modo prova, MediaPipe, enunciados Full Stack e AI Engineer |
| 4 | Decisão do servidor + painel de integridade; certificado assinado e `/verify` |
| 5 | Integração ponta a ponta; revogação; SEB/fork validados no servidor |
| 6 | Testes E2E (desktop e mobile com prints), evals da defesa e da decisão |
| 7 | Ensaio da demo, vídeo de backup, pitch |

## Roteiro da demo (3 min)

1. Escolha do perfil entre os 3 → Data Engineer (15 s).
2. Anticola por design: duas tentativas com lotes diferentes; tela cheia com MediaPipe; trocar de aba ou 2ª pessoa gera alerta ao vivo (30 s).
3. Envio de código + saída → correção na hora → 2 perguntas da IA → resposta em áudio → rubrica justificada e decisão (1 min).
4. Certificado: QR Code no telão → `/verify` com assinatura válida → revogação no admin → recarregar mostra "Revogado" (45 s).
5. Fechamento: prova abrindo no DataProof Exam (fork) com a marca própria (30 s).

## Diferenciais para o pitch

- Avaliação prática real com variante única por candidato (não teoria nem diagrama).
- IA que pergunta sobre o código do próprio aluno; a decisão final usa regras e evidências persistidas no servidor.
- Funciona no navegador sem instalar nada e tem app próprio de bloqueio para provas rígidas.
- Certificado em padrão aberto (Open Badge 3.0), verificável e revogável.
