# Frente D: perfil de credencial verificável

O perfil de credencial e as rotas de emissão, verificação, chave pública, lista de status e revogação estão implementados neste checkout. A emissão real ainda depende de variáveis válidas para cada origem HTTPS e de decisão aprovada, vinculada à tentativa, no servidor. A credencial **sintética** em [`e2e/fixtures/ob3-synthetic.json`](../e2e/fixtures/ob3-synthetic.json) passou nos 15 testes do [validador público da 1EdTech](https://vc.1ed.tech/), sem erros ou avisos em 2026-12-10. Isso valida o exemplo, não certifica o serviço nem representa emissão para um aluno.

## Formato e assinatura

- Emitir um `OpenBadgeCredential` JSON-LD com `@context` **nesta ordem**: `https://www.w3.org/ns/credentials/v2` e `https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json`.
- Incluir `id` único HTTPS, `type: ["VerifiableCredential", "OpenBadgeCredential"]`, `issuer` (`id`, `type: ["Profile"]`, `name`), `validFrom` UTC e `credentialSubject` (`id` opaco, `type: ["AchievementSubject"]`, `achievement` com `id`, `type: ["Achievement"]`, `name`, `description` e `criteria`). Não publicar e-mail, respostas, fotos ou código na credencial. O nome do emissor e a origem pública são valores de ambiente e devem estar definidos antes de habilitar emissão naquele ambiente.
- Assinar o JSON-LD com `DataIntegrityProof`, `cryptosuite: "eddsa-rdfc-2022"`, `proofPurpose: "assertionMethod"`, `verificationMethod` resolvível e `proofValue`. A chave pública deve ficar disponível por HTTPS; a privada fica fora do código e do MongoDB. Preservar chaves públicas antigas após rotação.
- Usar uma implementação de Data Integrity com canonização RDFC, por exemplo [`@digitalbazaar/eddsa-rdfc-2022-cryptosuite`](https://github.com/digitalbazaar/eddsa-rdfc-2022-cryptosuite), [`@digitalbazaar/data-integrity`](https://github.com/digitalbazaar/data-integrity) e [`@digitalbazaar/ed25519-multikey`](https://github.com/digitalbazaar/ed25519-multikey). **Não** chamar de prova Open Badges 3.0 uma assinatura Ed25519 feita diretamente sobre `JSON.stringify`: a serialização e a prova exigidas são diferentes.
- `credentialSchema` pode apontar para o [schema oficial](https://purl.imsglobal.org/spec/ob/v3p0/schema/json/ob_v3p0_achievementcredential_schema.json) com `type: "1EdTechJsonSchemaValidator2019"`; sua validação não substitui a verificação criptográfica.

## Como configurar a emissão

A emissão fica desligada até as três variáveis existirem e a chave pertencer ao emissor da origem configurada.

1. Gere uma chave para cada origem HTTPS que emitirá credenciais. Production e Preview devem usar configurações separadas quando tiverem domínios diferentes; a chave inclui a identidade do emissor e não pode ser reaproveitada em outra origem:

   ```bash
   npm run credential:keygen -- https://<origem-publica>
   ```

   O comando imprime `CREDENTIAL_BASE_URL`, `CREDENTIAL_ISSUER_NAME=DataProof` e `CREDENTIAL_SIGNING_KEY_JSON`.
   A chave privada está no JSON: não commite, não cole em chats e guarde um backup fora do repositório.
2. Cadastre `CREDENTIAL_BASE_URL`, `CREDENTIAL_ISSUER_NAME` e `CREDENTIAL_SIGNING_KEY_JSON` no ambiente correspondente da Vercel. Para Preview, gere/configure uma chave ligada à origem de Preview; não copie a chave de Production para outro domínio. No `.env.local`, use somente uma chave própria de desenvolvimento.
3. Confirme que a chave pública é servida em `<origem>/issuers/dataproof` e que uma credencial emitida abre em
   `<origem>/verify/<id>`.
4. Para o envio por e-mail do certificado, configure também `RESEND_API_KEY` e `EMAIL_FROM` (ver [email.md](email.md)).

`npm run credential:keygen` recusa origem HTTP, com caminho, parâmetros ou credenciais. A chave gerada para outra
origem é rejeitada na configuração: `controller` e `id` precisam casar com `<origem>/issuers/dataproof`.

## Revogação e verificação

`credentialStatus` é **opcional** no modelo (`[0..1]`). Para revogação interoperável, a emissão inclui um `BitstringStatusListEntry` com `statusPurpose: "revocation"`, índice reservado de forma atômica e a URL `<origem>/status/dataproof`. A lista é publicada como `BitstringStatusListCredential` (16 KiB de bits, GZIP + base64url multibase) assinada com a mesma chave do emissor, e é derivada do estado atual do banco: revogar acende o bit na próxima leitura, sem cache. A página `/verify/[id]` continua consultando o estado no banco em tempo real. Ainda falta validar a lista em produção e, se o edital exigir, rodar o procedimento oficial do W3C.

O verificador deve distinguir inexistente, assinatura inválida/adulterada, ainda não válida/expirada, revogada e válida; conferir a assinatura com a chave publicada, a estrutura, o emissor esperado e o status. Um QR contém apenas a URL HTTPS de verificação, nunca a chave privada nem respostas do aluno.

## Provas para fechar P17–P22

1. Validar a estrutura e a assinatura de uma credencial de exemplo na [suíte oficial de certificação Open Badges 3.0](https://certification.imsglobal.org/certification/verifiable-credentials/), ou registrar o impedimento de acesso. O teste local contra o próprio verificador não prova conformidade independente.
2. Conferir no DataProof: aprovada emite uma vez; reprocessar não duplica; não aprovada não emite; adulterar qualquer campo invalida a assinatura; revogar muda a resposta imediatamente; rotação mantém credenciais antigas verificáveis.
3. Testar a lista de status em `<origem>/status/dataproof` com o procedimento de [Bitstring Status List v1.0](https://www.w3.org/TR/vc-bitstring-status-list/).

Fontes: [Open Badges 3.0, modelo e serialização](https://www.imsglobal.org/spec/ob/v3p0/#data-models), [provas e verificação](https://www.imsglobal.org/spec/ob/v3p0/#proofs-signatures), [guia de conformidade 1EdTech](https://www.imsglobal.org/spec/ob/v3p0/cert/), [EdDSA Data Integrity do W3C](https://www.w3.org/TR/vc-di-eddsa/). No formato VC-JWT da especificação, RS256 é o mínimo requerido; a rota escolhida para Ed25519 aqui é a prova Data Integrity embutida.
