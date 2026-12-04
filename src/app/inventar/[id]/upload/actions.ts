/**
 * Excel Upload Actions
 * --------------------
 * Server Actions für den Upload und das Parsen von Excel-Dateien.
 * Die Excel-Datei enthält die SOLL-Daten aus dem LIMS.
 */

"use server";

import { prisma } from "@/lib/prisma";
import { requireAdminUser } from "@/lib/auth/identity";
import { canImportIntoInventory } from "@/lib/import-permission";
import { chemicalLocationSkipReason } from "@/lib/chemical-import";
import { isExcludedInventoryLocation } from "@/lib/inventory-import-locations";
import { getInventarLabel, isSubstanceInventory } from "@/lib/inventory-types";
import { revalidatePath } from "next/cache";
// xlsx wird dynamisch importiert um SSR-Fehler zu vermeiden (location is not defined)
import { WareTyp, BearbStatus, InventarTyp } from "@prisma/client";

// Typ für eine Zeile aus der Excel-Datei
type ExcelRow = {
    primarschluessel: string;
    lagerplatzCode: string;
    typ: WareTyp;
    raum?: string;
    bezeichnung?: string;
    temperatur?: string;
    expDatum?: Date;
    bearbStatus: BearbStatus;
};

// Typ für das Ergebnis des Uploads
export type UploadResult = {
    success: boolean;
    imported?: number;
    skipped?: number;
    skippedBestellt?: number;
    skippedNoLocation?: number;
    skippedRack?: number;
    skippedExcludedLocations?: number;
    vernichtet?: number;
    errors?: string[];
    error?: string;
    debug?: string;
};

// Erkennt den Bearbeitungsstatus aus dem Excel-Wert (Muster)
function detectBearbStatusMuster(value: unknown): BearbStatus | "bestellt" | null {
    if (!value) return null;
    const str = String(value).toLowerCase().trim();
    if (str.includes("vernichtet")) return BearbStatus.vernichtet;
    if (str.includes("bestellt")) return "bestellt";
    if (str.includes("freigabe")) return BearbStatus.freigabe;
    if (str.includes("erfasst")) return BearbStatus.erfasst;
    // Unbekannter Status → als erfasst behandeln
    return BearbStatus.erfasst;
}

// Erkennt den Lot-Status aus dem Excel-Wert (Substanzen)
// "geliefert", "freigegeben", "gesperrt", "in Prüfung" → importieren + scannen
// "eliminiert" → importieren, nur für Fehlermeldung (wie vernichtet)
// Alles andere → überspringen
function detectLotStatus(value: unknown): BearbStatus | "skip" | null {
    if (!value) return null;
    const str = String(value).toLowerCase().trim();
    if (str.includes("geliefert")) return BearbStatus.erfasst;
    if (str.includes("freigegeben")) return BearbStatus.erfasst;
    if (str.includes("gesperrt")) return BearbStatus.erfasst;
    if (str.includes("prüfung")) return BearbStatus.erfasst;
    if (str.includes("eliminiert")) return BearbStatus.vernichtet;
    // Unbekannter Lot-Status → überspringen
    return "skip";
}

// Erkennt den Warentyp anhand des Primärschlüssels
function detectWareTyp(primarschluessel: string): WareTyp {
    // M-XXXXXX = Muster, S-XXXX-XXX = Substanz
    if (primarschluessel.startsWith("M-")) {
        return WareTyp.muster;
    } else if (primarschluessel.startsWith("S-")) {
        return WareTyp.substanz;
    }
    // Fallback: Muster
    return WareTyp.muster;
}

// Parst ein Datum aus verschiedenen Formaten
async function parseDate(value: unknown): Promise<Date | undefined> {
    if (!value) return undefined;

    // Excel-Seriennummer (Tage seit 1900)
    if (typeof value === "number") {
        const XLSX = await import("xlsx");
        const date = XLSX.SSF.parse_date_code(value);
        if (date) {
            return new Date(date.y, date.m - 1, date.d);
        }
    }

    // String-Datum
    if (typeof value === "string") {
        const parsed = new Date(value);
        if (!isNaN(parsed.getTime())) {
            return parsed;
        }
    }

    return undefined;
}

