/**
 * Der Excel-Export behaelt Lagerplatz-Codes als Text und uebernimmt den Listenstatus.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { AbweichungStatus, AbweichungTyp, InventarTyp } from "@prisma/client";
import { getAbweichungenExportRows } from "./abweichung-export";

test("Excel-Zeilen enthalten Inventar, Status, Barcode und geschuetzte Freitexte", () => {
    const rows = getAbweichungenExportRows([{
        id: "1",
        inventarTyp: InventarTyp.MUSTER,
        primarschluessel: "M-000001",
        typ: AbweichungTyp.fehlend,
        status: AbweichungStatus.offen,
        lagerplatzCode: "0346",
        bezeichnung: "=2+2",
        kommentar: "+FORMEL",
        bestaetigtAm: null,
        bestaetigtDurch: null,
    }], true);
    assert.equal(rows[0][0], "Inventar");
    assert.equal(rows[1][0], "Muster");
    assert.equal(rows[1][1], "Offen");
    assert.equal(rows[1][3], "M-000001");
    assert.equal(rows[1][4], "'=2+2");
    assert.equal(rows[1][5], "0346");
    assert.equal(rows[1][6], "'+FORMEL");
    assert.equal(getAbweichungenExportRows([], false)[0][0], "Status");
    assert.equal(rows[0][7], "Erledigt durch");
});

test("Erledigte Eintraege und historische Verwerfungen bleiben unterscheidbar", () => {
    const basis = {
        id: "3",
        primarschluessel: "M-000003",
        typ: AbweichungTyp.neu,
        lagerplatzCode: "0346",
        bezeichnung: null,
        kommentar: null,
        bestaetigtAm: null,
        bestaetigtDurch: null,
    };
    const rows = getAbweichungenExportRows([
        { ...basis, status: AbweichungStatus.bestaetigt },
        { ...basis, id: "4", status: AbweichungStatus.verworfen },
    ], false);
    assert.equal(rows[1][0], "Erledigt");
    assert.equal(rows[2][0], "Verworfen");
});

test("XLSX behält Lagerplatz mit führender Null als Text", async () => {
    const XLSX = await import("xlsx");
    const rows = getAbweichungenExportRows([{
        id: "2",
        primarschluessel: "S-0001",
        typ: AbweichungTyp.falsch,
        status: AbweichungStatus.verworfen,
        lagerplatzCode: "0346",
        bezeichnung: "=FORMEL()",
        kommentar: null,
        bestaetigtAm: null,
        bestaetigtDurch: null,
    }], false);
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Abweichungen");
    const exported = XLSX.write(book, { bookType: "xlsx", type: "buffer" });
    const imported = XLSX.read(exported, { type: "buffer" });
    const result = imported.Sheets.Abweichungen;
    assert.equal(result.E2.t, "s");
    assert.equal(result.E2.v, "0346");
    assert.equal(result.D2.f, undefined);
    assert.equal(result.D2.v, "'=FORMEL()");
});
