# Envio do certificado por e-mail (Resend)

O módulo `src/server/email.ts` envia o certificado para o e-mail do candidato. A emissão da credencial chama `sendCertificateEmail` logo depois de persistir a credencial; se o e-mail não estiver configurado ou o provedor falhar, a emissão continua e o erro não é propagado.

## Configuração

Variáveis necessárias em `.env.local` e na Vercel:

| Variável | Uso |
|---|---|
| `RESEND_API_KEY` | Chave da conta Resend. |
| `EMAIL_FROM` | Remetente verificado, por exemplo `DataProof <certificados@seudominio.com>`. |
| `CREDENTIAL_BASE_URL` | Origem HTTPS usada no link de verificação. |

Sem as três variáveis o envio fica desligado e `sendCertificateEmail` lança `Envio de e-mail não configurado.`. A emissão da credencial não depende do e-mail.

## Verificação de domínio

1. Criar a conta no Resend e gerar uma API key.
2. Cadastrar um domínio próprio e adicionar os registros DNS (SPF e DKIM) no provedor do domínio.
3. Aguardar a verificação no painel do Resend. Costuma levar de minutos a algumas horas, com limite prático de 24 h.
4. Definir `EMAIL_FROM` com um endereço desse domínio.

Sem domínio próprio, o endereço de teste `onboarding@resend.dev` só entrega para o e-mail dono da conta. Ele serve para demonstração, não para candidatos reais.

## Comportamento

- `certificateEmail` monta assunto, texto e HTML sem tocar em rede ou banco. O nome do candidato é escapado no HTML.
- A chamada fica em `notifyCertificateIssued` (`src/server/credential.ts`) e só ocorre na primeira emissão; credencial já existente não reenvia.
- `sendCertificateEmail` valida destinatário e identificador, envia para `https://api.resend.com/emails` e devolve o `id` do provedor.
- A chave de idempotência `dataproof-certificate-<id>-<email>` evita duplicatas em reenvios dentro da janela do Resend.
- Falha do provedor lança erro e não é tratada como sucesso. O chamador decide se mostra aviso e mantém a credencial já emitida.

## Prova

`npm run check` cobre o módulo com provedor simulado: link correto, escape de HTML, idempotência, configuração ausente, destinatário inválido e erro do provedor.

## Pendências para o envio real

- Verificar um domínio próprio no Resend e definir `EMAIL_FROM` com um endereço desse domínio. Teste com o remetente
  de demonstração `onboarding@resend.dev` foi recusado pelo provedor com HTTP 403, então ele só serve para a caixa dona
  da conta, não para candidatos.
- Depois do domínio, enviar para uma caixa controlada e conferir o link `/verify/<id>`.
