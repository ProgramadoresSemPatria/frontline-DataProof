import Link from 'next/link';
import { Header } from '@/components/Header';
import { AuthForm } from '@/components/AuthForm';
import { signIn } from '@/app/auth-actions';

export default function Entrar() {
  return (<><Header /><main><h1>Entrar</h1><AuthForm action={signIn} mode="entrar" /><p className="small">Não tem conta? <Link href="/cadastro">Criar conta</Link></p></main></>);
}
