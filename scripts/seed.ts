/**
 * Prepara o banco local: cria/atualiza a conta administradora a partir de SEED_ADMIN_EMAIL e SEED_ADMIN_PASSWORD.
 * Não cria vídeos: links são cadastrados por administradores em /admin, depois de conferidos.
 * Uso: npm run db:seed (lê .env.local se existir).
 */
import { seedAdmin } from './seed-admin';

const { MONGODB_URI, MONGODB_DB = 'dataproof', SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = process.env;
if (!MONGODB_URI || !SEED_ADMIN_EMAIL || !SEED_ADMIN_PASSWORD) {
  console.error('Defina MONGODB_URI, SEED_ADMIN_EMAIL e SEED_ADMIN_PASSWORD (veja .env.example).');
  process.exit(1);
}
seedAdmin(MONGODB_URI, MONGODB_DB, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD).then(
  () => console.log(`Administrador pronto: ${SEED_ADMIN_EMAIL}`),
  error => { console.error(error); process.exit(1); },
);
