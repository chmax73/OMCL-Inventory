/**
 * Scan Actions
 * ------------
 * Server Actions für die Scan-Seite.
 * Lädt Lagerplätze, SOLL-Waren und speichert IST-Scans.
 */

"use server";

import { prisma } from "@/lib/prisma";
import { requireAuthenticatedAppUser } from "@/lib/auth/identity";
import { isValidBarcode } from "@/lib/barcode-validation";
import { isSubstanceInventory } from "@/lib/inventory-types";
import { OK_SCAN_WHERE, SCANNABLE_SOLL_WHERE } from "@/lib/inventory-progress";
import { getFoundWareError } from "@/lib/manual-confirmation";
import { getIdleSigningSecret } from "@/lib/auth/idle-session";
import { getRelocatedWareError, isValidFundort, signRelocationOffer, verifyRelocationOffer } from "@/lib/relocated-ware";
import { getWrongInventoryScanResult, getWrongLocationScanResult, NON_WRONG_SCAN_WHERE } from "@/lib/scan-location";
import { revalidatePath } from "next/cache";
import { ScanTyp, BearbStatus, InventarTyp, AbweichungTyp, AbweichungStatus } from "@prisma/client";

// Typ für das aktive Inventar
export type ActiveInventar = {
    id: string;
    typ: InventarTyp;
    erstelltAm: Date;
    sollWarenCount: number;
    istWarenCount: number;
};

// Typ für einen Lagerplatz mit Statistik
export type LagerplatzInfo = {
    code: string;
    raum: string | null;
    sollCount: number;
    istCount: number;
    completed: boolean;
    ueberprueft: boolean; // true wenn Lagerplatz als überprüft markiert
};

// Typ für eine Ware (SOLL oder NEU gefunden)
export type SollWare = {
    id: string;
    primarschluessel: string;
    bezeichnung: string | null;
    temperatur: string | null;
    gescannt: boolean;
    scanTyp: ScanTyp | null;
    isNeu: boolean; // true wenn nicht im SOLL-Bestand
    manuellBestaetigt: boolean;
};

// Typ für das Scan-Ergebnis
export type ScanResult = {
    success: boolean;
    scanTyp?: ScanTyp;
    message?: string;
    error?: string;
    moveConfirmation?: {
        inventarId: string;
        sollWareId: string;
        fundortCode: string;
        sollLagerplatzCode: string;
        primarschluessel: string;
        token: string;
    };
};

// Bei parallelen Inventaren muss die Person den Typ bewusst auswaehlen.
export async function getOpenInventareForScan(): Promise<{ id: string; typ: InventarTyp }[]> {
    await requireAuthenticatedAppUser();
    return prisma.inventar.findMany({
        where: { abgeschlossen: false, archiviert: false },
        select: { id: true, typ: true },
        orderBy: { erstelltAm: "desc" },
    });
}

// Inventar ausschliesslich per ID laden, nie ein beliebiges offenes auswaehlen.
export async function getActiveInventar(inventarId: string): Promise<ActiveInventar | null> {
    await requireAuthenticatedAppUser();

    const inventar = await prisma.inventar.findFirst({
        where: { id: inventarId, abgeschlossen: false, archiviert: false },
        include: { _count: { select: { sollWaren: { where: SCANNABLE_SOLL_WHERE } } } },
    });

    if (!inventar) return null;

    // Nur OK-Scans zählen (nicht NEU oder FALSCH)
    const okScansCount = await prisma.wareIst.count({
        where: {
            inventarId: inventar.id,
            ...OK_SCAN_WHERE,
        },
    });

    return {
        id: inventar.id,
        typ: inventar.typ,
        erstelltAm: inventar.erstelltAm,
        sollWarenCount: inventar._count.sollWaren,
        istWarenCount: okScansCount,
    };
}

