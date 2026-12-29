/** `rows`: [user id, kills, deaths, longest spree, won]. */
export type ArenaResult = { id: string; at: number; rows: [number, number, number, number, boolean][] };
export function signResult(result: ArenaResult, secret: string): string;
export function readResult(text: unknown, secret: string, now?: number): ArenaResult | null;