// Excel-Datei parsen und SOLL-Waren importieren
export async function uploadExcel(
    inventarId: string,
    formData: FormData
): Promise<UploadResult> {
    try {
        await requireAdminUser();
    } catch {
        return { success: false, error: "Nur angemeldete Admins koennen SOLL-Daten importieren." };
    }

    try {
        // Inventar prüfen
        const inventar = await prisma.inventar.findUnique({
            where: { id: inventarId },
        });

        if (!inventar) {
            return { success: false, error: "Inventar nicht gefunden" };
        }

        if (!canImportIntoInventory(inventar)) {
            return { success: false, error: "Abgeschlossene oder archivierte Inventare koennen nicht importiert werden." };
        }

        const istSubstanzen = isSubstanceInventory(inventar.typ);
        const istChemikalien = inventar.typ === InventarTyp.CHEMIKALIEN_SAEULEN;

        // Datei aus FormData holen
        const file = formData.get("file") as File;
        if (!file) {
            return { success: false, error: "Keine Datei hochgeladen" };
        }

        // xlsx dynamisch importieren (verhindert "location is not defined" auf Vercel)
        const XLSX = await import("xlsx");

        // Datei als Buffer lesen
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array" });

        // Erstes Worksheet verwenden
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];

        // Als JSON konvertieren (erste Zeile = Header)
        const rawData = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet);

        if (rawData.length === 0) {
            return { success: false, error: "Die Excel-Datei enthält keine Daten" };
        }

        // Debug: Spaltennamen der ersten Zeile loggen
        const firstRowKeys = Object.keys(rawData[0]);
        console.log("[UPLOAD DEBUG] Anzahl Zeilen:", rawData.length);
        console.log("[UPLOAD DEBUG] Spalten:", firstRowKeys);

        // Daten verarbeiten
        const rows: ExcelRow[] = [];
        const errors: string[] = [];
        let skippedBestellt = 0;
        let skippedNoPK = 0;
        let skippedNoLP = 0;
        let skippedRack = 0;
        let skippedExcludedLocations = 0;
        let skippedLotStatus = 0;

        for (let i = 0; i < rawData.length; i++) {
            const row = rawData[i];
            const lineNum = i + 2; // +2 wegen Header und 0-Index
            const keys = Object.keys(row);

            if (istSubstanzen) {
                // ============================================================
                // BEIDE S-INVENTARE: Spalten-Mapping
                // Interne Nr. → primarschluessel (Barcode S-xxxx)
                // Standort → lagerplatzCode
                // Name → bezeichnung
                // Substanzkategorie → temperatur (Zusatzinfo)
                // Lot-Status → bearbStatus
                // ============================================================
                const pkKey = keys.find(k =>
                    k.toLowerCase().includes("interne") ||
                    k.toLowerCase().includes("inventar_id") ||
                    k.toLowerCase() === "inventar id"
                );
                const primarschluessel = pkKey ? row[pkKey] : undefined;

                const lpKey = keys.find(k =>
                    k.toLowerCase().includes("standort") ||
                    k.toLowerCase().includes("lagerplatz")
                );
                const lagerplatzCode = lpKey ? row[lpKey] : undefined;

                const nameKey = keys.find(k =>
                    k.toLowerCase() === "name" ||
                    k.toLowerCase().includes("substanzname")
                );

                const kategorieKey = keys.find(k =>
                    k.toLowerCase().includes("substanzkategorie") ||
                    k.toLowerCase().includes("kategorie")
                );

                const lotStatusKey = keys.find(k =>
                    k.toLowerCase().includes("lot-status") ||
                    k.toLowerCase().includes("lot status") ||
                    k.toLowerCase().includes("lotstatus") ||
                    k.toLowerCase() === "status"
                );

                if (!primarschluessel) {
                    skippedNoPK++;
                    if (skippedNoPK <= 3) errors.push(`Zeile ${lineNum}: Interne Nr. fehlt`);
                    continue;
                }

                const lotStatusRaw = lotStatusKey ? row[lotStatusKey] : null;
                const lotStatus = detectLotStatus(lotStatusRaw);

                // Unbekannter Lot-Status → überspringen
                if (lotStatus === "skip") {
                    skippedLotStatus++;
                    continue;
                }

                const isEliminiert = lotStatus === BearbStatus.vernichtet;

                if (isExcludedInventoryLocation(lagerplatzCode)) {
                    skippedExcludedLocations++;
                    continue;
                }

                if (istChemikalien) {
                    const reason = chemicalLocationSkipReason(lagerplatzCode, isEliminiert);
                    if (reason === "rack") {
                        skippedRack++;
                        if (skippedRack <= 3) errors.push(`Zeile ${lineNum}: Fach/Rack 1/2 uebersprungen`);
                        continue;
                    }
                    if (reason === "missing") {
                        skippedNoLP++;
                        if (skippedNoLP <= 3) errors.push(`Zeile ${lineNum}: Standort fehlt`);
                        continue;
                    }
                }

                if (!lagerplatzCode && !isEliminiert) {
                    skippedNoLP++;
                    if (skippedNoLP <= 3) errors.push(`Zeile ${lineNum}: Standort fehlt`);
                    continue;
                }

                rows.push({
                    primarschluessel: String(primarschluessel).trim(),
                    lagerplatzCode: isEliminiert && !lagerplatzCode ? "ELIMINIERT" : String(lagerplatzCode).trim(),
                    typ: WareTyp.substanz,
                    raum: undefined,
                    bezeichnung: nameKey && row[nameKey] ? String(row[nameKey]).trim() : undefined,
                    temperatur: kategorieKey && row[kategorieKey] ? String(row[kategorieKey]).trim() : undefined,
                    expDatum: undefined,
                    bearbStatus: lotStatus ?? BearbStatus.erfasst,
                });

            } else {
                // ============================================================
                // MUSTER: Bestehendes Spalten-Mapping (unverändert)
                // ============================================================
                const primarschluesselKey = keys.find(k =>
                    k.toLowerCase().includes("primär") ||
                    k.toLowerCase().includes("primar") ||
                    k.toLowerCase().includes("schlüssel") ||
                    k.toLowerCase().includes("schluessel") ||
                    k.toLowerCase().includes("muster nr") ||
                    k.toLowerCase().includes("muster-nr") ||
                    k.toLowerCase().includes("musternr") ||
                    k.toLowerCase() === "barcode" ||
                    k.toLowerCase() === "id"
                );
                const primarschluessel = primarschluesselKey ? row[primarschluesselKey] : undefined;

                const lagerplatzKey = keys.find(k =>
                    k.toLowerCase().includes("lagerplatz") ||
                    k.toLowerCase().includes("standort") ||
                    k.toLowerCase().includes("location")
                );
                const lagerplatzCode = lagerplatzKey ? row[lagerplatzKey] : undefined;

                const raumKey = keys.find(k =>
                    k.toLowerCase().includes("raum") ||
                    k.toLowerCase().includes("räume")
                );

                const bezeichnungKey = keys.find(k =>
                    k.toLowerCase().includes("bezeichnung") ||
                    k.toLowerCase().includes("beschreibung") ||
                    k.toLowerCase().includes("name")
                );

                const temperaturKey = keys.find(k =>
                    k.toLowerCase().includes("temperatur")
                );

                if (!primarschluessel) {
                    skippedNoPK++;
                    if (skippedNoPK <= 3) errors.push(`Zeile ${lineNum}: Primärschlüssel fehlt`);
                    continue;
                }

                const bearbStatusKey = keys.find(k =>
                    k.toLowerCase().includes("bearb") ||
                    k.toLowerCase().includes("status") ||
                    k.toLowerCase().includes("stat")
                );
                const bearbStatusRaw = bearbStatusKey ? row[bearbStatusKey] : null;
                const bearbStatus = detectBearbStatusMuster(bearbStatusRaw);

                // "bestellt" → komplett ignorieren
                if (bearbStatus === "bestellt") {
                    skippedBestellt++;
                    continue;
                }

                const isVernichtet = bearbStatus === BearbStatus.vernichtet;

                if (isExcludedInventoryLocation(lagerplatzCode)) {
                    skippedExcludedLocations++;
                    continue;
                }

                if (!lagerplatzCode && !isVernichtet) {
                    skippedNoLP++;
                    if (skippedNoLP <= 3) errors.push(`Zeile ${lineNum}: Lagerplatz fehlt`);
                    continue;
                }

                rows.push({
                    primarschluessel: String(primarschluessel).trim(),
                    lagerplatzCode: isVernichtet && !lagerplatzCode ? "VERNICHTET" : String(lagerplatzCode).trim(),
                    typ: detectWareTyp(String(primarschluessel)),
                    raum: raumKey && row[raumKey] ? String(row[raumKey]).trim() : undefined,
                    bezeichnung: bezeichnungKey && row[bezeichnungKey] ? String(row[bezeichnungKey]).trim() : undefined,
                    temperatur: temperaturKey && row[temperaturKey] ? String(row[temperaturKey]).trim() : undefined,
                    expDatum: undefined,
                    bearbStatus: bearbStatus ?? BearbStatus.erfasst,
                });
            }
        }

        // Debug-Info zusammenstellen
        const debugInfo = `Typ: ${getInventarLabel(inventar.typ)} | Spalten: ${firstRowKeys.join(", ")} | Total: ${rawData.length} | Bestellt: ${skippedBestellt} | Lot-Skip: ${skippedLotStatus} | Ohne PK: ${skippedNoPK} | Ohne LP: ${skippedNoLP} | Fach/Rack: ${skippedRack} | Ausgenommene Raeume: ${skippedExcludedLocations} | Gültig: ${rows.length}`;
        console.log("[UPLOAD DEBUG]", debugInfo);

        if (rows.length === 0) {
            return {
                success: false,
                error: "Keine gültigen Zeilen gefunden",
                errors,
                debug: debugInfo,
            };
        }

        // Ersetzen und Batch-Import sind atomar: bei einem Fehler bleiben alte Daten erhalten.
        const BATCH_SIZE = 1000;
        await prisma.$transaction(async (tx) => {
            const current = await tx.inventar.findFirst({
                where: { id: inventarId, abgeschlossen: false, archiviert: false },
                select: { id: true },
            });
            if (!current) throw new Error("INVENTAR_NICHT_OFFEN");

            await tx.wareSoll.deleteMany({ where: { inventarId } });
            for (let i = 0; i < rows.length; i += BATCH_SIZE) {
                const batch = rows.slice(i, i + BATCH_SIZE);
                await tx.wareSoll.createMany({
                    data: batch.map((row) => ({
                        inventarId,
                        primarschluessel: row.primarschluessel,
                        lagerplatzCode: row.lagerplatzCode,
                        typ: row.typ,
                        raum: row.raum,
                        bezeichnung: row.bezeichnung,
                        temperatur: row.temperatur,
                        expDatum: row.expDatum,
                        bearbStatus: row.bearbStatus,
                    })),
                });
            }
        }, { timeout: 120_000 });

        const vernichtetCount = rows.filter(r => r.bearbStatus === BearbStatus.vernichtet).length;

        // Cache invalidieren
        revalidatePath("/");
        revalidatePath(`/inventar/${inventarId}`);

        return {
            success: true,
            imported: rows.length,
            skipped: istChemikalien ? skippedNoLP + skippedRack + skippedNoPK + skippedLotStatus : errors.length,
            skippedBestellt: skippedBestellt > 0 ? skippedBestellt : undefined,
            skippedNoLocation: skippedNoLP > 0 ? skippedNoLP : undefined,
            skippedRack: skippedRack > 0 ? skippedRack : undefined,
            skippedExcludedLocations: skippedExcludedLocations > 0 ? skippedExcludedLocations : undefined,
            vernichtet: vernichtetCount > 0 ? vernichtetCount : undefined,
            errors: errors.length > 0 ? errors : undefined,
            debug: debugInfo,
        };
    } catch (error) {
        if (error instanceof Error && error.message === "INVENTAR_NICHT_OFFEN") {
            return { success: false, error: "Inventar wurde zwischenzeitlich abgeschlossen oder archiviert." };
        }
        console.error("Fehler beim Excel-Upload:", error instanceof Error ? error.name : "unbekannt");
        return {
            success: false,
            error: "Ein unerwarteter Fehler ist aufgetreten"
        };
    }
}

// Inventar-Infos für die Upload-Seite laden
export async function getInventarInfo(inventarId: string) {
    await requireAdminUser();

    const inventar = await prisma.inventar.findUnique({
        where: { id: inventarId },
        include: {
            erstelltVon: { select: { name: true } },
            _count: { select: { sollWaren: true } },
        },
    });

    if (!inventar) return null;

    return {
        id: inventar.id,
        typ: inventar.typ,
        erstelltAm: inventar.erstelltAm,
        erstelltVon: inventar.erstelltVon.name,
        sollWarenCount: inventar._count.sollWaren,
        abgeschlossen: inventar.abgeschlossen,
    };
}
