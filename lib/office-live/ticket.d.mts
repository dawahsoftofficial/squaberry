import type { OfficeLook } from './layout.mjs';
export type OfficeTicket = { id: number; name: string; room: string | null; look: OfficeLook };
export const TICKET_SECONDS: number;
export function makeTicket(person: OfficeTicket, secret: string, now?: number): string;
export function readTicket(ticket: string, secret: string, now?: number): (OfficeTicket & { exp: number }) | null;
