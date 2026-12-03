/**
 * Abweichungen Actions
 * --------------------
 * Server Actions für die Abweichungen-Seite.
 * Lädt alle Abweichungen und ermöglicht Bestätigung/Kommentierung.
 */

"use server";

import { prisma } from "@/lib/prisma";
import { combineOpenInventarAbweichungen } from "@/lib/abweichung-overview";
import { getReconciliationReason } from "@/lib/abweichung-reconciliation";
import { requireAuthenticatedAppUser } from "@/lib/auth/identity";
import { canChangeAbweichungStatus, confirmAbweichungSchema, discardAbweichungSchema, reopenAbweichungSchema } from "@/lib/abweichung-validation";
import { revalidatePath } from "next/cache";
import { AbweichungStatus, AbweichungTyp, ScanTyp, BearbStatus, type InventarTyp, type Prisma } from "@prisma/client";

// Typ für eine Abweichung in der Liste
export type AbweichungItem = {
    id: string;
    primarschluessel: string;
    typ: AbweichungTyp;
    status: AbweichungStatus;
    kommentar: string | null;
    bestaetigtAm: Date | null;
    bestaetigtDurch: string | null;
    lagerplatzCode: string | null;
    bezeichnung: string | null;
};

export type OpenAbweichungItem = AbweichungItem & { inventarTyp: InventarTyp };

// Alle Abweichungen für ein Inventar laden
export async function getAbweichungen(inventarId: string): Promise<AbweichungItem[]> {
    await requireAuthenticatedAppUser();

    const abweichungen = await prisma.abweichung.findMany({
        where: { inventarId },
        include: {
            bestaetigtDurch: {
                select: { name: true },
            },
        },
        orderBy: { typ: "asc" },
    });
    if (abweichungen.length === 0) return [];
    const barcodes = abweichungen.map((abweichung) => abweichung.primarschluessel);

    // Zusätzliche Infos aus SOLL-Waren laden
    const sollWaren = await prisma.wareSoll.findMany({
        where: { inventarId, primarschluessel: { in: barcodes } },
        select: {
            primarschluessel: true,
            lagerplatzCode: true,
            bezeichnung: true,
        },
    });
    const sollMap = new Map(sollWaren.map(s => [s.primarschluessel, s]));

    // IST-Waren für NEU-Abweichungen laden
    const istWaren = await prisma.wareIst.findMany({
        where: { inventarId, primarschluessel: { in: barcodes } },
        select: {
            primarschluessel: true,
            lagerplatzCode: true,
        },
    });
    const istMap = new Map(istWaren.map(i => [i.primarschluessel, i]));

    return abweichungen.map(a => {
        const soll = sollMap.get(a.primarschluessel);
        const ist = istMap.get(a.primarschluessel);

        return {
            id: a.id,
            primarschluessel: a.primarschluessel,
            typ: a.typ,
            status: a.status,
            kommentar: a.kommentar,
            bestaetigtAm: a.bestaetigtAm,
            bestaetigtDurch: a.bestaetigtDurch?.name || null,
            lagerplatzCode: soll?.lagerplatzCode || ist?.lagerplatzCode || null,
            bezeichnung: soll?.bezeichnung || null,
        };
    });
}

// Die Menue-Seite zeigt Abweichungen aller gleichzeitig offenen Inventare.
export async function getOpenAbweichungen(): Promise<{ inventareCount: number; abweichungen: OpenAbweichungItem[] }> {
    await requireAuthenticatedAppUser();
    const inventare = await prisma.inventar.findMany({
        where: { abgeschlossen: false, archiviert: false },
        select: { id: true, typ: true },
        orderBy: { erstelltAm: "desc" },
    });
    const listen = await Promise.all(inventare.map((inventar) => getAbweichungen(inventar.id)));
    return {
        inventareCount: inventare.length,
        abweichungen: combineOpenInventarAbweichungen(inventare, listen),
    };
}

type ReconciliationCandidate = {
    id: string;
    inventarId: string;
    primarschluessel: string;
    sollLagerplatz: string;
    grund: string;
};

