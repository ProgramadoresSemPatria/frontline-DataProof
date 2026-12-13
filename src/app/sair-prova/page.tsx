import Link from 'next/link';
import { headers } from 'next/headers';
import { Header } from '@/components/Header';
import { Icon } from '@/components/landing/Icons';
import { EXAM_QUIT_PATH, isExamBrowserUserAgent } from '@/domain/exam-browser';
import '@/styles/paginas-simples.css';

export const dynamic = 'force-dynamic';

/**
 * Rota pública de encerramento limpo (`QuitUrl = {origem}/sair-prova`).
 * No DataProof Exam e no SEB oficial, a navegação HTTP completa para `/sair-prova`
 * é interceptada por `RequestHandler.OnBeforeBrowse`, encerrando o modo kiosk e
 * restaurando a área de trabalho do sistema operacional.
 */
export default async function SairProva() {
  const requestHeaders = await headers();
  const insideExamBrowser = isExamBrowserUserAgent(requestHeaders.get('user-agent'));

  return (
    <>
      <Header />
      <main className="au-page au-center">
        <span className="au-seal">
          <Icon name="monitor" className="ic" />
        </span>
        <h1>Encerrar sessão de prova</h1>
        <section className="card au-exit" aria-label="Encerramento do aplicativo de prova">
          <h3>
            {insideExamBrowser
              ? 'Confirme o encerramento do DataProof Exam'
              : 'Sessão de prova finalizada'}
          </h3>
          <p className="small muted">
            {insideExamBrowser
              ? 'Clique em Fechar DataProof Exam abaixo e confirme na caixa de diálogo do aplicativo para sair do modo kiosk e restaurar sua área de trabalho.'
              : 'No DataProof Exam (ou Safe Exam Browser do Plano B), esta rota aciona automaticamente o encerramento seguro do modo kiosk. No navegador comum, você pode voltar normalmente às suas trilhas.'}
          </p>
          <div className="row au-actions">
            {/* Link HTTP nativo (<a>) sem roteamento RSC para acionar OnBeforeBrowse -> IsQuitUrl no CefSharp. */}
            <a className="btn" href={EXAM_QUIT_PATH}>
              Fechar DataProof Exam
            </a>
            <Link className="btn ghost" href="/trilhas">
              Voltar às trilhas
            </Link>
            <Link className="btn ghost" href="/">
              Página inicial
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}
