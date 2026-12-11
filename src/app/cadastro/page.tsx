import Link from 'next/link';
import { Header } from '@/components/Header';
import { AuthForm } from '@/components/AuthForm';
import { signUp } from '@/app/auth-actions';

export default function Cadastro() {
  return (<><Header /><main className="auth-page"><div className="auth-layout">
    <section className="auth-intro"><h1>Crie sua conta e escolha seu Path.</h1><p>Comece uma trilha prática, resolva o desafio e acompanhe sua avaliação em um só lugar.</p></section>
    <section className="auth-panel" aria-label="Criar conta"><h2>Criar conta</h2><p className="muted">Use um e-mail que você possa acessar depois.</p><AuthForm action={signUp} mode="cadastro" /><p className="auth-privacy">Seu e-mail e suas respostas nunca aparecem em páginas públicas.</p><p className="auth-switch">Já tem conta? <Link href="/entrar">Entrar</Link></p></section>
  </div></main></>);
}