async function findReconciliationCandidates(
    tx: Pick<Prisma.TransactionClient, "inventar" | "abweichung" | "wareSoll" | "wareIst">,
    inventarId?: string
): Promise<ReconciliationCandidate[]> {
    const inventare = await tx.inventar.findMany({
        where: { abgeschlossen: false, archiviert: false, ...(inventarId ? { id: inventarId } : {}) },
        select: { id: true },
    });
    const ids = inventare.map(i => i.id);
    if (ids.length === 0) return [];
    const abweichungen = await tx.abweichung.findMany({
        where: {
            inventarId: { in: ids },
            status: AbweichungStatus.offen,
            typ: { in: [AbweichungTyp.fehlend, AbweichungTyp.falsch] },
        },
        select: { id: true, inventarId: true, primarschluessel: true, typ: true, status: true },
    });
    if (abweichungen.length === 0) return [];
    const barcodes = [...new Set(abweichungen.map(a => a.primarschluessel))];
    const [sollWaren, istWaren] = await Promise.all([
        tx.wareSoll.findMany({
            where: { inventarId: { in: ids }, primarschluessel: { in: barcodes }, bearbStatus: { not: BearbStatus.vernichtet } },
            select: { inventarId: true, primarschluessel: true, lagerplatzCode: true },
        }),
        tx.wareIst.findMany({
            where: { inventarId: { in: ids }, primarschluessel: { in: barcodes }, scanTyp: ScanTyp.ok },
            select: { inventarId: true, primarschluessel: true, lagerplatzCode: true },
        }),
    ]);
    const key = (inventar: string, barcode: string) => JSON.stringify([inventar, barcode]);
    const sollMap = new Map(sollWaren.map(w => [key(w.inventarId, w.primarschluessel), w.lagerplatzCode]));
    const istSet = new Set(istWaren.map(w => JSON.stringify([w.inventarId, w.primarschluessel, w.lagerplatzCode])));
    return abweichungen.flatMap(a => {
        const itemKey = key(a.inventarId, a.primarschluessel);
        const sollCode = sollMap.get(itemKey) ?? null;
        const grund = getReconciliationReason({
            typ: a.typ,
            status: a.status,
            sollLagerplatz: sollCode,
            validOkAtSoll: sollCode ? istSet.has(JSON.stringify([a.inventarId, a.primarschluessel, sollCode])) : false,
        });
        return grund && sollCode
            ? [{ id: a.id, inventarId: a.inventarId, primarschluessel: a.primarschluessel, sollLagerplatz: sollCode, grund }]
            : [];
    });
}

// Nur Vorschau, ohne Status- oder Inventurdaten zu aendern.
export async function previewGefundeneAbweichungen(
    inventarId?: string
): Promise<Omit<ReconciliationCandidate, "grund">[]> {
    await requireAuthenticatedAppUser();
    return (await findReconciliationCandidates(prisma, inventarId))
        .map(({ id, inventarId: inventory, primarschluessel, sollLagerplatz }) =>
            ({ id, inventarId: inventory, primarschluessel, sollLagerplatz }));
}

export async function reconcileGefundeneAbweichungen(
    inventarId: string | undefined,
    approvedIds: string[]
): Promise<{ success: boolean; count?: number; error?: string }> {
    let user;
    try {
        user = await requireAuthenticatedAppUser();
    } catch {
        return { success: false, error: "Bitte zuerst mit einem aktiven Konto anmelden." };
    }
    try {
        if (!Array.isArray(approvedIds) || approvedIds.length === 0 || approvedIds.length > 1000 ||
            approvedIds.some(id => typeof id !== "string")) {
            return { success: false, error: "Bitte die angezeigten Abweichungen zuerst prüfen." };
        }
        const approvedSet = new Set(approvedIds);
        const { count, inventare } = await prisma.$transaction(async tx => {
            const candidates = await findReconciliationCandidates(tx, inventarId);
            let count = 0;
            const inventare = new Set<string>();
            for (const candidate of candidates) {
                if (!approvedSet.has(candidate.id)) continue;
                const updated = await tx.abweichung.updateMany({
                    where: {
                        id: candidate.id,
                        status: AbweichungStatus.offen,
                        inventar: { is: { abgeschlossen: false, archiviert: false } },
                    },
                    data: { status: AbweichungStatus.verworfen, kommentar: candidate.grund, bestaetigtDurchId: null, bestaetigtAm: null },
                });
                if (!updated.count) continue;
                count++;
                inventare.add(candidate.inventarId);
                await tx.auditTrail.create({
                    data: {
                        inventarId: candidate.inventarId,
                        userId: user.id,
                        aktion: "abweichung_automatisch_verworfen",
                        entitaet: "abweichung",
                        referenzId: candidate.id,
                        details: JSON.stringify({ primarschluessel: candidate.primarschluessel, grund: candidate.grund }),
                    },
                });
            }
            return { count, inventare: [...inventare] };
        }, { timeout: 60_000 });
        revalidatePath("/abweichungen");
        revalidatePath("/");
        for (const id of inventare) revalidatePath(`/inventar/${id}/abweichungen`);
        return { success: true, count };
    } catch (error) {
        console.error("Abweichungsabgleich fehlgeschlagen:", error instanceof Error ? error.name : "unbekannt");
        return { success: false, error: "Abgleich konnte nicht durchgeführt werden." };
    }
}

