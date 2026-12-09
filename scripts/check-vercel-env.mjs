// Verifica variáveis obrigatórias para execução/deploy na Vercel sem nunca imprimir valores.
const REQUIRED_MIN_LENGTH = {
  MONGODB_URI: 1,
  MONGODB_DB: 1,
  SESSION_SECRET: 32,
  VARIANT_SECRET: 32,
};

const issues = [];

for (const [key, minLength] of Object.entries(REQUIRED_MIN_LENGTH)) {
  const value = process.env[key]?.trim() ?? '';
  if (!value) {
    issues.push(`${key}: ausente`);
  } else if (value.length < minLength) {
    issues.push(`${key}: precisa de ao menos ${minLength} caracteres`);
  }
}

if (issues.length > 0) {
  console.error('Variáveis de ambiente inválidas para execução/deploy:');
  for (const issue of issues) {
    console.error(`- ${issue}`);
  }
  console.error('Consulte .env.example e docs/deploy-vercel.md.');
  process.exit(1);
}

console.log('Variáveis obrigatórias presentes e válidas (MONGODB_URI, MONGODB_DB, SESSION_SECRET, VARIANT_SECRET).');
