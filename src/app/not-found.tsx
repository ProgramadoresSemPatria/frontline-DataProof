import Link from 'next/link';
import { Header } from '@/components/Header';
import { BrandMark } from '@/components/landing/Icons';
import '@/styles/paginas-simples.css';

export default function NotFound() {
  return (<><Header /><main className="au-page au-center">
    <span className="au-seal"><BrandMark /></span>
    <p className="au-code">404</p>
    <h1>Página não encontrada</h1>
    <p className="muted">O endereço não existe ou você não tem acesso a ele.</p>
    <Link className="btn ghost" href="/trilhas">Ir para as trilhas</Link>
  </main></>);
}
