import { generate } from '@digitalbazaar/ed25519-multikey';

const key = await generate({ controller: 'https://example.test/issuers/dataproof' });
process.env.CREDENTIAL_ISSUER_NAME = 'DataProof E2E';
process.env.CREDENTIAL_SIGNING_KEY_JSON = JSON.stringify(await key.export({ publicKey: true, secretKey: true }));
