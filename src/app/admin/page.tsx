import { Header } from '@/components/Header';
import { ActionForm } from '@/components/ActionForm';
import { TRACKS } from '@/domain/tracks';
import { STATE_LABEL } from '@/domain/attempt';
import { col, db } from '@/server/db';
import { requireAdmin } from '@/server/session';
import { addVideo, setVideoStatus } from '@/app/actions';

export const dynamic = 'force-dynamic';

export default async function Admin() {
  await requireAdmin();
  const d = await db();
  const [videos, attempts] = await Promise.all([
    col.videos(d).find().sort({ trackId: 1, blockId: 1, createdAt: 1 }).toArray(),
    col.attempts(d).find().sort({ createdAt: -1 }).limit(50).toArray(),
  ]);
  return (<><Header /><main>
    <h1>Administração</h1>
    <h2>Cadastrar vídeo</h2>
    <p className="muted small">Cadastre só vídeos conferidos. O aluno marca como assistido; isso não vale pontos.</p>
    <ActionForm action={addVideo} submit="Cadastrar vídeo">
      <label>Trilha e bloco<select name="block" required>{TRACKS.map(t => <optgroup key={t.id} label={t.title}>{t.blocks.map(b => <option key={b.id} value={`${t.id}:${b.id}`}>{b.title}</option>)}</optgroup>)}</select></label>
      <label>Título<input name="title" required /></label>
      <label>Link do YouTube<input name="url" type="url" placeholder="https://www.youtube.com/watch?v=…" required /></label>
    </ActionForm>
    <h2>Vídeos ({videos.length})</h2>
    {videos.length === 0 ? <p className="muted">Nenhum vídeo cadastrado.</p> : <table><thead><tr><th>Trilha / bloco</th><th>Título</th><th>Status</th><th></th></tr></thead><tbody>
      {videos.map(v => <tr key={v._id.toHexString()}><td className="small">{v.trackId} / {v.blockId}</td><td><a href={`https://www.youtube.com/watch?v=${v.youtubeId}`} target="_blank" rel="noreferrer">{v.title}</a></td><td><span className={`tag ${v.status === 'active' ? 'ok' : 'bad'}`}>{v.status === 'active' ? 'Ativo' : 'Indisponível'}</span></td>
        <td><form action={setVideoStatus}><input type="hidden" name="videoId" value={v._id.toHexString()} /><input type="hidden" name="status" value={v.status === 'active' ? 'unavailable' : 'active'} /><button className="ghost">{v.status === 'active' ? 'Marcar indisponível' : 'Reativar'}</button></form></td></tr>)}
    </tbody></table>}
    <h2>Tentativas recentes</h2>
    {attempts.length === 0 ? <p className="muted">Nenhuma tentativa.</p> : <table><thead><tr><th>Trilha</th><th>Estado</th><th>Criada</th></tr></thead><tbody>
      {attempts.map(a => <tr key={a._id.toHexString()}><td>{TRACKS.find(t => t.id === a.trackId)?.title}</td><td>{STATE_LABEL[a.state]}</td><td className="small">{a.createdAt.toLocaleString('pt-BR')}</td></tr>)}
    </tbody></table>}
  </main></>);
}
