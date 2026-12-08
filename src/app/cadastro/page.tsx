import Link from 'next/link';
import { Header } from '@/components/Header';
import { AuthForm } from '@/components/AuthForm';
import { signUp } from '@/app/auth-actions';

export default function Cadastro() {
  return (<><Header /><main><h1>Criar conta</h1><p className="muted small">Seu e-mail e suas respostas nunca aparecem em páginas públicas.</p><AuthForm action={signUp} mode="cadastro" /><p className="small">Já tem conta? <Link href="/entrar">Entrar</Link></p></main></>);
}
