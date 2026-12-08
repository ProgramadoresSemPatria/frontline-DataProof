# Comparação antes/depois: Clean Code

Este registro compara a versão-base do Git (`HEAD`) com os arquivos refatorados. As mudanças reorganizam a representação e a leitura do código; as regras e saídas foram verificadas separadamente.

## 1. Gerador: linhas de dados

### Antes (`dataset.ts` em `HEAD`)

```ts
type Row = string[];

const validRow = (): Row => [
  newId(), date(), rng.pick(stores),
  `C${pad(rng.int(1, 400), 4)}`, rng.pick(skus),
  String(rng.int(1, 12)), cents(rng.int(199, 49999)),
];

r[2] = ` ${r[2]} `;
r[4] = r[4].toLowerCase();
r[3] = ` ${r[3]}`;
```

### Depois (`dataset.ts` atual)

```ts
type Row = {
  orderId: string;
  orderDate: string;
  storeId: string;
  customerId: string;
  productSku: string;
  quantity: string;
  unitPrice: string;
};

const validRow = (): Row => ({
  orderId: newId(), orderDate: date(), storeId: rng.pick(stores),
  customerId: `C${pad(rng.int(1, 400), 4)}`, productSku: rng.pick(skus),
  quantity: String(rng.int(1, 12)), unitPrice: cents(rng.int(199, 49999)),
});

r.storeId = ` ${r.storeId} `;
r.productSku = r.productSku.toLowerCase();
r.customerId = ` ${r.customerId}`;
```

A ordem dos campos de geração e do CSV foi preservada. Comparação executada em três seeds: CSVs e estatísticas idênticos entre a implementação-base e a refatorada.

## 2. Server actions: separação por finalidade

### Antes (`actions.ts` em `HEAD`)

Um único módulo mantinha as actions de conta, trilhas, envio de arquivos e administração de vídeos:

```ts
export async function signUp(...) { /* conta */ }
export async function signIn(...) { /* conta */ }
export async function signOut() { /* conta */ }
export async function startTrack(...) { /* trilhas */ }
export async function toggleWatched(...) { /* trilhas */ }
export async function uploadOutputs(...) { /* envio e avaliação */ }
export async function addVideo(...) { /* administração de vídeo */ }
export async function setVideoStatus(...) { /* administração de vídeo */ }
```

### Depois (módulos atuais)

```text
auth-actions.ts        signUp, signIn, signOut
track-actions.ts       startTrack, toggleWatched
submission-actions.ts  uploadOutputs
video-actions.ts       addVideo, setVideoStatus
action-state.ts        tipo compartilhado FormState
```

Os imports dos pontos de uso foram atualizados para apontar ao mesmo handler. Validação, mensagens, checagem de autorização, efeitos no banco e redirecionamentos foram mantidos; `npm run check` e `npm run build` passaram.

## 3. Admin: JSX

### Antes (`admin/page.tsx` em `HEAD`)

```tsx
<label>Trilha e bloco<select name="block" required>{TRACKS.map(t => <optgroup key={t.id} label={t.title}>{t.blocks.map(b => <option key={b.id} value={`${t.id}:${b.id}`}>{b.title}</option>)}</optgroup>)}</select></label>
```

### Depois (`admin/page.tsx` atual)

```tsx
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
```

Esta alteração só reorganiza a marcação e amplia nomes curtos (`t`, `b`) para tornar o mapeamento explícito. Rótulos, opções, valores, formulários e handlers permanecem iguais.

## Verificações registradas

- `npm run check`: passou; 20 testes.
- `npm run build`: passou.
- CSV e estatísticas do gerador: idênticos para 3 seeds, comparando `HEAD` ao código atual.
- `git diff --check`: passou.
- E2E: pendente. `npm run db:up` não conseguiu iniciar MongoDB porque o serviço do Docker Desktop não estava ativo.

## Comparação completa das actions

Abaixo está o módulo original completo e os módulos atuais completos, para revisão linha a linha.

### Antes: src/app/actions.ts (HEAD)

``ts
'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { col, db } from '@/server/db';
import { endSession, hashPassword, requireAdmin, requireUser, startSession, verifyPassword } from '@/server/session';
import { NotFoundError, PolicyError, setWatched, startAttempt } from '@/server/learning';
import { submitOutputs } from '@/server/challenge';
import { TRACKS, type TrackId } from '@/domain/tracks';
import { youtubeIdFrom } from '@/domain/youtube';

export type FormState = { error?: string; ok?: string } | undefined;