// Alle Lagerplätze mit Statistik laden
export async function getLagerplaetze(inventarId: string): Promise<LagerplatzInfo[]> {
    await requireAuthenticatedAppUser();

    const inventar = await prisma.inventar.findFirst({
        where: { id: inventarId, abgeschlossen: false, archiviert: false },
        select: { typ: true },
    });
    if (!inventar) return [];

    // Alle SOLL-Waren gruppiert nach Lagerplatz (ohne vernichtete)
    const sollWaren = await prisma.wareSoll.findMany({
        where: {
            inventarId,
            ...SCANNABLE_SOLL_WHERE,
        },
        select: {
            lagerplatzCode: true,
            raum: true,
        },
    });

    // Nur OK-Scans zählen (nicht NEU oder FALSCH)
    const istWaren = await prisma.wareIst.findMany({
        where: {
            inventarId,
            scanTyp: ScanTyp.ok,
        },
        select: {
            lagerplatzCode: true,
        },
    });
    // Überprüfte Lagerplätze laden
    const ueberpruefteLagerplaetze = await prisma.lagerplatzUeberprueft.findMany({
        where: { inventarId },
        select: { lagerplatzCode: true },
    });
    const ueberprueftSet = new Set(ueberpruefteLagerplaetze.map(u => u.lagerplatzCode));
    const aktivePositionen = await prisma.lagerpositionSoll.findMany({
        where: { aktiv: true, inventarTyp: inventar.typ },
        select: { code: true },
    });

    // Lagerplätze aggregieren
    const lagerplaetzeMap = new Map<string, LagerplatzInfo>();

    for (const { code } of aktivePositionen) {
        lagerplaetzeMap.set(code, {
            code,
            raum: null,
            sollCount: 0,
            istCount: 0,
            completed: false,
            ueberprueft: ueberprueftSet.has(code),
        });
    }

    for (const soll of sollWaren) {
        const existing = lagerplaetzeMap.get(soll.lagerplatzCode);
        if (existing) {
            existing.sollCount++;
            existing.raum ??= soll.raum;
        } else {
            lagerplaetzeMap.set(soll.lagerplatzCode, {
                code: soll.lagerplatzCode,
                raum: soll.raum,
                sollCount: 1,
                istCount: 0,
                completed: false,
                ueberprueft: ueberprueftSet.has(soll.lagerplatzCode),
            });
        }
    }

    for (const ist of istWaren) {
        const existing = lagerplaetzeMap.get(ist.lagerplatzCode);
        if (existing) {
            existing.istCount++;
            existing.completed = existing.istCount >= existing.sollCount;
        }
    }

    // Eine bereits protokollierte Pruefung bleibt auch nach Deaktivierung des Codes sichtbar.
    for (const code of ueberprueftSet) {
        if (!lagerplaetzeMap.has(code)) {
            lagerplaetzeMap.set(code, {
                code, raum: null, sollCount: 0, istCount: 0, completed: false, ueberprueft: true,
            });
        }
    }

    // Als Array sortiert nach Code zurückgeben
    return Array.from(lagerplaetzeMap.values()).sort((a, b) =>
        a.code.localeCompare(b.code)
    );
}

