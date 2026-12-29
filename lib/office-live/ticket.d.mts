import type { OfficeLook } from './layout.mjs';
export type OfficeTicket = { id: number; name: string; room: string | null; look: OfficeLook };
export const TICKET_SECONDS: number;
/** A guest's ticket only opens Office Arena. */
export function makeTicket(person: OfficeTicket | { id: number; name: string; guest: true }, secret: string, now?: number): string;
export function signDesk(body: string, secret: string): string;
export function deskSigned(body: string, signature: unknown, secret: string): boolean;
export function readTicket(ticket: string, secret: string, now?: number): (OfficeTicket & { exp: number }) | null;
