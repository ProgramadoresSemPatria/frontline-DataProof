import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { requireUser } from '@/server/session';
import { sebRequired } from '@/server/env';
import { publicOrigin } from '@/server/public-url';
import { NotFoundError, getOwnAttempt } from '@/server/learning';
import { sebLaunchUrl } from '@/domain/seb';

export const dynamic = 'force-dynamic';

const SEB_DOWNLOAD_URL = 'https://safeexambrowser.org/download_en.html';

const RULES = [
  'A prova roda em tela cheia, sem trocar de programa, aba ou janela. Tentativas de sair ficam registradas.',
  'Câmera e microfone ligados o tempo todo; só você no ambiente, sem celular ou material de consulta.',
  'Feche antes de começar: chat, acesso remoto, gravadores de tela e assistentes de IA.',
  'Use um único monitor e uma conexão estável. Se a conexão cair, volte pelo mesmo caminho: o tempo continua contando.',
];

export default async function Instrucoes({ params }: PageProps<'/tentativas/[id]/instrucoes'>) {
  const { id } = await params;
  const session = await requireUser();
  const attempt = await getOwnAttempt(session, id).catch(e => { if (e instanceof NotFoundError) notFound(); throw e; });
  if (attempt.trackId !== 'data-engineer') notFound();

  const requestHeaders = await headers();
  const origin = publicOrigin(requestHeaders, 'http://localhost');
  // Só muda o texto da tela; quem decide o acesso é o proxy (hash do SEB).
  const insideSeb = /\bSEB\//.test(requestHeaders.get('user-agent') ?? '');
  const examUrl = `/tentativas/${id}/desafio`;

  return (<><Header /><main>
    <p className="small"><Link href={`/tentativas/${id}`}>← Voltar à trilha</Link></p>
    <h1>Antes de começar a prova</h1>

    <section className="card" aria-label="Regras da prova">
      <h3>Regras</h3>
      <ul className="small">{RULES.map(rule => <li key={rule}>{rule}</li>)}</ul>
    </section>

    {sebRequired() && !insideSeb ? (
      <section className="card" aria-label="Preparar o Safe Exam Browser">
        <h3>A prova abre só no Safe Exam Browser</h3>
        <p className="small muted">É um navegador de prova gratuito que trava o computador enquanto você faz a prova. No navegador comum o acesso é bloqueado.</p>
        <ol>
          <li>
            <b>Instale o Safe Exam Browser</b> (Windows ou macOS).
            <p><a className="btn ghost" href={SEB_DOWNLOAD_URL} target="_blank" rel="noreferrer">Baixar o Safe Exam Browser</a></p>
          </li>
          <li>
            <b>Abra a prova nele.</b> O botão abre o Safe Exam Browser já com a configuração da DataProof.
            <p><a className="btn" href={sebLaunchUrl(origin)}>Abrir prova no Safe Exam Browser</a></p>
            <p className="small muted">Se o botão não abrir, <a href="/dataproof.seb">baixe o arquivo de configuração</a> e abra-o com dois cliques.</p>
          </li>
          <li><b>Dentro dele</b>, entre na sua conta, abra esta tentativa e clique em <b>Iniciar prova</b>.</li>
        </ol>
        <p className="small muted">Já está no Safe Exam Browser? <a href={examUrl}>Iniciar prova</a></p>
      </section>
    ) : (
      <section className="card" aria-label="Iniciar">
        <h3>{insideSeb ? 'Você está no Safe Exam Browser' : 'Tudo pronto'}</h3>
        <p className="small muted">Ao iniciar, fique na tela da prova até enviar.</p>
        {/* Link comum (carga completa): a entrada na prova precisa do hash do SEB sobre a URL exata. */}
        <a className="btn" href={examUrl}>Iniciar prova</a>
      </section>
    )}
  </main></>);
}
