/**
 * Lagerplaetze werden numerisch aufsteigend und fehlende Codes zuletzt angezeigt.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { sortAbweichungen } from "./abweichung-sort";

test("Lagerplatz-Sortierung laesst Filterergebnisse und Originaldaten unveraendert", () => {
    const items = [
        { lagerplatzCode: null, primarschluessel: "S-9999" },
        { lagerplatzCode: "10", primarschluessel: "S-0002" },
        { lagerplatzCode: "2", primarschluessel: "S-0003" },
        { lagerplatzCode: "2", primarschluessel: "S-0001" },
    ];
    assert.deepEqual(sortAbweichungen(items, "lagerplatz").map(i => i.primarschluessel),
        ["S-0001", "S-0003", "S-0002", "S-9999"]);
    assert.equal(items[0].lagerplatzCode, null);
    assert.deepEqual(sortAbweichungen(items, "barcode").map(i => i.primarschluessel),
        ["S-0001", "S-0002", "S-0003", "S-9999"]);
});
