/**
 * Schuetzt davor, dass die globale Liste nur eines von zwei offenen Inventaren zeigt.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { combineOpenInventarAbweichungen } from "./abweichung-overview";

test("Muster- und Substanzen-Abweichungen bleiben mit ihrem Inventartyp sichtbar", () => {
    const result = combineOpenInventarAbweichungen(
        [{ typ: "SUBSTANZEN" }, { typ: "MUSTER" }],
        [[{ primarschluessel: "S-2290-006" }], [
            { primarschluessel: "M-037292" },
            { primarschluessel: "M-037301" },
        ]]
    );

    assert.deepEqual(result, [
        { primarschluessel: "S-2290-006", inventarTyp: "SUBSTANZEN" },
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
