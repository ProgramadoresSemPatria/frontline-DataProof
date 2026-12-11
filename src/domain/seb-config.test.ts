import { describe, expect, it } from 'vitest';
import {
  AI_OVERLAY_AND_ASSISTANT_EXECUTABLES,
  PROHIBITED_EXECUTABLE_NAMES,
  REMOTE_ACCESS_EXECUTABLES,
  VIRTUAL_CAMERA_AND_RECORDING_EXECUTABLES,
  buildSebConfig,
  calculateSebConfigKey,
} from './seb-config';

/** Chave canônica de desenvolvimento em `DataProofProtocol.DEFAULT_DEV_CONFIGURATION_KEY` e `config/dataproof-plano-b-local.seb`. */
const EXPECTED_LOCAL_DEV_CONFIG_KEY = '27dfe4a1ae5787845878e0c53e76d46ab61dc07661c22b96cc2a2b157f7f04a3';

describe('arquivo .seb do Plano B (alinhado à E4/E5)', () => {
  it('mantém paridade exata de ConfigurationKey com o DataProof Exam local e os 73 processos da E5', () => {
    expect(REMOTE_ACCESS_EXECUTABLES).toHaveLength(27);
    expect(VIRTUAL_CAMERA_AND_RECORDING_EXECUTABLES).toHaveLength(18);
    expect(AI_OVERLAY_AND_ASSISTANT_EXECUTABLES).toHaveLength(28);
    expect(PROHIBITED_EXECUTABLE_NAMES).toHaveLength(73);
    expect(new Set(PROHIBITED_EXECUTABLE_NAMES.map(n => n.toLowerCase())).size).toBe(73);

    expect(calculateSebConfigKey({ siteUrl: 'http://localhost:3000/' })).toBe(EXPECTED_LOCAL_DEV_CONFIG_KEY);
  });

  it('configura startURL, quitURL=/sair-prova, envio de chave, câmera/mic e lista de processos proibidos', () => {
    const xml = buildSebConfig({ siteUrl: 'https://prova.dataproof.test' });

    expect(xml).toContain('<key>startURL</key>\n  <string>https://prova.dataproof.test/</string>');
    expect(xml).toContain('<key>quitURL</key>\n  <string>https://prova.dataproof.test/sair-prova</string>');
    expect(xml).toContain('<key>sendBrowserExamKey</key>\n  <true />');
    expect(xml).toContain('<key>allowVideoCapture</key>\n  <true />');
    expect(xml).toContain('<key>allowAudioCapture</key>\n  <true />');
    expect(xml).toContain('<key>enablePrintScreen</key>\n  <false />');
    expect(xml).toContain('<string>https://.prova.dataproof.test:443</string>');

    for (const exe of ['AnyDesk.exe', 'obs64.exe', 'Cluely.exe', 'Claude.exe', 'Wispr Flow.exe']) {
      expect(xml).toContain(`<string>${exe}</string>`);
    }
  });

  it('armazena apenas o hash SHA-256 da senha de saída e suporta rotação com examKeySalt', () => {
    const baseKey = calculateSebConfigKey({ siteUrl: 'https://prova.dataproof.test' });
    const withPasswordXml = buildSebConfig({
      siteUrl: 'https://prova.dataproof.test',
      quitPassword: 'segredo-de-teste-demo',
    });

    expect(withPasswordXml).toContain('<key>hashedQuitPassword</key>');
    expect(withPasswordXml).not.toContain('segredo-de-teste-demo');

    const saltBase64 = Buffer.alloc(32, 7).toString('base64');
    const rotatedXml = buildSebConfig({
      siteUrl: 'https://prova.dataproof.test',
      examKeySaltBase64: saltBase64,
    });
    const rotatedKey = calculateSebConfigKey({
      siteUrl: 'https://prova.dataproof.test',
      examKeySaltBase64: saltBase64,
    });

    expect(rotatedXml).toContain(`<key>examKeySalt</key>\n  <data>${saltBase64}</data>`);
    expect(rotatedKey).toMatch(/^[0-9a-f]{64}$/);
    expect(rotatedKey).not.toBe(baseKey);
  });
});
