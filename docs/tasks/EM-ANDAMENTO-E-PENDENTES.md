# DataProof: tasks em andamento e pendentes

Atualizado em 11/12/2026. Fonte: [BOARD.md](./BOARD.md) e quadro de prioridades.

| Situação | # | Task | Frente | Próxima ação e critério de aceite |
|---|---|---|---|---|
| Em andamento | D18 | Emitir credencial assinada apenas após aprovação, sem duplicar | D | Código e chave prontos (`npm run credential:keygen`). Falta cadastrar as 3 variáveis na Vercel e emitir em HTTPS |
| Em andamento | D22 | Oferecer PDF imprimível, PNG do QR e atalho LinkedIn | D | Validar no endereço público definitivo o PDF, o QR e o atalho do LinkedIn |
| Em andamento | D23 | Enviar o certificado por e-mail após a emissão (Resend) | D | Código e testes prontos. Falta verificar um domínio no Resend e definir `EMAIL_FROM` |
| Pendente | B21 | Validar voz humana no microfone e execução em HTTPS/máquina real | B | Sessão assistida com pessoa falando, prints e transcrição conferida |
| Pendente | A9e | Carregar os bancos de questões privados aprovados e validar os três Paths | A | Com acesso ao Mongo de destino, conferir versão e contagem e abrir uma tentativa de cada trilha |
| Pendente | I1 | Desqualificar a tentativa ao trocar de aba durante a prova | C | Em máquina real, trocar de aba e confirmar a desclassificação e que a tentativa continua bloqueada |
| Pendente | INT3 | Validar entrevista com voz humana em microfone físico e HTTPS | B | Concluir a prova, responder em voz alta e conferir transcrição, próxima mensagem da IA e resultado |
| Pendente | INT6 | Definir se a prova enviada sem material citável pode receber complemento | B | Decisão de produto; até lá, a decisão permanece pendente |

## Feitas com ressalva (não entram na tabela)

- B5: depende da qualidade técnica A8.
- B14: integrada pela PR #21; PR #16 encerrada como duplicada.
- B22: integração à main pendente.
- C10: exige navegador com segunda tela para validar.
- D19: revogação, E2E administrativo, rotação e lista de status portátil (Bitstring Status List v1.0 em `/status/dataproof`) locais; falta validação em produção.
