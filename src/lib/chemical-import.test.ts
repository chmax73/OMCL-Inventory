/**
 * Prüft das ausdruecklich vereinbarte Ueberspringen von Lagerplatz-Ausnahmen.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { chemicalLocationSkipReason } from "./chemical-import";

test("aktive Lots ohne Standort und Rack 1/2 werden ausgeschlossen", () => {
    assert.equal(chemicalLocationSkipReason("", false), "missing");
    assert.equal(chemicalLocationSkipReason("8072 Fach/Rack 1", false), "rack");
    assert.equal(chemicalLocationSkipReason("8072 Fach/Rack 2", false), "rack");
    assert.equal(chemicalLocationSkipReason("8072", false), null);
});

test("eliminiert ohne Lagerort bleibt dokumentiert, ohne als Scan zu zaehlen", () => {
    assert.equal(chemicalLocationSkipReason("", true), null);
});
