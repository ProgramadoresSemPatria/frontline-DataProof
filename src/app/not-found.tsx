import Link from 'next/link';
import { Header } from '@/components/Header';

export default function NotFound() {
  return (<><Header /><main><h1>Página não encontrada</h1><p className="muted">O endereço não existe ou você não tem acesso a ele.</p><Link href="/trilhas">Ir para as trilhas</Link></main></>);
}
