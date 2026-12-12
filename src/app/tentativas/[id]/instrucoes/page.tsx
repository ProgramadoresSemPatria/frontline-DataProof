import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { STATE_LABEL } from '@/domain/attempt';
import {
  DEFAULT_DATAPROOF_EXAM_DOWNLOAD_URL,
  EXAM_QUIT_PATH,
  OFFICIAL_SEB_DOWNLOAD_URL,
  SEB_CONFIG_PATH,
  dataproofLaunchUrl,
  isExamBrowserUserAgent,
  sebLaunchUrl,
} from '@/domain/exam-browser';
import { PROHIBITED_EXECUTABLE_NAMES } from '@/domain/seb-config';
import { getTrack } from '@/domain/tracks';
import { env } from '@/server/env';
import { NotFoundError, getOwnAttempt } from '@/server/learning';
import { publicOrigin } from '@/server/public-url';
import { requireUser } from '@/server/session';

export const dynamic = 'force-dynamic';

const RULES = [
  'A prova roda em tela cheia e modo kiosk, sem trocar de programa, aba ou janela. Tentativas de sair ficam registradas.',
  'Câmera e microfone permanecem ativos durante a sessão; mantenha apenas você no ambiente, sem celular ou material externo.',
  `Feche antes de abrir o aplicativo: acesso remoto (AnyDesk, TeamViewer, RustDesk), câmeras virtuais/gravadores (OBS, ManyCam, ShareX) e assistentes de IA (${PROHIBITED_EXECUTABLE_NAMES.length} processos monitorados).`,
  'Use apenas 1 monitor ativo (Win+P → Somente tela do computador) e conexão estável. O tempo continua correndo se recarregar.',
] as const;

