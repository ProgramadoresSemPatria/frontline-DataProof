import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'DataProof',
  description: 'Certificação técnica com trabalho real: trilhas, desafio prático e credencial verificável.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
