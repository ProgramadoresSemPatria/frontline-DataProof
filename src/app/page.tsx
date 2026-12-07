import Link from 'next/link';
import { Header } from '@/components/Header';
import { TRACKS } from '@/domain/tracks';

export default function Home() {
  return (<>
    <Header />
    <main>
      <h1>Certificação com trabalho real</h1>
      <p className="muted">Escolha uma trilha, estude por blocos, faça os testes e entregue um desafio prático avaliado por testes reproduzíveis.</p>
      <div className="grid">
        {TRACKS.map(t => (
          <section key={t.id} className="card">
            <div className="spread"><h3>{t.title}</h3><span className={`tag ${t.status === 'available' ? 'ok' : ''}`}>{t.status === 'available' ? 'Disponível' : 'Em preparação'}</span></div>
            <p className="muted small">{t.summary}</p>
          </section>
        ))}
      </div>
      <p><Link className="btn" href="/cadastro">Começar</Link></p>
      <p className="notice small">Versão em desenvolvimento: a emissão de certificado ainda não está disponível e a política de notas é uma proposta.</p>
    </main>
  </>);
}
