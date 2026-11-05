/**
 * Meldet echte Bedienung an den Server und beendet inaktive offene Tabs.
 * Automatische Seitenanfragen verlaengern die Sitzung nicht.
 */

"use client";

import { useEffect } from "react";
import { recordUserActivity, signOutFromInactivity } from "@/app/auth/login/actions";
import { IDLE_TIMEOUT_MS } from "@/lib/auth/idle-policy";

const ACTIVITY_SYNC_MS = 30_000;

export default function IdleSessionMonitor({
    userId,
    initialLastActivityAt,
}: {
    userId: string;
    initialLastActivityAt: number;
}) {
    useEffect(() => {
        const storageKey = `omcl-last-activity:${userId}`;
        const stored = Number(localStorage.getItem(storageKey));
        let lastActivityAt = Math.max(
            initialLastActivityAt,
            Number.isFinite(stored) && stored <= Date.now() ? stored : 0,
        );
        let lastSentAt = initialLastActivityAt;
        let isSigningOut = false;

        function signOutForInactivity() {
            if (isSigningOut) return;
            isSigningOut = true;
            void signOutFromInactivity()
                .catch(() => undefined)
                .finally(() => window.location.replace("/auth/login?timeout=1"));
        }

        function checkInactivity() {
            if (Date.now() - lastActivityAt >= IDLE_TIMEOUT_MS) signOutForInactivity();
        }

        function onActivity() {
            checkInactivity();
            if (isSigningOut) return;

            lastActivityAt = Date.now();
            localStorage.setItem(storageKey, String(lastActivityAt));
            if (lastActivityAt - lastSentAt < ACTIVITY_SYNC_MS) return;

            lastSentAt = lastActivityAt;
            void recordUserActivity()
                .then((result) => {
                    if (!result.success) signOutForInactivity();
                })
                .catch(signOutForInactivity);
        }

        function onStorage(event: StorageEvent) {
            if (event.key !== storageKey || !event.newValue) return;
            const timestamp = Number(event.newValue);
            if (Number.isFinite(timestamp) && timestamp <= Date.now() && timestamp > lastActivityAt) {
                lastActivityAt = timestamp;
            }
        }

        function onVisibilityChange() {
            if (document.visibilityState === "visible") onActivity();
        }

        localStorage.setItem(storageKey, String(lastActivityAt));
        checkInactivity();
        const timer = window.setInterval(checkInactivity, 15_000);
        window.addEventListener("pointerdown", onActivity);
        window.addEventListener("keydown", onActivity);
        window.addEventListener("scroll", onActivity);
        window.addEventListener("focus", onActivity);
        window.addEventListener("storage", onStorage);
        document.addEventListener("visibilitychange", onVisibilityChange);

        return () => {
            window.clearInterval(timer);
            window.removeEventListener("pointerdown", onActivity);
            window.removeEventListener("keydown", onActivity);
            window.removeEventListener("scroll", onActivity);
            window.removeEventListener("focus", onActivity);
            window.removeEventListener("storage", onStorage);
            document.removeEventListener("visibilitychange", onVisibilityChange);
        };
    }, [userId, initialLastActivityAt]);

    return null;
}
