/**
 * Gerador determinÃ­stico do lote de vendas da trilha Data Engineer (P04/P14/P33).
 * Cada tentativa recebe uma VARIANTE derivada de segredo do servidor + attemptId,
 * entÃ£o resultados esperados nunca precisam ser versionados (repo pÃºblico).
 */
import { createHash, createHmac } from 'node:crypto';

export const CSV_HEADER = 'order_id,order_date,store_id,customer_id,product_sku,quantity,unit_price';

/** Lojas vÃ¡lidas (regra pÃºblica). Cada variante usa um subconjunto. */
export const VALID_STORES = ['S01', 'S02', 'S03', 'S04', 'S05', 'S06'] as const;

export type DefectKind =
  | 'cliente_vazio'
  | 'quantidade_invalida'
  | 'preco_negativo'
  | 'data_invalida'
  | 'loja_invalida';

export type BatchStats = {
  baseRows: number;
  exactDuplicates: number;
  conflictingDuplicates: number;
  invalid: Record<DefectKind, number>;
  noisyValidRows: number;
  totalRows: number;
};

export type GenerateOptions = { year?: number; month?: number; baseRows?: [number, number] };

/** Seed por tentativa: HMAC-SHA256(segredo, attemptId) em hex. */
export function deriveSeed(secret: string, attemptId: string): string {
  return createHmac('sha256', secret).update(attemptId).digest('hex');
}

/** PRNG mulberry32 semeado pelos 4 primeiros bytes do SHA-256 da seed. */
function makeRng(seed: string) {
  let a = createHash('sha256').update(seed).digest().readUInt32LE(0);
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T,>(arr: readonly T[]) => arr[int(0, arr.length - 1)];
  return { next, int, pick };
}

const pad = (n: number, w: number) => String(n).padStart(w, '0');
const cents = (c: number) => `${Math.floor(c / 100)}.${pad(c % 100, 2)}`;

type Row = {
  orderId: string;
  orderDate: string;
  storeId: string;
  customerId: string;
  productSku: string;
  quantity: string;
  unitPrice: string;
};

const ROW_COLUMNS: (keyof Row)[] = [
  'orderId',
  'orderDate',
  'storeId',
  'customerId',
  'productSku',
  'quantity',
  'unitPrice',
];

const toCsvRow = (row: Row) => ROW_COLUMNS.map((column) => row[column]).join(',');

export function generateBatchDetailed(seed: string, opts: GenerateOptions = {}): { csv: string; stats: BatchStats } {
  const rng = makeRng(seed);
  const year = opts.year ?? 2026;
  const month = opts.month ?? rng.int(1, 12);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const [minRows, maxRows] = opts.baseRows ?? [150, 260];

  const stores = [...VALID_STORES].sort(() => rng.next() - 0.5).slice(0, rng.int(3, 6)).sort();
  const skus = Array.from({ length: rng.int(8, 15) }, () => `SKU-${pad(rng.int(100, 999), 3)}`);
  let nextId = rng.int(10000, 50000);
  const newId = () => `P${nextId++}`;
  const date = () => `${year}-${pad(month, 2)}-${pad(rng.int(1, daysInMonth), 2)}`;
  const validRow = (): Row => ({
    orderId: newId(),
    orderDate: date(),
    storeId: rng.pick(stores),
    customerId: `C${pad(rng.int(1, 400), 4)}`,
    productSku: rng.pick(skus),
    quantity: String(rng.int(1, 12)),
    unitPrice: cents(rng.int(199, 49999)),
  });

  const rows: Row[] = [];
  const baseRows = rng.int(minRows, maxRows);
  for (let i = 0; i < baseRows; i++) rows.push(validRow());

  // RuÃ­do vÃ¡lido apÃ³s trim/normalizaÃ§Ã£o: espaÃ§os e caixa.
  let noisyValidRows = 0;
  for (const r of rows) {
    if (rng.next() < 0.08) {
      r.storeId = ` ${r.storeId} `;
      r.productSku = r.productSku.toLowerCase();
      r.customerId = ` ${r.customerId}`;
      noisyValidRows++;
    }
  }

  const insertAfter = (srcIdx: number, row: Row) => {
    const at = rng.int(srcIdx + 1, rows.length);
    rows.splice(at, 0, row);
  };

  // Duplicatas exatas (mesma linha repetida).
  const exactDuplicates = rng.int(3, 8);
  for (let i = 0; i < exactDuplicates; i++) {
    const idx = rng.int(0, rows.length - 1);
    insertAfter(idx, { ...rows[idx] });
  }

  // Mesmo order_id com conteÃºdo diferente (vale a ÃšLTIMA ocorrÃªncia). Usa ids ainda Ãºnicos.
  const conflictingDuplicates = rng.int(3, 6);
  const used = new Set<string>();
  for (let i = 0; i < conflictingDuplicates; i++) {
    let idx: number;
    do idx = rng.int(0, rows.length - 1);
    while (used.has(rows[idx].orderId) || rows.filter((r) => r.orderId === rows[idx].orderId).length > 1);
    used.add(rows[idx].orderId);
    const copy = { ...rows[idx] };
    copy.quantity = String(Number(copy.quantity.trim()) + rng.int(1, 5));
    copy.unitPrice = cents(rng.int(199, 49999));
    insertAfter(idx, copy);
  }

  // Linhas invÃ¡lidas, com order_id novo para nÃ£o interferir na deduplicaÃ§Ã£o.
  const invalid: Record<DefectKind, number> = {
    cliente_vazio: 0,
    quantidade_invalida: 0,
    preco_negativo: 0,
    data_invalida: 0,
    loja_invalida: 0,
  };
  const badDates = [`${year}-02-30`, `${year}-13-01`, `${year}-${pad(month, 2)}-32`, '31/12/2026', ''];
  const defects: Record<DefectKind, (row: Row) => void> = {
    cliente_vazio: (row) => (row.customerId = rng.pick(['', '  '])),
    quantidade_invalida: (row) => (row.quantity = rng.pick(['0', '-2', 'abc', '', '1.5'])),
    preco_negativo: (row) => (row.unitPrice = `-${cents(rng.int(100, 9999))}`),
    data_invalida: (row) => (row.orderDate = rng.pick(badDates)),
    loja_invalida: (row) => (row.storeId = rng.pick(['', 'S99', 'LOJA', 'S7'])),
  };
  for (const kind of Object.keys(defects) as DefectKind[]) {
    const n = rng.int(2, 4);
    invalid[kind] = n;
    for (let i = 0; i < n; i++) {
      const r = validRow();
      defects[kind](r);
      rows.splice(rng.int(0, rows.length), 0, r);
    }
  }

  const csv = [CSV_HEADER, ...rows.map(toCsvRow)].join('\n') + '\n';
  return {
    csv,
    stats: { baseRows, exactDuplicates, conflictingDuplicates, invalid, noisyValidRows, totalRows: rows.length },
  };
}

/** CSV determinÃ­stico para a seed. */
export function generateBatch(seed: string, opts?: GenerateOptions): string {
  return generateBatchDetailed(seed, opts).csv;
}
