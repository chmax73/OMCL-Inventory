/**
 * Inventar Abschliessen Actions
 * -----------------------------
 * Server Actions zum Abschliessen eines Inventars.
 * Prüft Voraussetzungen und markiert das Inventar als abgeschlossen.
 */

"use server";

import { prisma } from "@/lib/prisma";
import { requireAdminUser } from "@/lib/auth/identity";
import { OK_SCAN_WHERE, SCANNABLE_SOLL_WHERE } from "@/lib/inventory-progress";
import { getCloseWarnings } from "@/lib/inventory-close-policy";
import { revalidatePath } from "next/cache";

// Typ für den Abschluss-Status
export type AbschlussStatus = {
    canClose: boolean;
    reasons: string[];
    stats: {
        sollWaren: number;
        istScans: number;
        lagerplaetzeTotal: number;
        lagerplaetzeUeberprueft: number;
        abweichungenTotal: number;
        abweichungenOffen: number;
    };
};

// Prüfen ob Inventar abgeschlossen werden kann
export async function getAbschlussStatus(inventarId: string): Promise<AbschlussStatus> {
    await requireAdminUser();

    // Statistiken laden
    const [inventar, sollWaren, istScans, abweichungen, lagerplaetzeUeberprueft] = await Promise.all([
        prisma.inventar.findFirst({
            where: { id: inventarId, abgeschlossen: false, archiviert: false },
            select: { id: true },
        }),
        prisma.wareSoll.count({ where: { inventarId, ...SCANNABLE_SOLL_WHERE } }),
        prisma.wareIst.count({ where: { inventarId, ...OK_SCAN_WHERE } }),
        prisma.abweichung.findMany({
            where: { inventarId },
            select: { status: true },
        }),
        prisma.lagerplatzUeberprueft.count({ where: { inventarId } }),
    ]);

    // Anzahl Lagerplätze ermitteln
    const lagerplaetze = await prisma.wareSoll.findMany({
        where: { inventarId, ...SCANNABLE_SOLL_WHERE },
        select: { lagerplatzCode: true },
        distinct: ["lagerplatzCode"],
    });
    const lagerplaetzeTotal = lagerplaetze.length;

    const abweichungenTotal = abweichungen.length;
    const abweichungenOffen = abweichungen.filter(a => a.status === "offen").length;

    const stats = {
        sollWaren,
        istScans,
        lagerplaetzeTotal,
        lagerplaetzeUeberprueft,
        abweichungenTotal,
        abweichungenOffen,
    };

    const reasons = getCloseWarnings(stats);

    return {
        canClose: !!inventar,
        reasons,
        stats,
    };
}

// Inventar abschliessen
export async function closeInventar(inventarId: string): Promise<{ success: boolean; error?: string }> {
    let user;
    try {
        user = await requireAdminUser();
    } catch {
        return { success: false, error: "Nur angemeldete Admins koennen Inventare abschliessen." };
    }

    try {
        const inventar = await prisma.inventar.findFirst({
            where: { id: inventarId, abgeschlossen: false, archiviert: false },
            select: { id: true },
        });
        if (!inventar) {
            return { success: false, error: "Nur offene, nicht archivierte Inventare koennen abgeschlossen werden." };
        }

        // Offene Punkte sind fuer Admins eine Warnung, kein Abschluss-Verbot.
        const status = await getAbschlussStatus(inventarId);

        if (!status.canClose) {
            return { success: false, error: "Inventar wurde bereits abgeschlossen oder archiviert." };
        }

        // Status und Audit-Protokoll werden gemeinsam gespeichert oder gar nicht.
        const updated = await prisma.$transaction(async (tx) => {
            const result = await tx.inventar.updateMany({
                where: { id: inventarId, abgeschlossen: false, archiviert: false },
                data: { abgeschlossen: true, abgeschlossenAm: new Date() },
            });
            if (result.count === 0) return false;
            await tx.auditTrail.create({
                data: {
                    userId: user.id,
                    aktion: "inventar_abgeschlossen",
                    entitaet: "inventar",
                    referenzId: inventarId,
                    inventarId,
                    details: JSON.stringify({
                        ...status.stats,
                        vorzeitigAbgeschlossen: status.reasons.length > 0,
                        offenePunkte: status.reasons,
                    }),
                },
            });
            return true;
        });
        if (!updated) return { success: false, error: "Inventar wurde bereits abgeschlossen oder archiviert." };

        revalidatePath("/");
        revalidatePath("/scan");
        revalidatePath("/abweichungen");

        return { success: true };
    } catch (error) {
        console.error("Fehler beim Abschliessen:", error instanceof Error ? error.name : "unbekannt");
        return { success: false, error: "Inventar konnte nicht abgeschlossen werden" };
    }
}
