import type { NextConfig } from 'next';

// Todas as telas dependem do usuário logado; sem cacheComponents por enquanto (simplicidade).
const nextConfig: NextConfig = {
  // A fonte local de carga contém conteúdo reservado e não deve entrar no artefato.
  outputFileTracingExcludes: { '/*': ['./.private/**/*'] },
  async headers() {
    return [{
      source: '/browser-runtime/workers/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'" },
        { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
      ],
    }];
  },
};

export default nextConfig;
