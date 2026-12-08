/**
 * Gera o arquivo do Safe Exam Browser para a prova. Ver docs/seb.md.
 * Uso: SEB_SITE_URL=https://dominio [SEB_QUIT_PASSWORD=...] npm run seb:config
 * Saída: seb/dataproof.seb (fora do git).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildSebConfig } from '../src/domain/seb-config';

const { SEB_SITE_URL, SEB_QUIT_PASSWORD } = process.env;
if (!SEB_SITE_URL) {
  console.error('Defina SEB_SITE_URL com a URL pública do site (ex.: https://dataproof.exemplo.com).');
  process.exit(1);
}
mkdirSync('seb', { recursive: true });
writeFileSync('seb/dataproof.seb', buildSebConfig({ siteUrl: SEB_SITE_URL, quitPassword: SEB_QUIT_PASSWORD }));
console.log(`seb/dataproof.seb gerado para ${SEB_SITE_URL}${SEB_QUIT_PASSWORD ? ' com senha de saída' : ' sem senha de saída'}.`);