// SOLL-Waren für einen Lagerplatz laden (inkl. NEU gefundene Waren)
export async function getSollWarenForLagerplatz(
    inventarId: string,
    lagerplatzCode: string
): Promise<SollWare[]> {
    await requireAuthenticatedAppUser();

    // Nur nicht-vernichtete SOLL-Waren laden
    const sollWaren = await prisma.wareSoll.findMany({
        where: {
            inventarId,
            lagerplatzCode,
            ...SCANNABLE_SOLL_WHERE,
        },
        orderBy: { primarschluessel: "asc" },
    });

    // IST-Scans für diesen Lagerplatz laden
    const istWaren = await prisma.wareIst.findMany({
        where: {
            inventarId,
            lagerplatzCode,
            ...NON_WRONG_SCAN_WHERE,
        },
        select: {
            id: true,
            primarschluessel: true,
            scanTyp: true,
        },
    });
    const manualEntries = istWaren.length > 0
        ? await prisma.auditTrail.findMany({
            where: {
                inventarId,
                aktion: "ware_manuell_bestaetigt",
                referenzId: { in: istWaren.map((ist) => ist.id) },
            },
            select: { referenzId: true },
        })
        : [];
    const manualScanIds = new Set(manualEntries.map((entry) => entry.referenzId));

    // Map für schnellen Lookup
    const istMap = new Map(istWaren.map((i) => [i.primarschluessel, { scanTyp: i.scanTyp, id: i.id }]));

    // SOLL-Waren mit Scan-Status
    const result: SollWare[] = sollWaren.map((soll) => ({
        id: soll.id,
        primarschluessel: soll.primarschluessel,
        bezeichnung: soll.bezeichnung,
        temperatur: soll.temperatur,
        gescannt: istMap.has(soll.primarschluessel),
        scanTyp: istMap.get(soll.primarschluessel)?.scanTyp || null,
        isNeu: false,
        manuellBestaetigt: manualScanIds.has(istMap.get(soll.primarschluessel)?.id ?? ""),
    }));

    // NEU gefundene Waren hinzufügen (nicht im SOLL-Bestand)
    const sollPrimarschluessel = new Set(sollWaren.map((s) => s.primarschluessel));
    for (const ist of istWaren) {
        if (!sollPrimarschluessel.has(ist.primarschluessel)) {
            result.push({
                id: ist.id,
                primarschluessel: ist.primarschluessel,
                bezeichnung: null,
                temperatur: null,
                gescannt: true,
                scanTyp: ist.scanTyp,
                isNeu: true,
                manuellBestaetigt: false,
            });
        }
    }

    return result;
}

