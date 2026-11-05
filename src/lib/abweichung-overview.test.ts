/**
 * Schuetzt davor, dass die globale Liste nur eines von zwei offenen Inventaren zeigt.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { combineOpenInventarAbweichungen } from "./abweichung-overview";

test("Abweichungen aller drei offenen Inventare bleiben getrennt sichtbar", () => {
    const result = combineOpenInventarAbweichungen(
        [{ typ: "SUBSTANZEN" }, { typ: "CHEMIKALIEN_SAEULEN" }, { typ: "MUSTER" }],
        [[{ primarschluessel: "S-2290-006" }], [{ primarschluessel: "S-1865-035-01" }], [
            { primarschluessel: "M-037292" },
            { primarschluessel: "M-037301" },
        ]]
    );

    assert.deepEqual(result, [
        { primarschluessel: "S-2290-006", inventarTyp: "SUBSTANZEN" },
        { primarschluessel: "S-1865-035-01", inventarTyp: "CHEMIKALIEN_SAEULEN" },
        { primarschluessel: "M-037292", inventarTyp: "MUSTER" },
        { primarschluessel: "M-037301", inventarTyp: "MUSTER" },
    ]);
});

test("ein Inventar ohne Abweichungen verdeckt die anderen nicht", () => {
    assert.deepEqual(combineOpenInventarAbweichungen(
        [{ typ: "SUBSTANZEN" }, { typ: "MUSTER" }],
        [[], [{ primarschluessel: "M-037292" }]]
    ), [{ primarschluessel: "M-037292", inventarTyp: "MUSTER" }]);
});
