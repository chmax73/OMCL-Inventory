/**
 * Meldet Benutzer bei Supabase Auth an und ab.
 * Passwoerter werden nur an Supabase gesendet, nie in unserer Datenbank gespeichert.
 */

"use server";

import { clearLastActivity, getLastActivityAt, setLastActivityAt } from "@/lib/auth/idle-cookie";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loginSchema } from "@/lib/user-management-validation";

export async function signInWithEmail(input: unknown) {
    const result = loginSchema.safeParse(input);
    if (!result.success) {
        return { success: false, error: "Bitte E-Mail-Adresse und Passwort kontrollieren." };
    }

    try {
        const supabase = await createSupabaseServerClient();
        const { error } = await supabase.auth.signInWithPassword(result.data);
        if (error) {
            return {
                success: false,
                error: error.code === "user_banned"
                    ? "Dieses Konto wurde deaktiviert. Bitte einen Admin kontaktieren."
                    : "E-Mail-Adresse oder Passwort ist falsch.",
            };
        }
        const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
        if (claimsError || !claimsData?.claims?.sub || !claimsData.claims.session_id) {
            return { success: false, error: "Anmeldung konnte nicht abgeschlossen werden. Bitte nochmals versuchen." };
        }
        await setLastActivityAt(claimsData.claims.sub, claimsData.claims.session_id);
        return { success: true };
    } catch (error) {
        console.error("Supabase-Anmeldung fehlgeschlagen:", error);
        return { success: false, error: "Anmeldung derzeit nicht erreichbar. Bitte spaeter nochmals versuchen." };
    }
}

export async function signOutFromAuth() {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut();
    if (!error) await clearLastActivity();
    return error
        ? { success: false, error: "Abmelden fehlgeschlagen. Bitte nochmals versuchen." }
        : { success: true };
}

export async function signOutFromInactivity() {
    const supabase = await createSupabaseServerClient();
    // Nur diesen Browser abmelden, nicht andere Geraete derselben Person.
    await supabase.auth.signOut({ scope: "local" });
    await clearLastActivity();
}

export async function recordUserActivity() {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data?.claims?.sub || !data.claims.session_id) return { success: false };

    const lastActivityAt = await getLastActivityAt(data.claims.sub, data.claims.session_id);
    if (lastActivityAt === null) return { success: false };

    const updatedAt = await setLastActivityAt(data.claims.sub, data.claims.session_id);
    return { success: true, updatedAt };
}