// Beide Erfassungswege sperren dieselbe SOLL-Zeile, damit parallele Klicks/Scans nicht doppelt zählen.
async function recordFoundWare(
    inventarId: string,
    lagerplatzCode: string,
    sollWareId: string,
    user: { id: string },
    manual: boolean
): Promise<ScanResult> {
    const result = await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM ware_soll WHERE id = ${sollWareId} FOR UPDATE
        `;
        const ware = locked.length > 0
            ? await tx.wareSoll.findUnique({
                where: { id: sollWareId },
                select: { inventarId: true, lagerplatzCode: true, bearbStatus: true, primarschluessel: true },
            })
            : null;
        const inventoryOpen = await tx.inventar.findFirst({
            where: { id: inventarId, abgeschlossen: false, archiviert: false },
            select: { id: true },
        });
        const locationChecked = await tx.lagerplatzUeberprueft.findUnique({
            where: { inventarId_lagerplatzCode: { inventarId, lagerplatzCode } },
            select: { id: true },
        });
        const existing = ware && await tx.wareIst.findFirst({
            where: { inventarId, primarschluessel: ware.primarschluessel, ...NON_WRONG_SCAN_WHERE },
            select: { id: true },
        });
        const error = getFoundWareError({
            inventoryOpen: !!inventoryOpen,
            ware,
            inventarId,
            lagerplatzCode,
            locationChecked: !!locationChecked,
            alreadyRecorded: !!existing,
        });
        if (error || !ware) return { success: false, error: error ?? "Ware nicht gefunden." };

        const scan = await tx.wareIst.create({
            data: {
                inventarId,
                lagerplatzCode,
                primarschluessel: ware.primarschluessel,
                userId: user.id,
                scanTyp: ScanTyp.ok,
            },
        });
        if (manual) {
            await tx.auditTrail.create({
                data: {
                    inventarId,
                    userId: user.id,
                    aktion: "ware_manuell_bestaetigt",
                    entitaet: "ware_ist",
                    referenzId: scan.id,
                    details: JSON.stringify({
                        sollWareId,
                        primarschluessel: ware.primarschluessel,
                        lagerplatzCode,
                    }),
                },
            });
        }
        return {
            success: true,
            scanTyp: ScanTyp.ok,
            message: manual ? "Ware manuell bestätigt" : "Ware erfolgreich erfasst",
        };
    }, { timeout: 10_000 });

    if (result.success) {
        revalidatePath("/");
        revalidatePath("/abweichungen");
    }
    return result;
}

// Nur ein ausdruecklich bestaetigtes Verschieben erfasst einen gueltigen IST-Scan.
export async function confirmRelocatedWare(
    inventarId: string,
    sollWareId: string,
    fundortCode: string,
    token: string
): Promise<ScanResult> {
    let user;
    try {
        user = await requireAuthenticatedAppUser();
    } catch {
        return { success: false, error: "Bitte zuerst mit einem aktiven Konto anmelden." };
    }

    try {
        if (!verifyRelocationOffer(token, {
            userId: user.id, inventarId, sollWareId, fundortCode,
        }, Date.now(), getIdleSigningSecret())) {
            return { success: false, error: "Bitte den Barcode am Fundort erneut scannen und die Verschiebung bestätigen." };
        }
        const result = await prisma.$transaction(async (tx) => {
            const locked = await tx.$queryRaw<{ id: string }[]>`
                SELECT id FROM ware_soll WHERE id = ${sollWareId} FOR UPDATE
            `;
            const ware = locked.length > 0
                ? await tx.wareSoll.findUnique({
                    where: { id: sollWareId },
                    select: { inventarId: true, primarschluessel: true, lagerplatzCode: true, bearbStatus: true },
                })
                : null;
            const [inventar, fundortWare, fundortPosition, existing] = await Promise.all([
                tx.inventar.findFirst({
                    where: { id: inventarId, abgeschlossen: false, archiviert: false },
                    select: { id: true, typ: true },
                }),
                tx.wareSoll.findFirst({
                    where: { inventarId, lagerplatzCode: fundortCode, ...SCANNABLE_SOLL_WHERE },
                    select: { id: true },
                }),
                tx.lagerpositionSoll.findUnique({
                    where: { code: fundortCode },
                    select: { aktiv: true, inventarTyp: true },
                }),
                ware ? tx.wareIst.findFirst({
                    where: { inventarId, primarschluessel: ware.primarschluessel, ...NON_WRONG_SCAN_WHERE },
                    select: { id: true },
                }) : Promise.resolve(null),
            ]);
            const error = getRelocatedWareError({
                inventoryOpen: !!inventar,
                ware,
                inventarId,
                fundortCode,
                fundortExists: isValidFundort({
                    hasSollWare: !!fundortWare,
                    position: fundortPosition,
                    inventarTyp: inventar?.typ ?? null,
                }),
                alreadyRecorded: !!existing,
            });
            if (error || !ware) return { success: false, error: error ?? "Ware nicht gefunden." };

            const scan = await tx.wareIst.create({
                data: {
                    inventarId,
                    primarschluessel: ware.primarschluessel,
                    lagerplatzCode: ware.lagerplatzCode,
                    userId: user.id,
                    scanTyp: ScanTyp.ok,
                },
            });
            await tx.auditTrail.create({
                data: {
                    inventarId,
                    userId: user.id,
                    aktion: "ware_nach_fehlort_verschoben",
                    entitaet: "ware_ist",
                    referenzId: scan.id,
                    details: JSON.stringify({
                        sollWareId,
                        primarschluessel: ware.primarschluessel,
                        fundortCode,
                        sollLagerplatzCode: ware.lagerplatzCode,
                    }),
                },
            });
            const offeneAbweichungen = await tx.abweichung.findMany({
                where: {
                    inventarId,
                    primarschluessel: ware.primarschluessel,
                    status: AbweichungStatus.offen,
                    typ: { in: [AbweichungTyp.fehlend, AbweichungTyp.falsch] },
                },
                select: { id: true },
            });
            for (const abweichung of offeneAbweichungen) {
                const grund = `Nach Verschiebung von ${fundortCode} nach ${ware.lagerplatzCode} erfasst.`;
                await tx.abweichung.update({
                    where: { id: abweichung.id },
                    data: { status: AbweichungStatus.verworfen, kommentar: grund },
                });
                await tx.auditTrail.create({
                    data: {
                        inventarId,
                        userId: user.id,
                        aktion: "abweichung_verworfen_nach_verschiebung",
                        entitaet: "abweichung",
                        referenzId: abweichung.id,
                        details: JSON.stringify({ primarschluessel: ware.primarschluessel, grund }),
                    },
                });
            }
            return { success: true, scanTyp: ScanTyp.ok, message: `Ware am SOLL-Lagerplatz ${ware.lagerplatzCode} erfasst.` };
        }, { timeout: 10_000 });
        if (result.success) {
            revalidatePath("/");
            revalidatePath("/abweichungen");
            revalidatePath(`/inventar/${inventarId}/abweichungen`);
        }
        return result;
    } catch (error) {
        console.error("Verschiebung konnte nicht erfasst werden:", error instanceof Error ? error.name : "unbekannt");
        return { success: false, error: "Verschiebung konnte nicht erfasst werden. Bitte nochmals versuchen." };
    }
}

// Eine gelistete SOLL-Ware ohne Barcode-Erfassung physisch bestaetigen.
export async function confirmSollWareManually(
    inventarId: string,
    lagerplatzCode: string,
    sollWareId: string
): Promise<ScanResult> {
    let user;
    try {
        user = await requireAuthenticatedAppUser();
    } catch {
        return { success: false, error: "Bitte zuerst mit einem aktiven Konto anmelden." };
    }

    try {
        return await recordFoundWare(inventarId, lagerplatzCode, sollWareId, user, true);
    } catch (error) {
        console.error("Manuelle Bestätigung fehlgeschlagen:", error);
        return { success: false, error: "Manuelle Bestätigung fehlgeschlagen. Bitte nochmals versuchen." };
    }
}

// Barcode scannen und IST-Eintrag erstellen
export async function scanBarcode(
    inventarId: string,
    lagerplatzCode: string,
    barcode: string
): Promise<ScanResult> {
    let user;
    try {
        user = await requireAuthenticatedAppUser();
    } catch {
        return { success: false, error: "Bitte zuerst mit einem aktiven Konto anmelden." };
    }

    try {
        // Inventar-Typ laden für Barcode-Validierung
        const inventar = await prisma.inventar.findFirst({
            where: { id: inventarId, abgeschlossen: false, archiviert: false },
            select: { typ: true },
        });
        if (!inventar) return { success: false, error: "Kein offenes Inventar gefunden" };

        // Barcode-Format validieren (typ-abhängig)
        if (!isValidBarcode(barcode, inventar.typ)) {
            const erwartet = isSubstanceInventory(inventar.typ)
                ? "S-XXXX, S-XXXX-XXX oder S-XXXX-XXX-XX"
                : "M-XXXXXX";
            return {
                success: false,
                error: `Ungültiges Barcode-Format: "${barcode}". Erwartet: ${erwartet}`,
            };
        }

        // Prüfen ob bereits gescannt
        const existing = await prisma.wareIst.findFirst({
            where: {
                inventarId,
                primarschluessel: barcode,
                ...NON_WRONG_SCAN_WHERE,
            },
        });

        if (existing) {
            return {
                success: false,
                error: "Dieser Barcode wurde bereits gescannt",
            };
        }

        // Prüfen ob im SOLL-Bestand
        const sollWare = await prisma.wareSoll.findFirst({
            where: {
                inventarId,
                primarschluessel: barcode,
            },
        });

        let scanTyp: ScanTyp;
        let message: string;

        if (!sollWare) {
            if (isSubstanceInventory(inventar.typ)) {
                const otherWare = await prisma.wareSoll.findFirst({
                    where: {
                        primarschluessel: barcode,
                        inventarId: { not: inventarId },
                        inventar: {
                            is: {
                                abgeschlossen: false,
                                archiviert: false,
                                typ: { in: [InventarTyp.SUBSTANZEN, InventarTyp.CHEMIKALIEN_SAEULEN] },
                            },
                        },
                    },
                    select: { inventar: { select: { typ: true } } },
                });
                if (otherWare) return getWrongInventoryScanResult(otherWare.inventar.typ);
            }

            // Prüfen ob Barcode als "vernichtet" im SOLL-Bestand existiert (anderer Lagerplatz)
            const vernichtetWare = await prisma.wareSoll.findFirst({
                where: {
                    inventarId,
                    primarschluessel: barcode,
                    bearbStatus: BearbStatus.vernichtet,
                },
            });

            if (vernichtetWare) {
                // Vernichtet/Eliminiert → nur Meldung, KEINE Abweichung, KEIN IST-Eintrag
                const vernichtetLabel = isSubstanceInventory(inventar.typ) ? "Eliminiert" : "Vernichtet in LIMS";
                return {
                    success: true,
                    scanTyp: ScanTyp.neu,
                    message: `⚠️ ${vernichtetLabel} – kein Scan nötig`,
                };
            }

            // Nicht im SOLL = NEU (unerwartet gefunden)
            scanTyp = ScanTyp.neu;
            message = "Ware nicht im SOLL-Bestand - als NEU erfasst";

            // Abweichung erstellen
            await prisma.abweichung.create({
                data: {
                    inventarId,
                    primarschluessel: barcode,
                    typ: "neu",
                },
            });
        } else if (sollWare.bearbStatus === BearbStatus.vernichtet) {
            // Vernichtete/Eliminierte Ware am aktuellen Lagerplatz gescannt → nur Info
            const vernichtetLabel = isSubstanceInventory(inventar.typ) ? "Eliminiert" : "Vernichtet in LIMS";
            return {
                success: true,
                scanTyp: ScanTyp.neu,
                message: `⚠️ ${vernichtetLabel} – kein Scan nötig`,
            };
        } else {
            // Erst nach physischer Verschiebung und ausdruecklicher Bestaetigung zaehlen.
            const wrongLocation = getWrongLocationScanResult(sollWare.lagerplatzCode, lagerplatzCode);
            if (wrongLocation) return {
                ...wrongLocation,
                moveConfirmation: {
                    inventarId,
                    sollWareId: sollWare.id,
                    fundortCode: lagerplatzCode,
                    sollLagerplatzCode: sollWare.lagerplatzCode,
                    primarschluessel: sollWare.primarschluessel,
                    token: signRelocationOffer({
                        userId: user.id,
                        inventarId,
                        sollWareId: sollWare.id,
                        fundortCode: lagerplatzCode,
                    }, Date.now(), getIdleSigningSecret()),
                },
            };

            return await recordFoundWare(inventarId, lagerplatzCode, sollWare.id, user, false);
        }

        // IST-Eintrag erstellen
        await prisma.wareIst.create({
            data: {
                inventarId,
                primarschluessel: barcode,
                lagerplatzCode,
                userId: user.id,
                scanTyp,
            },
        });

        // Dashboard-Zaehler aktuell halten, ohne die laufende Scan-Seite neu zu laden.
        revalidatePath("/");
        return { success: true, scanTyp, message };
    } catch (error) {
        console.error("Fehler beim Scannen:", error);
        return { success: false, error: "Ein unerwarteter Fehler ist aufgetreten" };
    }
}

// Lagerplatz als überprüft markieren
export async function confirmLagerplatz(
    inventarId: string,
    lagerplatzCode: string
): Promise<{ success: boolean; error?: string; fehlendeWaren?: number }> {
    let user;
    try {
        user = await requireAuthenticatedAppUser();
    } catch {
        return { success: false, error: "Bitte zuerst mit einem aktiven Konto anmelden." };
    }

    try {
        const inventar = await prisma.inventar.findFirst({
            where: { id: inventarId, abgeschlossen: false, archiviert: false },
            select: { id: true },
        });
        if (!inventar) return { success: false, error: "Kein offenes Inventar gefunden" };

        // Prüfen ob bereits überprüft
        const existing = await prisma.lagerplatzUeberprueft.findUnique({
            where: {
                inventarId_lagerplatzCode: {
                    inventarId,
                    lagerplatzCode,
                },
            },
        });

        if (existing) {
            return { success: false, error: "Lagerplatz wurde bereits als überprüft markiert" };
        }

        // SOLL-Waren für diesen Lagerplatz laden (ohne vernichtete)
        const sollWaren = await prisma.wareSoll.findMany({
            where: {
                inventarId,
                lagerplatzCode,
                ...SCANNABLE_SOLL_WHERE,
            },
            select: { primarschluessel: true },
        });
        if (sollWaren.length === 0) {
            const gefundeneWare = await prisma.wareIst.count({
                where: { inventarId, lagerplatzCode, scanTyp: ScanTyp.neu },
            });
            if (!gefundeneWare) {
                return { success: false, error: "Leere Lagerposition bitte durch erneutes Scannen des Lagerplatzcodes prüfen." };
            }
        }

        // Bereits gescannte IST-Waren laden (nur OK-Scans zählen)
        const istWaren = await prisma.wareIst.findMany({
            where: {
                inventarId,
                lagerplatzCode,
                scanTyp: "ok",
            },
            select: { primarschluessel: true },
        });
        const gescannteSet = new Set(istWaren.map(i => i.primarschluessel));

        // Bereits existierende Abweichungen laden
        const existingAbweichungen = await prisma.abweichung.findMany({
            where: { inventarId },
            select: { primarschluessel: true },
        });
        const abweichungSet = new Set(existingAbweichungen.map(a => a.primarschluessel));

        // Fehlende Waren ermitteln (nicht gescannt und noch keine Abweichung)
        const fehlendeWaren = sollWaren.filter(
            s => !gescannteSet.has(s.primarschluessel) && !abweichungSet.has(s.primarschluessel)
        );

        // Abweichungen für fehlende Waren erstellen
        if (fehlendeWaren.length > 0) {
            await prisma.abweichung.createMany({
                data: fehlendeWaren.map(w => ({
                    inventarId,
                    primarschluessel: w.primarschluessel,
                    typ: "fehlend" as const,
                })),
            });
        }

        // Als überprüft markieren
        await prisma.lagerplatzUeberprueft.create({
            data: {
                inventarId,
                lagerplatzCode,
                ueberprueftVonId: user.id,
            },
        });

        // Audit-Log erstellen
        await prisma.auditTrail.create({
            data: {
                userId: user.id,
                aktion: "lagerplatz_ueberprueft",
                entitaet: "lagerplatz",
                referenzId: lagerplatzCode,
                inventarId,
                details: JSON.stringify({
                    lagerplatzCode,
                    fehlendeWaren: fehlendeWaren.length,
                }),
            },
        });

        // Cache invalidieren
        revalidatePath("/scan");
        revalidatePath("/abweichungen");

        return { success: true, fehlendeWaren: fehlendeWaren.length };
    } catch (error) {
        console.error("Fehler beim Bestätigen:", error);
        return { success: false, error: "Ein unerwarteter Fehler ist aufgetreten" };
    }
}

// Der zweite Scan eines leeren Lagerplatzes dokumentiert die physische Leerpruefung.
export async function confirmEmptyLagerplatz(
    inventarId: string,
    lagerplatzCode: string
): Promise<{ success: boolean; error?: string; fehlendeWaren?: number }> {
    let user;
    try {
        user = await requireAuthenticatedAppUser();
    } catch {
        return { success: false, error: "Bitte zuerst mit einem aktiven Konto anmelden." };
    }
    try {
        const result = await prisma.$transaction(async (tx) => {
            const inventar = await tx.inventar.findFirst({
                where: { id: inventarId, abgeschlossen: false, archiviert: false },
                select: { id: true, typ: true },
            });
            if (!inventar) return { success: false, error: "Inventar ist nicht mehr offen." };
            const position = await tx.lagerpositionSoll.findFirst({
                where: { code: lagerplatzCode, aktiv: true, inventarTyp: inventar.typ },
                select: { code: true },
            });
            if (!position) return { success: false, error: "Diese Lagerposition gehört nicht zur SOLL-Liste dieses Inventartyps." };
            const [sollCount, istCount] = await Promise.all([
                tx.wareSoll.count({ where: { inventarId, lagerplatzCode, ...SCANNABLE_SOLL_WHERE } }),
                tx.wareIst.count({ where: { inventarId, lagerplatzCode, ...NON_WRONG_SCAN_WHERE } }),
            ]);
            if (sollCount || istCount) {
                return { success: false, error: "Lagerposition enthält Ware und kann nicht als leer bestätigt werden." };
            }
            await tx.lagerplatzUeberprueft.create({
                data: { inventarId, lagerplatzCode, ueberprueftVonId: user.id },
            });
            await tx.auditTrail.create({
                data: {
                    inventarId,
                    userId: user.id,
                    aktion: "lagerposition_leer_bestaetigt",
                    entitaet: "lagerplatz",
                    referenzId: lagerplatzCode,
                    details: JSON.stringify({ lagerplatzCode, leer: true }),
                },
            });
            return { success: true, fehlendeWaren: 0 };
        });
        if (result.success) {
            revalidatePath("/scan");
            revalidatePath("/abweichungen");
        }
        return result;
    } catch (error) {
        console.error("Leere Lagerposition konnte nicht bestätigt werden:", error instanceof Error ? error.name : "unbekannt");
        return { success: false, error: "Leere Lagerposition wurde bereits geprüft oder konnte nicht gespeichert werden." };
    }
}

// Prüfen ob Lagerplatz überprüft wurde
export async function isLagerplatzUeberprueft(
    inventarId: string,
    lagerplatzCode: string
): Promise<boolean> {
    await requireAuthenticatedAppUser();

    const result = await prisma.lagerplatzUeberprueft.findUnique({
        where: {
            inventarId_lagerplatzCode: {
                inventarId,
                lagerplatzCode,
            },
        },
    });
    return !!result;
}

// Lagerplatz wiedereröffnen (Überprüft-Status entfernen)
export async function reopenLagerplatz(
    inventarId: string,
    lagerplatzCode: string
): Promise<{ success: boolean; error?: string }> {
    let user;
    try {
        user = await requireAuthenticatedAppUser();
    } catch {
        return { success: false, error: "Bitte zuerst mit einem aktiven Konto anmelden." };
    }

    try {
        const inventar = await prisma.inventar.findFirst({
            where: { id: inventarId, abgeschlossen: false, archiviert: false },
            select: { id: true },
        });
        if (!inventar) return { success: false, error: "Kein offenes Inventar gefunden" };

        await prisma.lagerplatzUeberprueft.delete({
            where: {
                inventarId_lagerplatzCode: {
                    inventarId,
                    lagerplatzCode,
                },
            },
        });

        // Audit-Log erstellen
        await prisma.auditTrail.create({
            data: {
                userId: user.id,
                aktion: "lagerplatz_wiedereroeffnet",
                entitaet: "lagerplatz",
                referenzId: lagerplatzCode,
                inventarId,
                details: JSON.stringify({ lagerplatzCode }),
            },
        });

        revalidatePath("/scan");
        return { success: true };
    } catch (error) {
        console.error("Fehler beim Wiedereröffnen:", error);
        return { success: false, error: "Lagerplatz konnte nicht wiedereröffnet werden" };
    }
}
