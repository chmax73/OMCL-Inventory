/**
 * Prueft, dass ungueltige IDs und zu lange Kommentare keine Erledigung ausloesen.
 * Die Tests aendern keine Datenbankdaten.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { canChangeAbweichungStatus, completeAbweichungSchema, reopenAbweichungSchema } from "./abweichung-validation";

test("Erledigung braucht eine gueltige Abweichungs-ID und erlaubt einen leeren Kommentar", () => {
    const abweichungId = "c183f480-978f-42e5-9b0e-472f8e16df08";
    assert.equal(completeAbweichungSchema.safeParse({ abweichungId, kommentar: "" }).success, true);
    assert.equal(completeAbweichungSchema.safeParse({ abweichungId: "unbekannt", kommentar: "" }).success, false);
});

test("Kommentar wird gekuerzt und ist auf 1000 Zeichen begrenzt", () => {
    const abweichungId = "c183f480-978f-42e5-9b0e-472f8e16df08";
    assert.equal(completeAbweichungSchema.parse({ abweichungId, kommentar: "  Geprueft  " }).kommentar, "Geprueft");
    assert.equal(completeAbweichungSchema.safeParse({ abweichungId, kommentar: "x".repeat(1001) }).success, false);
});

test("Wiedereroeffnen braucht eine gueltige ID", () => {
    const abweichungId = "c183f480-978f-42e5-9b0e-472f8e16df08";
    assert.equal(reopenAbweichungSchema.safeParse({ abweichungId }).success, true);
    assert.equal(reopenAbweichungSchema.safeParse({ abweichungId: "ungueltig" }).success, false);
});

test("nur offene Abweichungen lassen sich erledigen; bisherige Entscheidungen bleiben wiedereroeffenbar", () => {
    assert.equal(canChangeAbweichungStatus("offen", "bestaetigt"), true);
    assert.equal(canChangeAbweichungStatus("offen", "verworfen"), false);
    assert.equal(canChangeAbweichungStatus("bestaetigt", "offen"), true);
    assert.equal(canChangeAbweichungStatus("verworfen", "offen"), true);
    assert.equal(canChangeAbweichungStatus("bestaetigt", "verworfen"), false);
    assert.equal(canChangeAbweichungStatus("verworfen", "bestaetigt"), false);
    assert.equal(canChangeAbweichungStatus("offen", "offen"), false);
});