async function changeAbweichungStatus(
    abweichungId: string,
    status: AbweichungStatus,
    kommentar: string | null
): Promise<{ success: boolean; error?: string }> {
    let user;
    try {
        user = await requireAuthenticatedAppUser();
    } catch {
        return { success: false, error: "Bitte mit einem aktiven Konto anmelden, um Abweichungen zu bearbeiten." };
    }

    try {
        const abweichung = await prisma.abweichung.findUnique({
            where: { id: abweichungId },
            select: { inventarId: true, primarschluessel: true, status: true },
        });
        if (!abweichung) return { success: false, error: "Abweichung nicht gefunden." };
        if (!canChangeAbweichungStatus(abweichung.status, status)) {
            return { success: false, error: "Dieser Statuswechsel ist nicht möglich. Bitte die Abweichung zuerst wieder eröffnen." };
        }

        const updated = await prisma.$transaction(async (tx) => {
            const result = await tx.abweichung.updateMany({
                where: {
                    id: abweichungId,
                    status: abweichung.status,
                    inventar: { is: { abgeschlossen: false, archiviert: false } },
                },
                data: {
                    status,
                    bestaetigtDurchId: status === AbweichungStatus.bestaetigt ? user.id : null,
                    bestaetigtAm: status === AbweichungStatus.bestaetigt ? new Date() : null,
                    kommentar: status === AbweichungStatus.offen ? null : kommentar,
                },
            });
            if (result.count === 0) return false;
            await tx.auditTrail.create({
                data: {
                    userId: user.id,
                    aktion: status === AbweichungStatus.offen
                        ? "abweichung_wiedereroeffnet"
                        : status === AbweichungStatus.verworfen
                            ? "abweichung_verworfen"
                            : "abweichung_bestaetigt",
                    entitaet: "abweichung",
                    referenzId: abweichungId,
                    inventarId: abweichung.inventarId,
                    details: JSON.stringify({
                        primarschluessel: abweichung.primarschluessel,
                        vorherigerStatus: abweichung.status,
                        status,
                        kommentar,
                    }),
                },
            });
            return true;
        });
        if (!updated) {
            return { success: false, error: "Status wurde inzwischen geändert oder das Inventar ist abgeschlossen." };
        }

        revalidatePath("/abweichungen");
        revalidatePath(`/inventar/${abweichung.inventarId}/abweichungen`);
        revalidatePath("/");
        return { success: true };
    } catch (error) {
        console.error("Fehler beim Ändern des Abweichungsstatus:", error instanceof Error ? error.name : "unbekannt");
        return { success: false, error: "Abweichungsstatus konnte nicht geändert werden." };
    }
}

export async function confirmAbweichung(abweichungId: string, kommentar: string | null) {
    const parsed = confirmAbweichungSchema.safeParse({ abweichungId, kommentar });
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message };
    return changeAbweichungStatus(parsed.data.abweichungId, AbweichungStatus.bestaetigt, parsed.data.kommentar);
}

export async function discardAbweichung(abweichungId: string, kommentar: string) {
    const parsed = discardAbweichungSchema.safeParse({ abweichungId, kommentar });
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message };
    return changeAbweichungStatus(parsed.data.abweichungId, AbweichungStatus.verworfen, parsed.data.kommentar);
}

export async function reopenAbweichung(abweichungId: string) {
    const parsed = reopenAbweichungSchema.safeParse({ abweichungId });
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message };
    return changeAbweichungStatus(parsed.data.abweichungId, AbweichungStatus.offen, null);
}

// Statistik für Abweichungen
export async function getAbweichungStats(inventarId: string): Promise<{
    total: number;
    bestaetigt: number;
    verworfen: number;
    offen: number;
    nachTyp: { typ: AbweichungTyp; count: number }[];
}> {
    await requireAuthenticatedAppUser();

    const abweichungen = await prisma.abweichung.findMany({
        where: { inventarId },
        select: {
            typ: true,
            status: true,
        },
    });

    const total = abweichungen.length;
    const bestaetigt = abweichungen.filter(a => a.status === AbweichungStatus.bestaetigt).length;
    const verworfen = abweichungen.filter(a => a.status === AbweichungStatus.verworfen).length;
    const offen = total - bestaetigt - verworfen;

    // Nach Typ gruppieren
    const typCounts = new Map<AbweichungTyp, number>();
    for (const a of abweichungen) {
        typCounts.set(a.typ, (typCounts.get(a.typ) || 0) + 1);
    }

    const nachTyp = Array.from(typCounts.entries()).map(([typ, count]) => ({ typ, count }));

    return { total, bestaetigt, verworfen, offen, nachTyp };
}
