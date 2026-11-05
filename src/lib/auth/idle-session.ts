/**
 * Schuetzt die letzte Benutzeraktivitaet vor Aenderungen im Browser.
 * Der geheime Signaturschluessel bleibt ausschliesslich auf dem Server.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { IDLE_TIMEOUT_MS } from "./idle-policy";

export const IDLE_COOKIE_NAME = "omcl-idle-session";

function signature(userId: string, sessionId: string, timestamp: number, secret: string) {
    return createHmac("sha256", secret)
        .update(`omcl-idle-v1:${userId}:${sessionId}:${timestamp}`)
        .digest("hex");
}

export function signIdleSession(userId: string, sessionId: string, timestamp: number, secret: string) {
    return `${timestamp}.${signature(userId, sessionId, timestamp, secret)}`;
}

export function verifyIdleSession(
    value: string | undefined,
    userId: string,
    sessionId: string,
    secret: string,
    now: number,
): number | null {
    if (!value || !userId || !sessionId) return null;
    const match = /^(\d{13})\.([a-f0-9]{64})$/.exec(value);
    if (!match) return null;

    const timestamp = Number(match[1]);
    if (timestamp > now + 60_000 || now - timestamp >= IDLE_TIMEOUT_MS) return null;

    const received = Buffer.from(match[2], "hex");
    const expected = Buffer.from(signature(userId, sessionId, timestamp, secret), "hex");
    return timingSafeEqual(received, expected) ? timestamp : null;
}

export function getIdleSigningSecret() {
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secret) throw new Error("Der serverseitige Sitzungsschluessel fehlt.");
    return secret;
}