const SignUp = z.object({
  name: z.string().trim().min(2, 'Informe seu nome').max(80),
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  password: z.string().min(10, 'A senha precisa de ao menos 10 caracteres').max(200),
});

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const parsed = SignUp.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = await db();
  const _id = new ObjectId();
  try {
    await col.users(d).insertOne({ _id, email: parsed.data.email, name: parsed.data.name, passwordHash: await hashPassword(parsed.data.password), role: 'student', createdAt: new Date() });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return { error: 'Já existe uma conta com este e-mail.' };
    throw e;
  }
  await startSession({ userId: _id, role: 'student', name: parsed.data.name });
  redirect('/trilhas');
}

const SignIn = z.object({ email: z.string().trim().toLowerCase().email('E-mail inválido'), password: z.string().min(1, 'Informe a senha') });

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const parsed = SignIn.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const user = await col.users(await db()).findOne({ email: parsed.data.email });
  // Mesma mensagem para e-mail inexistente e senha errada.
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) return { error: 'E-mail ou senha incorretos.' };
  await startSession({ userId: user._id, role: user.role, name: user.name });
  redirect(user.role === 'admin' ? '/admin' : '/trilhas');
}

export async function signOut() {
  await endSession();
  redirect('/entrar');
}

export async function startTrack(form: FormData) {
  const session = await requireUser();
  const trackId = String(form.get('trackId'));
  if (!TRACKS.some(t => t.id === trackId)) redirect('/trilhas');
  const id = await startAttempt(session, trackId as TrackId);
  redirect(`/tentativas/${id.toHexString()}`);
}

export async function toggleWatched(form: FormData) {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId'));
  await setWatched(session, attemptId, String(form.get('videoId')), form.get('watched') === '1');
  revalidatePath(`/tentativas/${attemptId}`);
}

export async function uploadOutputs(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId'));
  const file = (k: string) => { const f = form.get(k); return f instanceof File ? f : null; };
  try {
    await submitOutputs(session, attemptId, { clean: file('clean'), dailyRevenue: file('dailyRevenue'), rerun_clean: file('rerun_clean'), rerun_dailyRevenue: file('rerun_dailyRevenue') });
  } catch (e) {
    if (e instanceof PolicyError) return { error: e.message };
    if (e instanceof NotFoundError) return { error: 'Tentativa não encontrada.' };
    throw e;
  }
  revalidatePath(`/tentativas/${attemptId}/desafio`);
  return { ok: 'Saídas avaliadas. Veja o resultado abaixo.' };
}

const Video = z.object({
  trackId: z.enum(['full-stack', 'ai-engineer', 'data-engineer']),
  blockId: z.string().min(1),
  title: z.string().trim().min(3, 'Título muito curto').max(160),
  url: z.string().trim().url('URL inválida'),
});

export async function addVideo(_: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const [trackId, blockId] = String(form.get('block') ?? '').split(':');
  const parsed = Video.safeParse({ ...Object.fromEntries(form), trackId, blockId });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const track = TRACKS.find(t => t.id === parsed.data.trackId)!;
  if (!track.blocks.some(b => b.id === parsed.data.blockId)) return { error: 'Bloco não pertence à trilha.' };
  const youtubeId = youtubeIdFrom(parsed.data.url);
  if (!youtubeId) return { error: 'Use um link de vídeo do YouTube (youtube.com/watch?v=… ou youtu.be/…).' };
  await col.videos(await db()).insertOne({ _id: new ObjectId(), trackId: parsed.data.trackId, blockId: parsed.data.blockId, title: parsed.data.title, youtubeId, status: 'active', addedBy: admin.userId, createdAt: new Date() });
  revalidatePath('/admin');
  return { ok: 'Vídeo cadastrado.' };
}

export async function setVideoStatus(form: FormData) {
  await requireAdmin();
  const id = ObjectId.isValid(String(form.get('videoId'))) ? new ObjectId(String(form.get('videoId'))) : null;
  const status = form.get('status') === 'unavailable' ? 'unavailable' : 'active';
  if (id) await col.videos(await db()).updateOne({ _id: id }, { $set: { status } });
  revalidatePath('/admin');
}
``r

### Depois: `src/app/action-state.ts` (atual)

``ts
export type FormState = { error?: string; ok?: string } | undefined;
``r

### Depois: `src/app/auth-actions.ts` (atual)

``ts
'use server';
import { redirect } from 'next/navigation';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { col, db } from '@/server/db';
import { endSession, hashPassword, startSession, verifyPassword } from '@/server/session';
import type { FormState } from '@/app/action-state';

const SignUp = z.object({
  name: z.string().trim().min(2, 'Informe seu nome').max(80),
  email: z.string().trim().toLowerCase().email('E-mail invÃ¡lido'),
  password: z.string().min(10, 'A senha precisa de ao menos 10 caracteres').max(200),
});

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const parsed = SignUp.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = await db();
  const _id = new ObjectId();
  try {
    await col.users(d).insertOne({ _id, email: parsed.data.email, name: parsed.data.name, passwordHash: await hashPassword(parsed.data.password), role: 'student', createdAt: new Date() });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return { error: 'JÃ¡ existe uma conta com este e-mail.' };
    throw e;
  }
  await startSession({ userId: _id, role: 'student', name: parsed.data.name });
  redirect('/trilhas');
}

