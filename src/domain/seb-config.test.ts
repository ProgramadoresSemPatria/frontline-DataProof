import { describe, expect, it } from 'vitest';
import { buildSebConfig } from './seb-config';

describe('arquivo .seb', () => {
  const xml = buildSebConfig({ siteUrl: 'https://prova.dataproof.test' });

  it('abre o login do site e envia a chave em cada requisição', () => {
    expect(xml).toContain('<key>startURL</key>\n  <string>https://prova.dataproof.test/entrar</string>');
    expect(xml).toContain('<key>sendBrowserExamKey</key>\n  <true/>');
  });

  it('libera só o domínio da prova, câmera e microfone', () => {
    expect(xml).toContain('<string>prova.dataproof.test/*</string>');
    expect(xml).toContain('<key>allowVideoCapture</key>\n  <true/>');
    expect(xml).toContain('<key>enablePrintScreen</key>\n  <false/>');
  });

  it('guarda só o hash da senha de saída', () => {
    const withPassword = buildSebConfig({ siteUrl: 'https://prova.dataproof.test', quitPassword: 'segredo-de-teste' });
    expect(withPassword).toContain('<key>hashedQuitPassword</key>');
    expect(withPassword).not.toContain('segredo-de-teste');
    expect(xml).not.toContain('hashedQuitPassword');
  });
});
