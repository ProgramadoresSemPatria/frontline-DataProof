import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/Header';
import { TRACKS } from '@/domain/tracks';
import { getAdminInsights } from '@/server/admin-insights';

export const dynamic = 'force-dynamic';

const trackName = (id: string) => TRACKS.find((track) => track.id === id)?.title ?? id;

export default async function IndicadoresAdmin() {
  if (process.env.ADMIN_INSIGHTS_ENABLED !== '1') notFound();
  const data = await getAdminInsights();
  const largest = Math.max(1, ...data.popularity.map((row) => row.candidates));
  return <>
    <Header />
    <main>
      <p><Link href="/admin">← Administração</Link></p>
      <h1>Indicadores das trilhas</h1>
      <p className="muted">Últimos 90 dias · {data.sampledAttempts} de {data.totalAttempts} tentativas mais recentes analisadas.
        {data.totalAttempts > data.sampledAttempts && ' A amostra está limitada a 500 tentativas.'}</p>
      <p className="muted">Resultados por critério usam apenas correções concluídas e são separados por versão do banco de questões.
        Questões sem resposta não entram na contagem de acertos e erros.</p>
      <section className="card" aria-label="Trilhas iniciadas">
        <h2>Trilhas iniciadas</h2>
        {data.popularity.map((row) => <div key={row.trackId}>
          <p><b>{trackName(row.trackId)}</b>: {row.candidates} candidatos únicos · {row.attempts} tentativas</p>
          <div aria-hidden="true" style={{ height: 12, background: '#e5e7eb', borderRadius: 6 }}>
            <div style={{ width: `${row.candidates / largest * 100}%`, height: '100%', background: '#2454d3', borderRadius: 6 }} />
          </div>
        </div>)}
      </section>
      <p>Provas com correção completa na amostra: <b>{data.correctedAttempts}</b>.</p>
      <section className="card" aria-label="Critérios com menor desempenho">
        <h2>Maiores dificuldades</h2>
        <CriterionTable rows={data.weakest} />
      </section>
      <section className="card" aria-label="Critérios com melhor desempenho">
        <h2>Maiores acertos</h2>
        <CriterionTable rows={data.strongest} />
      </section>
      <section className="card" aria-label="Resultados por candidato">
        <h2>Resultados por candidato</h2>
        <p className="muted">Acerto: alternativa correta ou pelo menos 80% do critério prático. Erro: alternativa incorreta ou menos de 50% do critério. Resultados intermediários não entram nessas duas colunas.</p>
        <p className="muted">Exibindo {data.displayedCandidates} de {data.totalCandidates} candidatos no período e amostra analisados. Cada candidato aparece uma vez por trilha; os resultados somam suas tentativas corrigidas.</p>
        {data.candidates.length ? <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Candidato</th><th>Trilha</th><th>Acertos</th><th>Erros</th><th>Maior acerto</th><th>Maior dificuldade</th><th>Itens avaliados</th></tr></thead>
          <tbody>{data.candidates.map((row, index) => <tr key={`${row.userId}-${row.trackId}-${index}`}>
            <td>{row.name}<br /><span className="muted small">{row.email}</span></td><td>{trackName(row.trackId)}</td>
            <td>{row.successes}</td><td>{row.errors}</td><td>{row.majorSuccess}</td><td>{row.majorError}</td><td>{row.assessed}</td>
          </tr>)}</tbody></table></div> : <p>Nenhuma correção concluída na amostra.</p>}
      </section>
    </main>
  </>;
}

function CriterionTable({ rows }: { rows: Awaited<ReturnType<typeof getAdminInsights>>['weakest'] }) {
  if (!rows.length) return <p>Sem correções suficientes.</p>;
  return <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Trilha</th><th>Critério</th><th>Média</th><th>Avaliações</th></tr></thead>
    <tbody>{rows.map((row, index) => <tr key={`${row.trackId}-${row.bankVersion}-${row.label}-${index}`}>
      <td>{trackName(row.trackId)}</td><td>{row.label}<br /><span className="muted small">Questão {row.questionId} · Banco {row.bankVersion}</span></td>
      <td>{row.averagePercent}%</td><td>{row.attempts}</td>
    </tr>)}</tbody></table></div>;
}