export default async function Instrucoes({ params }: PageProps<'/tentativas/[id]/instrucoes'>) {
  const { id } = await params;
  const session = await requireUser();
  const attempt = await getOwnAttempt(session, id).catch(error => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const track = getTrack(attempt.trackId);
  if (!track) notFound();

  const requestHeaders = await headers();
  const origin = publicOrigin(requestHeaders, 'http://localhost:3000');
  // Informativo: identifica o User-Agent do app. A validação criptográfica do header (C7) ainda não está implementada no servidor.
  const insideExamBrowser = isExamBrowserUserAgent(requestHeaders.get('user-agent'));
  const attemptOpen = attempt.state === 'in_progress';
  const downloadUrl = env().DATAPROOF_EXAM_DOWNLOAD_URL ?? DEFAULT_DATAPROOF_EXAM_DOWNLOAD_URL;
  const launchUrl = dataproofLaunchUrl(id);
  const planBLaunchUrl = sebLaunchUrl(origin);
  const examUrl = `/tentativas/${id}/desafio`;

  return (
    <>
      <Header />
      <main>
        <p className="small">
          <Link href={`/tentativas/${id}`}>← Voltar à trilha</Link>
        </p>
        <div className="spread">
          <div>
            <h1>Antes de começar a prova</h1>
            <p className="muted small">
              Perfil: <b>{track.title}</b> · Trilha versão {track.version}
            </p>
          </div>
          <span className="tag">{STATE_LABEL[attempt.state]}</span>
        </div>

        <section className="card" aria-label="Regras da prova">
          <h3>Regras obrigatórias</h3>
          <ul className="small">
            {RULES.map(rule => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </section>

        {!attemptOpen ? (
          <section className="card" aria-label="Tentativa encerrada">
            <h3>Esta tentativa não está mais aberta</h3>
            <p className="small muted">
              Ela já foi enviada ou encerrada, então o aplicativo de prova não abre uma nova sessão. Use o link abaixo para revisar o conteúdo.
            </p>
            <a className="btn ghost" href={examUrl}>
              Ver desafio
            </a>
          </section>
        ) : insideExamBrowser ? (
          <section className="card" aria-label="Iniciar no aplicativo de prova">
            <h3>Ambiente DataProof Exam detectado</h3>
            <p className="small muted">
              Seu navegador de exame está ativo. Ao iniciar, permaneça na tela da prova até concluir o envio final.
            </p>
            <div className="row">
              {/* Carga HTTP completa (<a>) para enviar o header do app; hoje ele não é validado no servidor. */}
              <a className="btn" href={examUrl}>
                Iniciar prova
              </a>
              <a className="btn ghost" href={EXAM_QUIT_PATH}>
                Encerrar aplicativo de prova
              </a>
            </div>
          </section>
        ) : (
          <>
            <section className="card" aria-label="Abrir no DataProof Exam">
              <div className="spread">
                <h3>1. Abrir no DataProof Exam (recomendado)</h3>
                <span className="tag ok">Windows x64</span>
              </div>
              <p className="small muted">
                O aplicativo oficial <b>DataProof Exam</b> trava a estação de trabalho em modo kiosk isolado, valida programas proibidos no início e abre diretamente o desafio desta tentativa.
              </p>
              <div className="row" style={{ margin: '12px 0' }}>
                <a className="btn" href={launchUrl}>
                  Abrir no DataProof Exam
                </a>
                <a className="btn ghost" href={downloadUrl} target="_blank" rel="noreferrer">
                  Baixar DataProof Exam
                </a>
                <a className="small" href="#guia-instalacao">
                  Guia de instalação
                </a>
              </div>
              <p className="small muted">
                Ao abrir pelo botão acima, faça login na sua conta dentro do DataProof Exam (a sessão começa limpa por segurança) e confirme o início da prova.
              </p>
              <p className="small muted" style={{ marginBottom: 0 }}>
                Já está no ambiente autorizado ou em modo de verificação local?{' '}
                <a href={examUrl}>Iniciar prova</a>
              </p>
            </section>

            <section className="card" id="guia-instalacao" aria-label="Guia de instalação do DataProof Exam">
              <h3>Guia rápido de instalação (Windows 10/11 x64)</h3>
              <ol className="small" style={{ margin: '8px 0 0', paddingLeft: 20 }}>
                <li>
                  Baixe e extraia o pacote <code>DataProofExam-Release-x64.zip</code> em uma pasta local.
                </li>
                <li>
                  No PowerShell, execute{' '}
                  <code>.\scripts\Deploy-DataProofDemo.ps1 -TargetDir &quot;C:\DataProofExam&quot; -UnblockFiles</code>{' '}
                  para instalar os binários e registrar o protocolo <code>dataproof://</code>.
                </li>
                <li>
                  Desconecte monitores extras (<code>Win+P</code> → <b>Somente tela do computador</b>) e feche aplicativos de acesso remoto, captura/câmera virtual ou IA.
                </li>
                <li>
                  Se o Windows SmartScreen exibir aviso de editor na primeira execução, clique em{' '}
                  <b>Mais informações</b> → <b>Executar assim mesmo</b>.
                </li>
              </ol>
            </section>

            <section className="card" aria-label="Plano B com Safe Exam Browser oficial">
              <div className="spread">
                <h3>2. Contingência (Plano B) — Safe Exam Browser oficial</h3>
                <span className="tag warn">Fallback compatível</span>
              </div>
              <p className="small muted">
                Caso sua máquina bloqueie executáveis sem assinatura comercial ou utilize macOS, use o{' '}
                <b>Safe Exam Browser oficial</b> com o arquivo de configuração da DataProof (mesma política de segurança, saída limpa em <code>{EXAM_QUIT_PATH}</code> e lista de {PROHIBITED_EXECUTABLE_NAMES.length} processos proibidos).
              </p>
              <div className="row" style={{ marginTop: 10 }}>
                <a className="btn ghost" href={planBLaunchUrl}>
                  Abrir no Safe Exam Browser (Plano B)
                </a>
                <a className="btn ghost" href={SEB_CONFIG_PATH}>
                  Baixar configuração dataproof.seb
                </a>
                <a className="small" href={OFFICIAL_SEB_DOWNLOAD_URL} target="_blank" rel="noreferrer">
                  Instalar Safe Exam Browser oficial
                </a>
              </div>
            </section>
          </>
        )}
      </main>
    </>
  );
}