const SignIn = z.object({ email: z.string().trim().toLowerCase().email('E-mail invÃ¡lido'), password: z.string().min(1, 'Informe a senha') });

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const parsed = SignIn.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const user = await col.users(await db()).findOne({ email: parsed.data.email });
  // Mesma mensagem para e-mail inexistente e senha errada.
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) return { error: 'E-mail ou senha incorretos.' };
  await startSession({ userId: user._id, role: user.role, name: user.name });
  redirect(user.role === 'admin' ? '/admin' : '/trilhas');
}

export async function signOut() {
  await endSession();
  redirect('/entrar');
}

``r

### Depois: `src/app/track-actions.ts` (atual)

``ts
'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { TRACKS, type TrackId } from '@/domain/tracks';
import { setWatched, startAttempt } from '@/server/learning';
import { requireUser } from '@/server/session';

export async function startTrack(form: FormData) {
  const session = await requireUser();
  const trackId = String(form.get('trackId'));
  if (!TRACKS.some(t => t.id === trackId)) redirect('/trilhas');
  const id = await startAttempt(session, trackId as TrackId);
  redirect(`/tentativas/${id.toHexString()}`);
}

export async function toggleWatched(form: FormData) {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId'));
  await setWatched(session, attemptId, String(form.get('videoId')), form.get('watched') === '1');
  revalidatePath(`/tentativas/${attemptId}`);
}
``r

### Depois: `src/app/submission-actions.ts` (atual)

``ts
'use server';
import { revalidatePath } from 'next/cache';
import { NotFoundError, PolicyError } from '@/server/learning';
import { submitOutputs } from '@/server/challenge';
import { requireUser } from '@/server/session';
import type { FormState } from '@/app/action-state';

export async function uploadOutputs(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireUser();
  const attemptId = String(form.get('attemptId'));
  const file = (key: string) => {
    const value = form.get(key);
    return value instanceof File ? value : null;
  };
  try {
    await submitOutputs(session, attemptId, { clean: file('clean'), dailyRevenue: file('dailyRevenue'), rerun_clean: file('rerun_clean'), rerun_dailyRevenue: file('rerun_dailyRevenue') });
  } catch (e) {
    if (e instanceof PolicyError) return { error: e.message };
    if (e instanceof NotFoundError) return { error: 'Tentativa nÃ£o encontrada.' };
    throw e;
  }
  revalidatePath(`/tentativas/${attemptId}/desafio`);
  return { ok: 'SaÃ­das avaliadas. Veja o resultado abaixo.' };
}
``r

### Depois: `src/app/video-actions.ts` (atual)

``ts
'use server';
import { revalidatePath } from 'next/cache';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { TRACKS } from '@/domain/tracks';
import { youtubeIdFrom } from '@/domain/youtube';
import { col, db } from '@/server/db';
import { requireAdmin } from '@/server/session';
import type { FormState } from '@/app/action-state';

const Video = z.object({
  trackId: z.enum(['full-stack', 'ai-engineer', 'data-engineer']),
  blockId: z.string().min(1),
  title: z.string().trim().min(3, 'TÃ­tulo muito curto').max(160),
  url: z.string().trim().url('URL invÃ¡lida'),
});

export async function addVideo(_: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const [trackId, blockId] = String(form.get('block') ?? '').split(':');
  const parsed = Video.safeParse({ ...Object.fromEntries(form), trackId, blockId });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const track = TRACKS.find(t => t.id === parsed.data.trackId)!;
  if (!track.blocks.some(b => b.id === parsed.data.blockId)) return { error: 'Bloco nÃ£o pertence Ã  trilha.' };
  const youtubeId = youtubeIdFrom(parsed.data.url);
  if (!youtubeId) return { error: 'Use um link de vÃ­deo do YouTube (youtube.com/watch?v=â€¦ ou youtu.be/â€¦).' };
  await col.videos(await db()).insertOne({ _id: new ObjectId(), trackId: parsed.data.trackId, blockId: parsed.data.blockId, title: parsed.data.title, youtubeId, status: 'active', addedBy: admin.userId, createdAt: new Date() });
  revalidatePath('/admin');
  return { ok: 'VÃ­deo cadastrado.' };
}

export async function setVideoStatus(form: FormData) {
  await requireAdmin();
  const id = ObjectId.isValid(String(form.get('videoId'))) ? new ObjectId(String(form.get('videoId'))) : null;
  const status = form.get('status') === 'unavailable' ? 'unavailable' : 'active';
  if (id) await col.videos(await db()).updateOne({ _id: id }, { $set: { status } });
  revalidatePath('/admin');
}
``r

