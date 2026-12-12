import { describe, expect, it } from 'vitest';
import { STATUS_LIST_BITS, STATUS_LIST_BYTES, getStatusBit, setStatusBit } from '@/domain/status-list';

describe('bitstring da lista de status', () => {
  it('começa com todos os bits zerados e marca só o índice pedido', () => {
    const bits = new Uint8Array(STATUS_LIST_BYTES);
    expect(STATUS_LIST_BITS).toBe(131_072);
    expect(bits.every((byte) => byte === 0)).toBe(true);
    setStatusBit(bits, 0);
    setStatusBit(bits, 9);
    expect(getStatusBit(bits, 0)).toBe(true);
    expect(getStatusBit(bits, 9)).toBe(true);
    expect(getStatusBit(bits, 1)).toBe(false);
    expect(getStatusBit(bits, 8)).toBe(false);
    expect(bits[0]).toBe(0b0000_0001);
    expect(bits[1]).toBe(0b0000_0010);
  });

  it('recusa índice fora da lista e lista com tamanho errado', () => {
    const bits = new Uint8Array(STATUS_LIST_BYTES);
    expect(() => setStatusBit(bits, STATUS_LIST_BITS)).toThrow(RangeError);
    expect(() => setStatusBit(bits, -1)).toThrow(RangeError);
    expect(() => getStatusBit(new Uint8Array(2), 0)).toThrow(RangeError);
  });
});
