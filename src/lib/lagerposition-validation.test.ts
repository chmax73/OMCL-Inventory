/**
 * Schuetzt den Lagerpositions-Katalog vor ungueltigen und ausgeschlossenen Codes.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { lagerpositionAddSchema, lagerpositionCodeSchema, lagerpositionStatusSchema } from "./lagerposition-validation";

test("vierstellige Codes behalten fuehrende Nullen; Labor- und Entsorgungsraeume sind gesperrt", () => {
    assert.equal(lagerpositionCodeSchema.parse(" 0001 "), "0001");
    assert.equal(lagerpositionCodeSchema.parse("3103"), "3103");
    for (const code of ["3300", "3001", "3099", "8001", "8200", "0173A/E12/B1", "12345"]) {
        assert.equal(lagerpositionCodeSchema.safeParse(code).success, false, code);
    }
    assert.equal(lagerpositionStatusSchema.safeParse({ code: "0001", aktiv: "false" }).success, false);
    assert.equal(lagerpositionAddSchema.safeParse({ code: "0001", inventarTyp: "" }).success, false);
    assert.equal(lagerpositionAddSchema.safeParse({ code: "0001", inventarTyp: "MUSTER" }).success, true);
    assert.equal(lagerpositionAddSchema.safeParse({ code: "0001", inventarTyp: "BEIDE" }).success, false);
});
