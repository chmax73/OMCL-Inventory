/**
 * Der gemeinsame Lagerpositions-Katalog wird ausschliesslich von Admins gepflegt.
 * Deaktivieren entfernt keine historischen Lagerplatz-Pruefungen.
 */

"use server";

import { prisma } from "@/lib/prisma";
import { requireAdminUser } from "@/lib/auth/identity";
import { lagerpositionAddSchema, lagerpositionAssignSchema, lagerpositionStatusSchema } from "@/lib/lagerposition-validation";
import { revalidatePath } from "next/cache";

export async function getLagerpositionen() {
    await requireAdminUser();
    return prisma.lagerpositionSoll.findMany({ orderBy: { code: "asc" } });
}

export async function addLagerposition(input: unknown) {
    const parsed = lagerpositionAddSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    let user;
    try {
        user = await requireAdminUser();
    } catch {
        return { success: false, error: "Nur Admins können Lagerpositionen verwalten." };
    }
    try {
        const result = await prisma.$transaction(async (tx) => {
            const existing = await tx.lagerpositionSoll.findUnique({ where: { code: parsed.data.code } });
            if (existing) return false;
            await tx.lagerpositionSoll.create({
                data: { code: parsed.data.code, inventarTyp: parsed.data.inventarTyp },
            });
            await tx.auditTrail.create({
                data: {
                    userId: user.id,
                    aktion: "lagerposition_hinzugefuegt",
                    entitaet: "lagerposition_soll",
                    referenzId: parsed.data.code,
                    details: JSON.stringify({ inventarTyp: parsed.data.inventarTyp }),
                },
            });
            return true;
        });
        if (!result) return { success: false, error: "Diese Lagerposition existiert bereits. Bitte die Zuordnung oder den Status in der Liste bearbeiten." };
        revalidatePath("/lagerpositionen");
        revalidatePath("/scan");
        return { success: true };
    } catch (error) {
        console.error("Lagerposition konnte nicht hinzugefügt werden:", error instanceof Error ? error.name : "unbekannt");
        return { success: false, error: "Lagerposition konnte nicht gespeichert werden." };
    }
}

export async function assignLagerpositionTyp(input: unknown) {
    const parsed = lagerpositionAssignSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    let user;
    try {
        user = await requireAdminUser();
    } catch {
        return { success: false, error: "Nur Admins können Lagerpositionen verwalten." };
    }
    try {
        const changed = await prisma.$transaction(async (tx) => {
            const existing = await tx.lagerpositionSoll.findUnique({ where: { code: parsed.data.code } });
            if (!existing || existing.inventarTyp === parsed.data.inventarTyp) return false;
            const result = await tx.lagerpositionSoll.updateMany({
                where: { code: parsed.data.code, inventarTyp: existing.inventarTyp },
                data: {
                    inventarTyp: parsed.data.inventarTyp,
                    // Nur erstmals zugeordnete Positionen werden automatisch aktiviert.
                    aktiv: existing.inventarTyp === null ? true : existing.aktiv,
                    deaktiviertAm: existing.inventarTyp === null ? null : existing.deaktiviertAm,
                },
            });
            if (!result.count) return false;
            await tx.auditTrail.create({
                data: {
                    userId: user.id,
                    aktion: "lagerposition_typ_geaendert",
                    entitaet: "lagerposition_soll",
                    referenzId: parsed.data.code,
                    details: JSON.stringify({
                        vorherigerTyp: existing.inventarTyp,
                        inventarTyp: parsed.data.inventarTyp,
                    }),
                },
            });
            return true;
        });
        if (!changed) return { success: false, error: "Position nicht gefunden, unverändert oder inzwischen bearbeitet." };
        revalidatePath("/lagerpositionen");
        revalidatePath("/scan");
        return { success: true };
    } catch (error) {
        console.error("Lagerpositions-Typ konnte nicht geändert werden:", error instanceof Error ? error.name : "unbekannt");
        return { success: false, error: "Inventartyp konnte nicht gespeichert werden." };
    }
}

export async function setLagerpositionStatus(input: unknown) {
    const parsed = lagerpositionStatusSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    let user;
    try {
        user = await requireAdminUser();
    } catch {
        return { success: false, error: "Nur Admins können Lagerpositionen verwalten." };
    }
    try {
        const changed = await prisma.$transaction(async (tx) => {
            const result = await tx.lagerpositionSoll.updateMany({
                where: {
                    code: parsed.data.code,
                    aktiv: !parsed.data.aktiv,
                    ...(parsed.data.aktiv ? { inventarTyp: { not: null } } : {}),
                },
                data: {
                    aktiv: parsed.data.aktiv,
                    deaktiviertAm: parsed.data.aktiv ? null : new Date(),
                },
            });
            if (!result.count) return false;
            await tx.auditTrail.create({
                data: {
                    userId: user.id,
                    aktion: parsed.data.aktiv ? "lagerposition_reaktiviert" : "lagerposition_deaktiviert",
                    entitaet: "lagerposition_soll",
                    referenzId: parsed.data.code,
                },
            });
            return true;
        });
        if (!changed) return { success: false, error: "Position wurde geändert oder ist noch keinem Inventartyp zugeordnet." };
        revalidatePath("/lagerpositionen");
        revalidatePath("/scan");
        return { success: true };
    } catch (error) {
        console.error("Lagerposition konnte nicht geändert werden:", error instanceof Error ? error.name : "unbekannt");
        return { success: false, error: "Lagerposition konnte nicht geändert werden." };
    }
}
