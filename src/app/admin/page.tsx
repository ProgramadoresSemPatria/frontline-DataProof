import Link from 'next/link';
import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { TRACKS } from '@/domain/tracks';
import { STATE_LABEL } from '@/domain/attempt';
import { col, db } from '@/server/db';
import { requireAdmin } from '@/server/session';
import { addVideo, setVideoStatus } from '@/app/video-actions';

export const dynamic = 'force-dynamic';

export default async function Admin() {
  await requireAdmin();
  const d = await db();
  const [videos, attempts] = await Promise.all([
    col.videos(d).find().sort({ trackId: 1, blockId: 1, createdAt: 1 }).toArray(),
    col.attempts(d).find().sort({ createdAt: -1 }).limit(50).toArray(),
  ]);
  return (
    <>
      <Header />
      <main>
        <h1>Administração</h1>
        <p><Link href="/admin/integridade">Integridade das provas →</Link></p>
        <p><Link href="/admin/contestacoes">Contestações para revisão →</Link></p>
        <p><Link href="/admin/credenciais">Credenciais emitidas →</Link></p>
        <h2>Cadastrar vídeo</h2>
        <p className="muted small">Cadastre só vídeos conferidos. O aluno marca como assistido; isso não vale pontos.</p>
      <ActionForm action={addVideo} submit="Cadastrar vídeo">
        <label>
          Trilha e bloco
          <select name="block" required>
            {TRACKS.map((track) => (
              <optgroup key={track.id} label={track.title}>
                {track.blocks.map((block) => (
                  <option key={block.id} value={`${track.id}:${block.id}`}>
                    {block.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label>
          Título
          <input name="title" required />
        </label>
        <label>
          Link do YouTube
          <input name="url" type="url" placeholder="https://www.youtube.com/watch?v=…" required />
        </label>
      </ActionForm>
        <h2>Vídeos ({videos.length})</h2>
      {videos.length === 0 ? (
        <p className="muted">Nenhum vídeo cadastrado.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Trilha / bloco</th>
              <th>Título</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {videos.map((video) => (
              <tr key={video._id.toHexString()}>
                <td className="small">{video.trackId} / {video.blockId}</td>
                <td>
                  <a href={`https://www.youtube.com/watch?v=${video.youtubeId}`} target="_blank" rel="noreferrer">
                    {video.title}
                  </a>
                </td>
                <td>
                  <span className={`tag ${video.status === 'active' ? 'ok' : 'bad'}`}>
                    {video.status === 'active' ? 'Ativo' : 'Indisponível'}
                  </span>
                </td>
                <td>
                  <form action={setVideoStatus}>
                    <input type="hidden" name="videoId" value={video._id.toHexString()} />
                    <input
                      type="hidden"
                      name="status"
                      value={video.status === 'active' ? 'unavailable' : 'active'}
                    />
                    <button className="ghost">
                      {video.status === 'active' ? 'Marcar indisponível' : 'Reativar'}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
        <h2>Tentativas recentes</h2>
      {attempts.length === 0 ? (
        <p className="muted">Nenhuma tentativa.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Trilha</th>
              <th>Estado</th>
              <th>Criada</th>
            </tr>
          </thead>
          <tbody>
            {attempts.map((attempt) => (
              <tr key={attempt._id.toHexString()}>
                <td>{TRACKS.find((track) => track.id === attempt.trackId)?.title}</td>
                <td>{STATE_LABEL[attempt.state]}</td>
                <td className="small">{attempt.createdAt.toLocaleString('pt-BR')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </main>
    </>
  );
}
