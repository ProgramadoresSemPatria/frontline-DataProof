# Quadro de prioridades do DataProof

O trabalho aberto vem primeiro. Os IDs ligam cada item à sua frente e ao [backlog do MVP](../backlog.md). O plano de antifraude está em `C-antifraude-navegador.md` e a frente do certificado usa a branch `frente-d/certificado-verificavel`.

Homologação indicada para INT3 e D18: [DataProof na Vercel](https://dataproof-ten.vercel.app/). Login acessível em HTTPS e trilhas protegidas por redirecionamento ao login. Entrevista com voz humana e emissão assinada ainda aguardam validação nesse ambiente.

## P0 · Fechar a validação para uso real

A carga dos três bancos requer acesso ao Mongo autorizado. A validação física de I1 pode avançar em paralelo. Na certificação, fechar a emissão em HTTPS (D18) antes de validar o ciclo de revogação e rotação (D19).

| # | Tarefa | Prioridade | O que já sabemos | Próxima ação e critério de aceite | Status |
|---|---|---|---|---|---|
| A9e | Carregar os bancos de questões privados aprovados e validar os três Paths | P0 | Escolha e envio testados com bancos sintéticos. | Com os bancos aprovados e acesso ao Mongo de destino, conferir versão e contagem de Data Engineer, Full Stack e AI Engineer. Abrir uma tentativa de cada trilha por HTTPS e registrar o resultado sem expor questões. | feita; bancos carregados e três trilhas validadas pelo usuário |
| I1 | Desqualificar a tentativa ao trocar de aba durante a prova | P0 | Há cobertura automatizada da regra de integridade. | Em máquina real, trocar de aba durante a prova e confirmar que a tentativa termina e continua desclassificada ao voltar. Em tentativas separadas, conferir que recarregar ou abrir o seletor de arquivos permite continuar. | feita; troca de aba validada em máquina real pelo usuário |
| D18 | Emitir credencial assinada apenas após aprovação, sem duplicar | P0 | Em teste, aprovação emite um certificado assinado e pedidos repetidos devolvem o mesmo registro. `npm run credential:keygen` gera a chave já amarrada à origem HTTPS. E2E `credential-issuance` cobre emissão única e bloqueio de nota reprovada em desktop e mobile. | Falta só o ambiente: cadastrar `CREDENTIAL_BASE_URL`, `CREDENTIAL_ISSUER_NAME` e `CREDENTIAL_SIGNING_KEY_JSON` na Vercel e repetir a emissão em HTTPS lendo o QR em outro navegador. | pronta no código; configuração de produção pendente |
| D19 | Revogar com motivo e preservar histórico de chaves | P0 | A revogação local, o E2E administrativo, a verificação após rotação e a lista de status portátil (Bitstring Status List v1.0 em `/status/dataproof`) estão implementados. | No fluxo administrativo, revogar com motivo e conferir o histórico e o estado público. Após a rotação, verificar uma credencial ativa da chave anterior e outra da nova. Conferir em produção que revogar acende o bit na lista publicada. | feita; validação em produção depende das variáveis da Vercel (D18) |

## P1 · Próxima rodada de produto e testes

Começar pela entrevista com microfone físico e provedor real (INT3). A jornada de quem envia só alternativas registra a prova e mantém o resultado pendente. Complementar a prova após o envio exige decisão de produto.

| # | Tarefa | Prioridade | O que já sabemos | Próxima ação e critério de aceite | Status |
|---|---|---|---|---|---|
| INT3 | Validar entrevista com voz humana em microfone físico e HTTPS | P1 | O fluxo passou com fala sintética e provedor simulado. | Em HTTPS, concluir a prova Data Engineer, abrir a entrevista, conceder acesso ao microfone físico e responder em voz alta. Conferir a transcrição, a próxima mensagem da IA no chat e, ao finalizar, a avaliação persistida e o resultado da tentativa. | pendente |
| INT6 | Definir a jornada quando a prova final chega sem código, justificativa ou CSV anterior (P15) | P1 | O fluxo avisa antes do envio e explica a falta de material após o envio. A decisão fica pendente. | Definir se o candidato poderá complementar a prova após o envio. Unitário e Playwright desktop/mobile passaram com o provedor simulado. | feita localmente; complementação pendente |
| INT7 | Evitar chamadas simultâneas ao provedor para as etapas de IA da entrevista | P1 | As três etapas reservam a geração no Mongo. | Playwright desktop/mobile comprovou uma chamada por etapa com três pedidos simultâneos, falha e retomada. | feita localmente |
| D22 | Oferecer PDF imprimível, PNG do QR e atalho LinkedIn | P1 | PDF A4, visual desktop/mobile e leitura do QR foram conferidos localmente. | No endereço público definitivo, baixar o PNG e o JSON, abrir o QR do PDF e conferir que o atalho do LinkedIn preenche o identificador e o link da mesma credencial. | em andamento |

## P2 · Verificação complementar

| # | Tarefa | Prioridade | O que já sabemos | Próxima ação e critério de aceite | Status |
|---|---|---|---|---|---|
| C10 | `segundo_monitor` via `screen.isExtended` (início e evento `change`) | P2 | A detecção por screen.isExtended está implementada. | Em navegador compatível, iniciar com uma tela, conectar a segunda e conferir o evento na tentativa. Repetir iniciando com duas telas e registrar navegador e resultado. | feita, não verificada |
| D23 | Enviar o certificado por e-mail após a emissão (Resend) | P2 | O módulo `src/server/email.ts` monta o link de verificação, valida destinatário e usa idempotência. A emissão chama o envio depois de persistir a credencial, sem bloquear em caso de falha. | Configurar `EMAIL_FROM` com domínio verificado e enviar para uma caixa controlada. `npm run check` cobre o provedor simulado e a chamada na emissão. | pronta no código; envio real depende de domínio verificado (remetente de teste responde 403) |

## Entregas registradas

| # | Tarefa | Prioridade | Prova exigida | Status |
|---|---|---|---|---|
| DOC1 | Consolidar a visão geral do produto e alinhar decisões centrais à implementação | P1 | README com escopo, fluxo, arquitetura, limites, decisões aprovadas e mapa documental; links e afirmações conferidos | feita; documentação revisada contra código e ADRs |
| INT1 | Aplicar o visual da landing ao fluxo de entrada, trilhas, tentativa e prova | P0 | Playwright desktop e mobile com prints conferidos | feita na branch de integração |
| INT2 | Abrir a entrevista Data Engineer após o envio final e usar o contrato A10 | P0 | Playwright desktop e mobile do envio final até o chat e a decisão com áudio sintético | feita na branch de integração |
| INT4 | Recuperar a transcrição após perder a resposta da rede e isolar a suíte com provedor real | P1 | Playwright desktop/mobile e validação da configuração de teste | feita no PR de integração |
| INT5 | Registrar aprovação, reprovação ou anulação por regra no servidor assim que prova e defesa tiverem nota (P16) | P0 | Unitários dos cortes e Playwright do fim da entrevista até o resultado, com A7 pendente e decisão idempotente | feita no PR de integração |
| INT8 | Habilitar certificado assinado e verificável após aprovação da Frente B (P18) | P0 | Playwright desktop/mobile: nota aprovada emite uma vez e abre a verificação, nota reprovada não emite | feita em ambiente de teste |
| INT9 | Alinhar o certificado público à landing page (P21) e mostrar o selo DataProof nas credenciais válidas | P1 | Playwright em desktop e celular e conferência da impressão | feita localmente |
| B14 | Integrar B à main e exigir envio final antes da decisão | P0 | `npm run check` + E2E da jornada integrada | feita (PR #21 integrou B à main; PR #16 encerrada como duplicada) |
| D17 | Definir formato mínimo e limites de conformidade Open Badge 3.0 | P0 | fontes oficiais e exemplo validado externamente | feita |
| D20 | Verificar publicamente assinatura e estado atual | P0 | original, adulterado, revogado e chave antiga | feita |
| D21 | Exibir certificado e QR com link público | P1 | E2E desktop/mobile e prints conferidos | feita |
| C1 | Eventos de integridade por tentativa: coleção, schema zod, `POST /tentativas/[id]/eventos` (hora e origem carimbadas no servidor) | P0 | unitários + E2E do endpoint (inválido 400, alheio 404) | feita |
| C6a | Índice de integridade 0–100 (regra pura, pesos por evento) | P0 | unitários | feita |
| C2 | Consentimento LGPD versionado antes de câmera/microfone | P0 | E2E: sem aceite não inicia + prints | feita |
| C3 | Modo prova: tela cheia, pausa e esconde ao sair, bloqueio de colar/copiar/clique direito | P0 | E2E: sair da tela cheia pausa e gera evento + prints | feita |
| C4 | Sessão única: trava no servidor + `BroadcastChannel` | P0 | E2E com duas abas | feita |
| C5 | MediaPipe: `sem_rosto` / `dois_rostos`, foto só em alerta | P1 | E2E com câmera falsa do Chrome (sem rosto → evento) | feita |
| C6b | Painel ao vivo: candidato e admin | P1 | prints desktop/mobile | feita |
| C7 | Validar o hash `X-SafeExamBrowser-ConfigKeyHash` no servidor | P0 | Navegador comum e hash incorreto recebem 403; SEB com chave de teste recebe sucesso no app real | pendente no candidato `preview/d18-d19`; o endpoint atual só identifica a presença do cabeçalho |
| C8 | E2E `dois_rostos` com foto real (pessoas fictícias) como câmera falsa (`.y4m` gerado no global-setup) | P1 | E2E `desktop-dois-rostos`: `dois_rostos` + foto, sem `sem_rosto` + print 17 | feita |
| C9 | `sem_batimento`: intervalo > 30 s entre batimentos vira evento com a duração | P1 | unitário da regra pura (`heartbeatGap`) | feita |
| C11 | Microfone: `fala_continua` (≥ 10 s acima de RMS 0,04) e `microfone_indisponivel`; só nível, nada gravado | P1 | unitários (`voiceStep`) + E2E existentes verdes com o bipe do áudio falso | feita |
| C12 | Retenção 90 dias: índices TTL em `integrityEvents.at` e `integrityPhotos.at` (`RETENTION_DAYS`) | P1 | E2E + consulta dos índices (`expireAfterSeconds: 7776000`) | feita |
