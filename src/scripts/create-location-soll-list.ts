/**
 * Erstellt eine gemeinsame SOLL-Liste aus allen Tabs des Lagerplatz-Auszuges.
 * Nicht scanbare Einschub-/Box-Positionen werden nicht in die Liste aufgenommen.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { isExcludedInventoryLocation } from "../lib/inventory-import-locations";

async function main() {
    const [sourcePath, outputPath] = process.argv.slice(2);
    if (!sourcePath || !outputPath) {
        throw new Error("Aufruf: create-location-soll-list.ts <Quelle.xlsx> <Ziel.xlsx>");
    }

    const XLSX = await import("xlsx");
    const source = XLSX.read(readFileSync(sourcePath), { type: "buffer" });
    const entries: string[][] = [];
    const seen = new Set<string>();
    let numericCount = 0;
    let unscannableCount = 0;
    let noteCount = 0;
    let excludedCount = 0;

    for (const sheetName of source.SheetNames) {
        const rows = XLSX.utils.sheet_to_json<unknown[]>(source.Sheets[sheetName], {
            header: 1,
            defval: "",
            blankrows: false,
        });
        if (rows[0]?.[0] !== "Bezeichnung" || rows[0]?.[1] !== "Standort1") {
            throw new Error(`Unbekannte Spalten im Blatt ${sheetName}`);
        }
        for (let index = 1; index < rows.length; index++) {
            const row = rows[index];
            const bezeichnung = String(row[0] ?? "").trim();
            const standort1 = String(row[1] ?? "").trim();
            const standort2 = String(row[2] ?? "").trim();
            const standort3 = String(row[3] ?? "").trim();
            const standort4 = String(row[4] ?? "").trim();
            if (/^\d{4}$/.test(bezeichnung)) {
                if (isExcludedInventoryLocation(bezeichnung)) {
                    excludedCount++;
                    continue;
                }
            } else if (/^Bemerkung(?: \d+)?$/.test(bezeichnung) &&
                !standort1 && !standort2 && !standort3 && !standort4) {
                noteCount++;
                continue;
            } else {
                if (!/(\d{4}[A-Z])$/.test(bezeichnung) || !/^E\d+$/.test(standort1) || !/^B\d+$/.test(standort2) ||
                    standort3 || standort4) {
                    throw new Error(`Unbekannter Lagerplatz in ${sheetName}, Zeile ${index + 1}: ${bezeichnung}`);
                }
                unscannableCount++;
                continue;
            }

            if (seen.has(bezeichnung)) throw new Error(`Lagerplatz mehrfach vorhanden: ${bezeichnung}`);
            seen.add(bezeichnung);
            numericCount++;
            entries.push([
                bezeichnung, String(row[5] ?? ""), String(row[6] ?? ""),
                sheetName, String(index + 1),
            ]);
        }
    }

    entries.sort((a, b) => a[0].localeCompare(b[0], "de", { numeric: true }));
    const headers = ["Lagerplatzcode", "Temperaturanforderung", "Bemerkung", "Quelle", "Excel-Zeile"];
    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...entries]);
    worksheet["!cols"] = [18, 22, 58, 12, 14]
        .map((wch) => ({ wch }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "SOLL-Lagerplaetze");
    writeFileSync(outputPath, XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }));
    console.log(JSON.stringify({
        sheets: source.SheetNames.length,
        numericCount,
        unscannableCount,
        noteCount,
        excludedCount,
        total: entries.length,
        outputPath,
    }));
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
