/**
 * Vergleicht den lokalen Lagerpositions-Auszug nur lesend mit den abgeschlossenen
 * Inventaren. Mehrdeutige und bislang unbenutzte Codes bleiben offen.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { prisma } from "../lib/prisma";
import { lagerpositionCodeSchema } from "../lib/lagerposition-validation";
import type { InventarTyp } from "@prisma/client";

async function main() {
    const [sourcePath, outputPath] = process.argv.slice(2);
    if (!sourcePath || !outputPath) throw new Error("Aufruf: <LAGERPLAETZE_SOLL.xlsx> <ZUORDNUNG.xlsx>");
    const XLSX = await import("xlsx");
    const source = XLSX.read(readFileSync(sourcePath), { type: "buffer" });
    const original = XLSX.utils.sheet_to_json<unknown[]>(source.Sheets[source.SheetNames[0]], {
        header: 1, defval: "",
    });
    if (original[0]?.[0] !== "Lagerplatzcode") throw new Error("Unerwartete SOLL-Liste.");

    const evidence = await prisma.wareSoll.findMany({
        where: { inventar: { abgeschlossen: true }, bearbStatus: { not: "vernichtet" } },
        select: { lagerplatzCode: true, inventar: { select: { typ: true } } },
    });
    const typesByCode = new Map<string, Set<InventarTyp>>();
    for (const ware of evidence) {
        const types = typesByCode.get(ware.lagerplatzCode) ?? new Set<InventarTyp>();
        types.add(ware.inventar.typ);
        typesByCode.set(ware.lagerplatzCode, types);
    }

    const seen = new Set<string>();
    const counts = { eindeutig: 0, offen: 0, mehrdeutig: 0 };
    const rows = original.slice(1).map((row) => {
        const code = lagerpositionCodeSchema.parse(row[0]);
        if (seen.has(code)) throw new Error(`Doppelter Code ${code}`);
        seen.add(code);
        const types = [...(typesByCode.get(code) ?? [])].sort();
        const status = types.length === 1 ? "Eindeutig" : types.length > 1 ? "Mehrdeutig" : "Offen";
        if (status === "Eindeutig") counts.eindeutig++;
        else if (status === "Mehrdeutig") counts.mehrdeutig++;
        else counts.offen++;
        return [code, types.length === 1 ? types[0] : "", status, types.join(", "), row[3], row[4]];
    });
    if (rows.length !== 1502) throw new Error("Die SOLL-Liste muss 1502 Positionen enthalten.");
    const sheet = XLSX.utils.aoa_to_sheet([
        ["Lagerplatzcode", "Inventartyp", "Zuordnung", "Bisherige Inventartypen", "Quelle", "Excel-Zeile"],
        ...rows,
    ]);
    sheet["!cols"] = [18, 28, 16, 55, 14, 14].map((wch) => ({ wch }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Zuordnung");
    writeFileSync(outputPath, XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }));
    console.log(JSON.stringify({ total: rows.length, ...counts, outputPath }));
}

main().then(async () => {
    await prisma.$disconnect();
    process.exit(0);
}).catch(async (error: unknown) => {
    console.error(error instanceof Error ? error.message : "Zuordnung fehlgeschlagen");
    await prisma.$disconnect();
    process.exit(1);
});
