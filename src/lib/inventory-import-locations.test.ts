/**
 * Prueft die eingeschlossenen Grenzen und benachbarten Lagerplaetze.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { isExcludedInventoryLocation } from "./inventory-import-locations";

test("Labor- und Entsorgungsraeume werden einschliesslich ihrer Grenzen ausgeschlossen", () => {
    for (const code of [3300, "3300", " 3001 ", "3099", 8001, "8200", "8001 Fach/Rack 1"]) {
        assert.equal(isExcludedInventoryLocation(code), true, `${code} muss uebersprungen werden`);
    }
});

test("benachbarte und nicht eindeutige Lagerplaetze bleiben erhalten", () => {
    for (const code of [3000, 3100, 3299, 3301, 8000, 8201, "30010", "S-3001", 3001.5, "", null]) {
        assert.equal(isExcludedInventoryLocation(code), false, `${code} darf nicht uebersprungen werden`);
    }
});
