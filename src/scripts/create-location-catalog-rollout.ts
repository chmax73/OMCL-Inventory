/**
 * Schreibt ein typisiertes, additives SQL-Rollout aus der geprueften Zuordnung.
 * Das Skript verbindet sich nie mit der Datenbank und fuehrt das SQL nicht aus.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { InventarTyp } from "@prisma/client";
import { lagerpositionCodeSchema } from "../lib/lagerposition-validation";

async function main() {
    const [sourcePath, attributionPath, outputPath] = process.argv.slice(2);
    if (!sourcePath || !attributionPath || !outputPath) {
        throw new Error("Aufruf: <LAGERPLAETZE_SOLL.xlsx> <LAGERPOSITION_ZUORDNUNG.xlsx> <Rollout.sql>");
    }

    const XLSX = await import("xlsx");
    const source = XLSX.read(readFileSync(sourcePath), { type: "buffer" });
    const attribution = XLSX.read(readFileSync(attributionPath), { type: "buffer" });
    const sourceRows = XLSX.utils.sheet_to_json<unknown[]>(source.Sheets[source.SheetNames[0]], {
        header: 1, defval: "",
    });
    const rows = XLSX.utils.sheet_to_json<unknown[]>(attribution.Sheets[attribution.SheetNames[0]], {
        header: 1, defval: "",
    });
    if (sourceRows[0]?.[0] !== "Lagerplatzcode" ||
        rows[0]?.[0] !== "Lagerplatzcode" || rows[0]?.[1] !== "Inventartyp") {
        throw new Error("Die SOLL-Liste oder Zuordnungsdatei hat nicht die erwarteten Spalten.");
    }

    const expected = sourceRows.slice(1).map((row) => lagerpositionCodeSchema.parse(row[0]));
    const assigned = new Map<string, InventarTyp | null>();
    for (const row of rows.slice(1)) {
        const code = lagerpositionCodeSchema.parse(row[0]);
        if (assigned.has(code)) throw new Error(`Doppelter Lagerplatzcode: ${code}`);
        const type = String(row[1] ?? "").trim();
        if (type && !Object.values(InventarTyp).includes(type as InventarTyp)) {
            throw new Error(`Ungueltiger Inventartyp fuer ${code}: ${type}`);
        }
        assigned.set(code, type ? type as InventarTyp : null);
    }
    if (expected.length !== 1502 || new Set(expected).size !== 1502 ||
        assigned.size !== expected.length || expected.some((code) => !assigned.has(code))) {
        throw new Error("Zuordnung und SOLL-Liste stimmen nicht bei allen 1502 Codes ueberein.");
    }

    const activeCount = [...assigned.values()].filter(Boolean).length;
    const pendingCount = assigned.size - activeCount;
    if (activeCount < 1111) throw new Error("Weniger als 1111 eindeutig belegte Codes sind zugeordnet.");

    const values = expected.map((code) => {
        const typ = assigned.get(code);
        return `    ('${code}', ${typ ? `'${typ}'::public."InventarTyp"` : "NULL"}, ${typ ? "TRUE" : "FALSE"})`;
    }).join(",\n");
    const sql = `-- ENTWURF: Nur nach gesonderter Freigabe ausfuehren. Bestehende Inventurdaten bleiben unveraendert.
-- ${activeCount} zugeordnete Positionen werden aktiv; ${pendingCount} ohne Zuordnung bleiben inaktiv.
BEGIN;
CREATE TABLE public.lagerposition_soll (
    code VARCHAR(4) PRIMARY KEY CHECK (code ~ '^[0-9]{4}$'),
    inventar_typ public."InventarTyp",
    aktiv BOOLEAN NOT NULL DEFAULT TRUE,
    erstellt_am TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deaktiviert_am TIMESTAMPTZ,
    CONSTRAINT lagerposition_aktiv_nur_mit_typ CHECK (NOT aktiv OR inventar_typ IS NOT NULL)
);
CREATE INDEX lagerposition_soll_inventar_typ_aktiv_idx
    ON public.lagerposition_soll (inventar_typ, aktiv);
ALTER TABLE public.lagerposition_soll ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.lagerposition_soll FROM PUBLIC, anon, authenticated;
INSERT INTO public.lagerposition_soll (code, inventar_typ, aktiv) VALUES
${values};
COMMIT;
`;
    writeFileSync(outputPath, sql, "utf8");
    console.log(JSON.stringify({ total: expected.length, activeCount, pendingCount, outputPath }));
}

main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Rollout konnte nicht erzeugt werden.");
    process.exitCode = 1;
});
