import 'server-only';
import { NextResponse } from 'next/server';
import { appForRequest } from './api-keys';
import type { ConnectedApp } from './connected-apps';
import { linkBusy } from './task-links';

// Shared by the routes in app/api/v1: server to server only, so there are no CORS headers.

export const apiReply = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** Requests one key may make in an hour, in memory. A product sending each change and a nightly copy stays far below it. */
const HOURLY = 3000;

/** Runs `work` for the product the key belongs to, or answers with what's wrong. */
export async function withApp(request: Request, work: (app: ConnectedApp) => Promise<NextResponse>): Promise<NextResponse> {
  try {
    const found = await appForRequest(request);
    if (!found) return apiReply(401, { error: 'That API key is missing, wrong or switched off. Send it as "Authorization: Bearer <key>".' });
    if (linkBusy(`api:${found.keyId}`, HOURLY)) return apiReply(429, { error: 'Too many requests this hour. Try again later, and send several accounts in one request.' });
    return await work(found.app);
  } catch (error) {
    console.error('API v1 failed:', error instanceof Error ? error.message : error);
    return apiReply(500, { error: 'Something went wrong here. Nothing is lost: send the same request again.' });
  }
}
