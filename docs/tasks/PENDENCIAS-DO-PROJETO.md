# Pendências do projeto DataProof

Atualizado em 13/12/2026. Este documento resume o que ainda precisa acontecer para concluir configuração, validação e decisões de produto. Consulte o [quadro principal](./BOARD.md) para o histórico e detalhes das tarefas.

## Bloqueios de configuração e deploy

| ID | Falta | Próximo passo | Critério de conclusão | Depende de |
|---|---|---|---|---|
| V1 | Validar ambiente de teste e banco de staging na Vercel. | Existe o projeto separado `dataproof-preview-fork`, com deployment READY do branch `preview/d18-d19`. O deployment está marcado como `production` dentro desse projeto isolado e tem proteção SSO; isso não é o domínio oficial de produção. Confirmar que `/api/health` responde e que o banco conectado é staging, sem consultar ou reutilizar dados reais. | URL do projeto acessível à equipe, `/api/health` saudável e conexão comprovada com MongoDB de staging; login e trilhas sintéticas funcionam. | Acesso SSO e URI de MongoDB de staging. |
| V2 | Confirmar deploy automático para o branch de teste. | A Vercel lista um deployment de origem Git para `preview/d18-d19`; após este envio, conferir o novo SHA e estado. Não usar o workflow de deploy da `main`, que publica no projeto de produção configurado no GitHub Actions. | Push no branch de teste atualiza apenas o projeto `dataproof-preview-fork`; confirmar READY e abrir a URL. | Push do commit de documentação e integração Git do projeto de teste. |
| INT-D | Fechar autenticação retomável e validação C7 no candidato. | O candidato `preview/d18-d19` contém P45 e D18/D19/D23. Ainda falta preservar `returnTo` ao entrar/criar conta, abrir o `.seb` na tentativa certa e validar o hash C7 no servidor real. | Login/cadastro volta às instruções da mesma tentativa; navegador comum/hash adulterado recebe 403 e SEB com chave de teste recebe sucesso. | Correções de código e E2E no app real. |
| D18 | Variáveis de assinatura não configuradas na Vercel da equipe. | Gerar uma chave para a URL pública nova com `npm run credential:keygen -- https://<url-nova>`; configurar `CREDENTIAL_BASE_URL`, `CREDENTIAL_ISSUER_NAME` e `CREDENTIAL_SIGNING_KEY_JSON`; emitir uma credencial de teste em HTTPS e ler o QR em outro navegador. | Emissão assinada disponível na URL nova e verificação pública válida. | V1 e acesso ao projeto Vercel. |
| D23 | Remetente de e-mail ainda não verificado no Resend. | Verificar um domínio no Resend e configurar `RESEND_API_KEY` e `EMAIL_FROM` na Vercel da equipe. Fazer envio para uma caixa controlada. | E-mail de certificado recebido com link de verificação da URL nova. | Acesso ao DNS do domínio, Resend e Vercel. |

**Estado Vercel conferido:** o projeto `dataproof-preview-fork` tem um deployment READY ligado ao branch `preview/d18-d19` e ao commit D18/D19/D23. O deployment é do tipo `production` dentro desse projeto de teste separado, cuja proteção SSO está ativa; ele não aponta o domínio oficial do DataProof. Ainda não confirmei `/api/health`, a conexão com staging nem as variáveis de ambiente. O deployment do projeto chamado `dataproof-preview` está com erro e não é o alvo deste envio.

O domínio oficial continua separado do projeto de teste. Não ligue o app de teste ao Mongo de produção. **Não reutilize a chave de assinatura antiga:** gere uma para a origem HTTPS do projeto que será usada nos testes. O estado de conexão e os segredos da Vercel ainda precisam ser confirmados sem expor valores.

## Validações em produção ou máquina real

| ID | Falta | Próximo passo | Critério de conclusão | Depende de |
|---|---|---|---|---|
| D22 | Confirmar os artefatos do certificado no endereço público definitivo da equipe. | Baixar PDF e PNG do QR, validar leitura do QR e conferir o atalho do LinkedIn para a mesma credencial. | Evidência de PDF, QR e link corretos na URL nova. | D18 e URL nova no ar. |
| D19 | Validar na produção da equipe a revogação e a lista pública de status; o código já está implementado. | Revogar uma credencial de teste com motivo e conferir histórico e estado em `/status/dataproof`; testar credenciais de antes e depois de uma rotação de chave. | Credencial revogada aparece como revogada na lista e credenciais válidas continuam verificáveis. | D18 configurada e acesso administrativo ao Mongo/ambiente novo. |
| B21 / INT3 | Entrevista ainda precisa de validação com voz humana em microfone físico e HTTPS. | Completar uma prova em HTTPS, permitir o microfone e responder em voz alta; conferir transcrição, resposta seguinte da IA e resultado persistido. | Jornada completa validada com voz humana em máquina real. | Pessoa disponível, microfone, provedor real configurado e ambiente HTTPS. |
| C10 | Detecção de segunda tela está implementada, mas não validada em navegador com monitor externo. | Repetir a prova com uma tela e conectar a segunda durante a tentativa; repetir iniciando com duas telas. | Eventos registrados nos dois cenários, com navegador e resultados anotados. | Computador com monitor externo e navegador compatível. |

## Decisão de produto

| ID | Questão | Próximo passo | Estado até decidir |
|---|---|---|---|
| INT6 | Permitir ou não que a pessoa complemente uma prova enviada sem material citável. | Definir a regra de produto e então atualizar fluxo, testes e documentação conforme a decisão. | A avaliação permanece pendente quando falta material. |

## Já confirmadas pelo usuário

- **A9e:** bancos privados carregados e três trilhas validadas pelo usuário.
- **I1:** troca de aba e desclassificação validadas em máquina real pelo usuário.
- **D19 no código:** lista Bitstring Status List v1.0 e atualização de revogação implementadas; falta apenas a validação pública indicada acima.

## Ordem sugerida

1. Confirmar acesso SSO, `/api/health` e banco MongoDB de staging no projeto `dataproof-preview-fork`.
2. Corrigir retorno de login/cadastro para a tentativa; implementar e testar C7 no servidor.
3. Enviar este commit somente ao branch `preview/d18-d19` e confirmar o deployment READY no projeto de teste.
4. Gerar a chave de credencial para a URL de teste e validar D18; depois D19 e D22.
5. Verificar domínio no Resend, configurar D23 e confirmar recebimento de e-mail.
6. Fazer a validação humana de B21/INT3 e testar C10 quando houver monitor externo.
7. Registrar a decisão de produto de INT6.
