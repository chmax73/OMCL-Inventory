/**
 * Prueft, dass eine abgelaufene oder manipulierte Aktivitaet keine Anmeldung verlaengert.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { IDLE_TIMEOUT_MS } from "./idle-policy";
import { signIdleSession, verifyIdleSession } from "./idle-session";

const secret = "server-secret";
const userId = "user-1";
const sessionId = "session-1";
const now = 1_750_000_000_000;

test("Aktivitaet gilt bis unmittelbar vor zwei Stunden Inaktivitaet", () => {
    const value = signIdleSession(userId, sessionId, now, secret);
    assert.equal(verifyIdleSession(value, userId, sessionId, secret, now + IDLE_TIMEOUT_MS - 1), now);
    assert.equal(verifyIdleSession(value, userId, sessionId, secret, now + IDLE_TIMEOUT_MS), null);
});

test("Andere Session, fehlende, manipulierte und zukuenftige Aktivitaet werden abgewiesen", () => {
    const value = signIdleSession(userId, sessionId, now, secret);
    assert.equal(verifyIdleSession(undefined, userId, sessionId, secret, now), null);
    assert.equal(verifyIdleSession(value, userId, "other-session", secret, now), null);
    assert.equal(verifyIdleSession(value, "other-user", sessionId, secret, now), null);
    assert.equal(verifyIdleSession(value, userId, sessionId, "other-secret", now), null);
    assert.equal(verifyIdleSession(value.replace(String(now), String(now + 1000)), userId, sessionId, secret, now), null);
    assert.equal(verifyIdleSession(signIdleSession(userId, sessionId, now + 60_001, secret), userId, sessionId, secret, now), null);
});
