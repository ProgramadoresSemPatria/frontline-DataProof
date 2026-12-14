import { z } from 'zod';

/** Check-in antes da prova (P37): uma selfie e uma foto do documento, tiradas pela câmera. */
export const CHECKIN_KINDS = ['selfie', 'documento'] as const;
export const checkInKindSchema = z.enum(CHECKIN_KINDS);
export type CheckInKind = (typeof CHECKIN_KINDS)[number];
export type CheckIn = Partial<Record<CheckInKind, Date>>;

export const CHECKIN_LABELS: Record<CheckInKind, string> = { selfie: 'Selfie', documento: 'Documento com foto' };

/** Concluído só com as duas fotos registradas no servidor. */
export const hasCheckIn = (checkIn: CheckIn | undefined) => CHECKIN_KINDS.every(kind => checkIn?.[kind] instanceof Date);
