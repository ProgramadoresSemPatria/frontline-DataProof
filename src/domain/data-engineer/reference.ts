/**
 * Implementação de referência do pipeline de vendas. Regras (públicas, ver challenges/data-engineer/README.md):
 * 1. Cada campo é aparado (trim); store_id e product_sku viram MAIÚSCULAS.
 * 2. Linha inválida (rejeitada): order_id/customer_id/product_sku vazios; data fora de YYYY-MM-DD real;
 *    store_id fora de VALID_STORES; quantity não inteiro ou <= 0; unit_price não decimal (até 2 casas) ou <= 0.
 * 3. Deduplicação entre as linhas VÁLIDAS por order_id: vale a ÚLTIMA ocorrência na ordem do arquivo.
 * 4. Dinheiro sempre em centavos inteiros. Saídas ordenadas (clean por order_id; receita por data, loja).
 */
import { VALID_STORES } from './dataset';

export type CleanSale = {
  order_id: string;
  order_date: string;
  store_id: string;
  customer_id: string;
  product_sku: string;
  quantity: number;
  unit_price_cents: number;
  total_cents: number;
};

export type RejectReason =
  | 'colunas_invalidas'
  | 'order_id_vazio'
  | 'data_invalida'
  | 'loja_invalida'
  | 'cliente_vazio'
  | 'sku_vazio'
  | 'quantidade_invalida'
  | 'preco_invalido';

export type DailyRevenue = { date: string; store_id: string; revenue_cents: number; orders: number };

export type ReferenceResult = {
  clean: CleanSale[];
  rejected: { line: number; reason: RejectReason }[];
  dailyRevenue: DailyRevenue[];
};

export const CLEAN_COLUMNS = [
  'order_id',
  'order_date',
  'store_id',
  'customer_id',
  'product_sku',
  'quantity',
  'unit_price_cents',
  'total_cents',
] as const;
export const REVENUE_COLUMNS = ['date', 'store_id', 'revenue_cents', 'orders'] as const;

export function isValidDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** "12.5" -> 1250; null se inválido. Sem float. */
export function parsePriceCents(s: string): number | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '0').padEnd(2, '0'));
}

const STORES = new Set<string>(VALID_STORES);

function validate(f: string[]): CleanSale | RejectReason {
  if (f.length !== 7) return 'colunas_invalidas';
  const [order_id, order_date, store, customer_id, sku, qty, price] = f.map((x) => x.trim());
  const store_id = store.toUpperCase();
  const product_sku = sku.toUpperCase();
  if (!order_id) return 'order_id_vazio';
  if (!isValidDate(order_date)) return 'data_invalida';
  if (!STORES.has(store_id)) return 'loja_invalida';
  if (!customer_id) return 'cliente_vazio';
  if (!product_sku) return 'sku_vazio';
  if (!/^\d+$/.test(qty) || Number(qty) <= 0) return 'quantidade_invalida';
  const unit_price_cents = parsePriceCents(price);
  if (unit_price_cents === null || unit_price_cents <= 0) return 'preco_invalido';
  const quantity = Number(qty);
  return {
    order_id,
    order_date,
    store_id,
    customer_id,
    product_sku,
    quantity,
    unit_price_cents,
    total_cents: quantity * unit_price_cents,
  };
}

export function runReference(csv: string): ReferenceResult {
  const lines = csv.replace(/\r/g, '').split('\n');
  const rejected: ReferenceResult['rejected'] = [];
  const byId = new Map<string, CleanSale>();
  // Linha 1 = cabeçalho; numeração das linhas é a do arquivo (1-based).
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '') continue;
    const r = validate(lines[i].split(','));
    if (typeof r === 'string') rejected.push({ line: i + 1, reason: r });
    else {
      byId.delete(r.order_id); // garante "última ocorrência vence"
      byId.set(r.order_id, r);
    }
  }
  const clean = [...byId.values()].sort((a, b) => (a.order_id < b.order_id ? -1 : a.order_id > b.order_id ? 1 : 0));
  const agg = new Map<string, DailyRevenue>();
  for (const s of clean) {
    const k = `${s.order_date}|${s.store_id}`;
    const g = agg.get(k) ?? { date: s.order_date, store_id: s.store_id, revenue_cents: 0, orders: 0 };
    g.revenue_cents += s.total_cents;
    g.orders += 1;
    agg.set(k, g);
  }
  const dailyRevenue = [...agg.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, v]) => v);
  return { clean, rejected, dailyRevenue };
}
