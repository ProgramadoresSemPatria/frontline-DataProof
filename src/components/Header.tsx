import Link from 'next/link';
import { getSession } from '@/server/session';
import { signOut } from '@/app/auth-actions';

export async function Header() {
  const s = await getSession();
  return (
    <header className="top">
      <Link href="/" style={{ textDecoration: 'none', color: 'inherit' }}><b>DataProof</b></Link>
      <nav>
        {s ? (<>
          <Link href="/trilhas">Trilhas</Link>
          {s.role === 'admin' && <Link href="/admin">Administração</Link>}
          <span className="muted small">{s.name}</span>
          <form action={signOut}><button className="ghost">Sair</button></form>
        </>) : (<>
          <Link href="/entrar">Entrar</Link>
          <Link className="btn" href="/cadastro">Criar conta</Link>
        </>)}
      </nav>
    </header>
  );
}
