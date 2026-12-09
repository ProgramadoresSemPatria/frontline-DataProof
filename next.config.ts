import type { NextConfig } from 'next';

// Todas as telas dependem do usuário logado; sem cacheComponents por enquanto (simplicidade).
const nextConfig: NextConfig = {
  // A fonte local de carga contém conteúdo reservado e não deve entrar no artefato.
  outputFileTracingExcludes: { '/*': ['./.private/**/*'] },
};

export default nextConfig;
