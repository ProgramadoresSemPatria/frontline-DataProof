'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BrandMark, Icon } from './Icons';

type NavUser = {
  name: string;
  role: 'student' | 'admin';
};

type LandingNavProps = {
  user: NavUser | null;
  signOutAction: () => Promise<void>;
};

const SECTION_LINKS = [
  { href: '#produto', label: 'Demo' },
  { href: '#trilhas', label: 'Trilhas' },
  { href: '#avaliacao', label: 'Antifraude' },
  { href: '#comparativo', label: 'Comparativo' },
  { href: '#roadmap', label: 'Roadmap' },
] as const;

export function LandingNav({ user, signOutAction }: LandingNavProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeHref, setActiveHref] = useState<string>('#produto');

  return (
    <>
      <header className="dp-nav">
        <div className="dp-wrap dp-nav-inner">
          <div className="dp-nav-left">
            <Link className="dp-brand" href="/" aria-label="DataProof início">
              <BrandMark />
              <span>DataProof</span>
            </Link>
            <nav className="dp-nav-links" aria-label="Navegação principal">
              {SECTION_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className={activeHref === item.href ? 'active' : undefined}
                  onClick={() => setActiveHref(item.href)}
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </div>

          <div className="dp-nav-right">
            {user ? (
              <>
                <Link className="dp-nav-text" href="/trilhas">
                  Trilhas
                </Link>
                {user.role === 'admin' && (
                  <Link className="dp-nav-text" href="/admin">
                    Administração
                  </Link>
                )}
                <span className="dp-nav-user">{user.name}</span>
                <form action={signOutAction}>
                  <button className="dp-btn dp-btn-ghost dp-btn-sm" type="submit">
                    Sair
                  </button>
                </form>
              </>
            ) : (
              <>
                <Link className="dp-nav-text" href="/entrar">
                  Entrar
                </Link>
                <Link className="dp-btn dp-btn-primary dp-btn-sm" href="/cadastro">
                  Criar conta
                </Link>
              </>
            )}

            <button
              type="button"
              className="dp-nav-burger"
              aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
              aria-expanded={menuOpen}
              aria-controls="dp-mobile-menu"
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              <Icon name={menuOpen ? 'x' : 'menu'} />
            </button>
          </div>
        </div>
      </header>

      <nav id="dp-mobile-menu" className={`dp-mobile-menu${menuOpen ? ' open' : ''}`} aria-label="Menu móvel">
        {SECTION_LINKS.map((item) => (
          <a
            key={item.href}
            href={item.href}
            onClick={() => {
              setActiveHref(item.href);
              setMenuOpen(false);
            }}
          >
            {item.label}
          </a>
        ))}
        {user ? (
          <>
            <Link href="/trilhas" onClick={() => setMenuOpen(false)}>
              Minhas trilhas
            </Link>
            {user.role === 'admin' && (
              <Link href="/admin" onClick={() => setMenuOpen(false)}>
                Administração
              </Link>
            )}
          </>
        ) : (
          <>
            <Link href="/entrar" onClick={() => setMenuOpen(false)}>
              Entrar
            </Link>
            <Link href="/cadastro" onClick={() => setMenuOpen(false)}>
              Criar conta
            </Link>
          </>
        )}
      </nav>
    </>
  );
}
