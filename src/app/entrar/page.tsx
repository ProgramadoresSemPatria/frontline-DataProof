import Link from 'next/link';
import { Header } from '@/components/Header';
import { AuthForm } from '@/components/AuthForm';
import { signIn } from '@/app/auth-actions';

export default function Entrar() {
  return (<><Header /><main className="auth-page"><div className="auth-layout">
    <section className="auth-intro"><h1>Continue de onde parou.</h1><p>Entre para retomar seu Path, suas respostas e os resultados da sua avaliação.</p></section>
    <section className="auth-panel" aria-label="Entrar"><h2>Entrar</h2><p className="muted">Acesse sua conta para continuar.</p><AuthForm action={signIn} mode="entrar" /><p className="auth-switch">Não tem conta? <Link href="/cadastro">Criar conta</Link></p></section>
  </div></main></>);
}
