import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { MongoClient, ObjectId } from 'mongodb';
// @ts-expect-error A biblioteca não publica tipos TypeScript.
import * as Ed25519Multikey from '@digitalbazaar/ed25519-multikey';
// @ts-expect-error A biblioteca não publica tipos TypeScript.
import { DataIntegrityProof } from '@digitalbazaar/data-integrity';
// @ts-expect-error A biblioteca não publica tipos TypeScript.
import { cryptosuite } from '@digitalbazaar/eddsa-rdfc-2022-cryptosuite';
// @ts-expect-error A biblioteca não publica tipos TypeScript.
import jsigs from 'jsonld-signatures';
// @ts-expect-error A biblioteca não publica tipos TypeScript.
import obContext from '@digitalcredentials/open-badges-context';
// @ts-expect-error A biblioteca não publica tipos TypeScript.
import * as vcContext from '@digitalbazaar/credentials-context';
// @ts-expect-error A biblioteca não publica tipos TypeScript.
import diContext from '@digitalbazaar/data-integrity-context';
// @ts-expect-error A biblioteca não publica tipos TypeScript.
import multikeyContext from '@digitalbazaar/multikey-context';
import { buildBadge } from '../src/domain/credential';

const origin = 'https://example.test';
const issuer = `${origin}/issuers/dataproof`;
const contexts = new Map<string, unknown>([
  ...obContext.contexts, ...vcContext.contexts, ...diContext.contexts, ...multikeyContext.contexts,
]);

async function signedRecord(status: 'active' | 'revoked') {
  const _id = new ObjectId();
  const keyPair = await Ed25519Multikey.generate({ controller: issuer });
  const publicKey = await keyPair.export({ publicKey: true, includeContext: true });
  const documents = new Map(contexts);
  documents.set(publicKey.id, publicKey);
  documents.set(issuer, { '@context': ['https://www.w3.org/ns/did/v1', 'https://w3id.org/security/multikey/v1'],
    id: issuer, assertionMethod: [publicKey] });
  const badge = buildBadge({ id: `${origin}/credentials/${_id}`, issuerId: issuer, issuerName: 'DataProof',
    subjectId: 'urn:uuid:11111111-1111-4111-8111-111111111111',
    achievementId: `${origin}/achievements/data-engineer`, achievementName: 'Data Engineer',
    description: 'Certificação prática', criteria: 'Prova aprovada', validFrom: '2026-01-01T00:00:00Z' });
  const credential = await jsigs.sign(badge, {
    suite: new DataIntegrityProof({ signer: keyPair.signer(), cryptosuite }),
    purpose: new jsigs.purposes.AssertionProofPurpose(),
    documentLoader: async (url: string) => {
      const document = documents.get(url);
      if (!document) throw new Error(`Documento desconhecido: ${url}`);
      return { contextUrl: null, documentUrl: url, document };
    },
  });
  return { _id, attemptId: new ObjectId(), userId: new ObjectId(), credential, publicKey,
    policyVersion: 'e2e', status, createdAt: new Date() };
}

test('verificador público informa credencial inexistente sem expor dados', async ({ page }) => {
  await page.goto('/verify/000000000000000000000000');
  await expect(page.getByRole('heading', { name: 'Verificação de certificado' })).toBeVisible();
  await expect(page.getByTestId('credential-status')).toHaveText('Credencial não encontrada');
  await expect(page.getByText('Confira o endereço informado.')).toBeVisible();
  await expect(page.getByRole('img', { name: /QR code/ })).toHaveCount(0);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-verificacao-inexistente.png`, fullPage: true });
});

test('mostra estados assinado, revogado e adulterado com QR só para os íntegros', async ({ page }) => {
  const client = await new MongoClient(process.env.MONGODB_URI!).connect();
  const collection = client.db(process.env.MONGODB_DB!).collection('credentials');
  const valid = await signedRecord('active');
  const revoked = await signedRecord('revoked');
  const altered = await signedRecord('active');
  altered.credential.credentialSubject.achievement.name = 'Trilha adulterada';
  try {
    await collection.insertMany([valid, revoked, altered]);
    for (const [record, label, hasQr] of [
      [valid, 'Credencial válida', true], [revoked, 'Credencial revogada', true], [altered, 'Credencial inválida', false],
    ] as const) {
      await page.goto(`/verify/${record._id}`);
      await expect(page.getByTestId('credential-status')).toHaveText(label);
      await expect(page.getByRole('img', { name: /QR code/ })).toHaveCount(hasQr ? 1 : 0);
      if (hasQr) {
        const qrLink = page.getByRole('link', { name: 'Baixar QR em PNG' });
        await expect(qrLink).toHaveAttribute('download', `dataproof-qr-${record._id}.png`);
        const [download] = await Promise.all([page.waitForEvent('download'), qrLink.click()]);
        expect(download.suggestedFilename()).toBe(`dataproof-qr-${record._id}.png`);
        const png = await readFile(await download.path());
        expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
        await expect(page.getByRole('button', { name: 'Imprimir ou salvar em PDF' })).toBeVisible();
        if (label === 'Credencial válida') {
          const linkedin = new URL(await page.getByRole('link', { name: 'Adicionar ao LinkedIn' }).getAttribute('href') ?? '');
          expect(linkedin.searchParams.get('certUrl')).toBe(`${origin}/verify/${record._id}`);
          expect(linkedin.searchParams.get('certId')).toBe(String(record._id));
          await page.evaluate(() => { window.print = () => document.documentElement.setAttribute('data-print-called', 'true'); });
          await page.getByRole('button', { name: 'Imprimir ou salvar em PDF' }).click();
          await expect(page.locator('html')).toHaveAttribute('data-print-called', 'true');
          await page.emulateMedia({ media: 'print' });
          await expect(page.getByRole('button', { name: 'Imprimir ou salvar em PDF' })).toBeHidden();
          const pdf = await page.pdf({ path: `e2e/screenshots/${test.info().project.name}-certificado.pdf`,
            printBackground: true, preferCSSPageSize: true });
          const pdfText = pdf.toString('latin1');
          expect(pdfText.startsWith('%PDF-')).toBe(true);
          expect(pdfText).toMatch(/\/MediaBox\s*\[0\s+0\s+84[01]\.[0-9]+\s+59[45]\.[0-9]+\]/);
          expect(pdfText.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
          await page.emulateMedia({ media: 'screen' });
        } else await expect(page.getByRole('link', { name: 'Adicionar ao LinkedIn' })).toHaveCount(0);
      } else {
        await expect(page.getByRole('link', { name: 'Baixar QR em PNG' })).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Imprimir ou salvar em PDF' })).toHaveCount(0);
      }
      await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-verificacao-${label.split(' ')[1].toLowerCase()}.png`, fullPage: true });
    }
  } finally {
    await collection.deleteMany({ _id: { $in: [valid._id, revoked._id, altered._id] } });
    await client.close();
  }
});
