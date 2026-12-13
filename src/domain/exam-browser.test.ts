import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DATAPROOF_EXAM_DOWNLOAD_URL,
  OFFICIAL_SEB_DOWNLOAD_URL,
  dataproofLaunchUrl,
  examQuitUrl,
  isExamBrowserUserAgent,
  sebLaunchUrl,
} from './exam-browser';

describe('integração de URLs e detecção do DataProof Exam / Plano B', () => {
  it('monta o link dataproof://prova/<id>/desafio para IDs válidos', () => {
    expect(dataproofLaunchUrl('6759a0f12b3c4d5e6f708192')).toBe(
      'dataproof://prova/6759a0f12b3c4d5e6f708192/desafio',
    );
    expect(dataproofLaunchUrl('demo_01-teste')).toBe('dataproof://prova/demo_01-teste/desafio');
  });

  it('recusa IDs vazios ou com tentativa de injeção de caminho/query no protocolo dataproof://', () => {
    expect(() => dataproofLaunchUrl('')).toThrow(/Identificador de tentativa inválido/);
    expect(() => dataproofLaunchUrl('../outro')).toThrow(/Identificador de tentativa inválido/);
    expect(() => dataproofLaunchUrl('abc?url=https://evil.test')).toThrow(/Identificador de tentativa inválido/);
    expect(() => dataproofLaunchUrl('a'.repeat(129))).toThrow(/Identificador de tentativa inválido/);
  });

  it('monta o link seb:// em HTTP e sebs:// em HTTPS para o Plano B', () => {
    expect(sebLaunchUrl('http://localhost:3000')).toBe('seb://localhost:3000/dataproof.seb');
    expect(sebLaunchUrl('http://127.0.0.1:3100/qualquer')).toBe('seb://127.0.0.1:3100/dataproof.seb');
    expect(sebLaunchUrl('https://demo.dataproof.app')).toBe('sebs://demo.dataproof.app/dataproof.seb');
  });

  it('constrói QuitUrl = {origem}/sair-prova alinhado ao executável', () => {
    expect(examQuitUrl('http://localhost:3000/tentativas/123')).toBe('http://localhost:3000/sair-prova');
    expect(examQuitUrl('https://demo.dataproof.app')).toBe('https://demo.dataproof.app/sair-prova');
  });

  it('rejeita esquemas inseguros, URLs malformadas ou credenciais embutidas na origem', () => {
    expect(() => sebLaunchUrl('not-a-valid-url')).toThrow(/Origem HTTP inválida/);
    expect(() => sebLaunchUrl('javascript:alert(1)')).toThrow(/Esquema não permitido/);
    expect(() => examQuitUrl('ftp://arquivos.exemplo.com')).toThrow(/Esquema não permitido/);
    expect(() => sebLaunchUrl('https://user:pass@demo.dataproof.app')).toThrow(/Credenciais embutidas/);
    expect(() => examQuitUrl('https://:pass@demo.dataproof.app')).toThrow(/Credenciais embutidas/);
  });

  it('detecta User-Agent do DataProof Exam e do SEB oficial apenas pela assinatura SEB/', () => {
    expect(
      isExamBrowserUserAgent(
        'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 SEB/3.10.0',
      ),
    ).toBe(true);
    expect(
      isExamBrowserUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      ),
    ).toBe(false);
    expect(isExamBrowserUserAgent(null)).toBe(false);
    expect(isExamBrowserUserAgent(undefined)).toBe(false);
  });

  it('expõe links oficiais de download', () => {
    expect(OFFICIAL_SEB_DOWNLOAD_URL).toBe('https://safeexambrowser.org/download_en.html');
    expect(DEFAULT_DATAPROOF_EXAM_DOWNLOAD_URL).toMatch(/^https:\/\/github\.com\//);
  });
});
