import Link from 'next/link';
import { getSession } from '@/server/session';
import { signOut } from '@/app/auth-actions';
import { BrandMark } from '@/components/landing/Icons';

export async function Header() {
  const s = await getSession();
  return (
    <header className="top">
      <Link href="/" className="brand" aria-label="DataProof início"><BrandMark /><b>DataProof</b></Link>
      <nav aria-label="Navegação do aplicativo">
        {s ? (<>
          <Link href="/trilhas">Trilhas</Link>
          {s.role === 'admin' && <Link href="/admin">Administração</Link>}
          <span className="who">{s.name}</span>
          <form action={signOut}><button className="ghost">Sair</button></form>
        </>) : (<>
          <Link href="/entrar">Entrar</Link>
          <Link className="btn" href="/cadastro">Criar conta</Link>
        </>)}
      </nav>
    </header>
  );
}
