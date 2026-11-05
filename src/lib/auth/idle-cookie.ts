/**
 * Liest und erneuert den signierten Aktivitaetsnachweis im HTTP-only-Cookie.
 * Er gehoert immer zu genau einer Supabase-Session.
 */

import "server-only";

import { cookies } from "next/headers";
import {
    getIdleSigningSecret,
    IDLE_COOKIE_NAME,
    signIdleSession,
    verifyIdleSession,
} from "./idle-session";
import { IDLE_TIMEOUT_MS } from "./idle-policy";

export async function getLastActivityAt(userId: string, sessionId: string) {
    const cookieStore = await cookies();
    return verifyIdleSession(
        cookieStore.get(IDLE_COOKIE_NAME)?.value,
        userId,
        sessionId,
        getIdleSigningSecret(),
        Date.now(),
    );
}

export async function setLastActivityAt(userId: string, sessionId: string) {
    const now = Date.now();
    const cookieStore = await cookies();
    cookieStore.set(IDLE_COOKIE_NAME, signIdleSession(userId, sessionId, now, getIdleSigningSecret()), {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: IDLE_TIMEOUT_MS / 1000,
    });
    return now;
}

export async function clearLastActivity() {
    const cookieStore = await cookies();
    cookieStore.delete(IDLE_COOKIE_NAME);
}
