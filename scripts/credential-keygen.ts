// @ts-expect-error Biblioteca ainda não publica tipos TypeScript.
import { generate } from '@digitalbazaar/ed25519-multikey';

/** Gera a chave Ed25519 do emissor já amarrada à origem HTTPS configurada. */
async function main() {
  const raw = (process.argv[2] ?? process.env.CREDENTIAL_BASE_URL ?? '').trim();
  if (!raw) {
    console.error('Uso: npm run credential:keygen -- https://seu-dominio');
    console.error('A origem precisa ser HTTPS, sem caminho: o emissor será <origem>/issuers/dataproof.');
    process.exit(1);
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    console.error('Origem inválida. Informe uma URL completa, como https://dataproof.vercel.app');
    process.exit(1);
  }

  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    console.error('A origem precisa ser HTTPS, sem caminho, parâmetros ou credenciais.');
    process.exit(1);
  }

  const issuer = `${url.origin}/issuers/dataproof`;
  const key = await generate({ controller: issuer });
  const exported = await key.export({ publicKey: true, secretKey: true });

  console.log('Variáveis para a Vercel (Environment Variables) e para o .env.local:');
  console.log(`CREDENTIAL_BASE_URL=${url.origin}`);
  console.log('CREDENTIAL_ISSUER_NAME=DataProof');
  console.log(`CREDENTIAL_SIGNING_KEY_JSON=${JSON.stringify(exported)}`);
  console.error('');
  console.error('A chave privada está dentro de CREDENTIAL_SIGNING_KEY_JSON.');
  console.error('Não commite, não cole em chats e guarde um backup: trocar a chave invalida novas assinaturas do emissor.');
}

void main();
