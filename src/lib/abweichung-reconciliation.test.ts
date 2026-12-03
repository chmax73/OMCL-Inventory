/**
 * Der automatische Abgleich darf weder ungepruefte noch entschiedene Faelle verwerfen.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { AbweichungStatus, AbweichungTyp } from "@prisma/client";
import { getReconciliationReason } from "./abweichung-reconciliation";

const missing = {
    typ: AbweichungTyp.fehlend,
    status: AbweichungStatus.offen,
    sollLagerplatz: "0346",
    validOkAtSoll: false,
};

test("nur gueltiger IST-Fund am SOLL-Ort loest eine offene Fehlend-Abweichung", () => {
    assert.equal(getReconciliationReason(missing), null);
    assert.match(getReconciliationReason({ ...missing, validOkAtSoll: true })!, /SOLL-Lagerplatz 0346/);
    assert.equal(getReconciliationReason({ ...missing, status: AbweichungStatus.bestaetigt, validOkAtSoll: true }), null);
    assert.equal(getReconciliationReason({ ...missing, typ: AbweichungTyp.neu, validOkAtSoll: true }), null);
    assert.equal(getReconciliationReason({ ...missing, typ: AbweichungTyp.falsch }), null);
    assert.match(getReconciliationReason({ ...missing, typ: AbweichungTyp.falsch, validOkAtSoll: true })!, /SOLL-Lagerplatz/);
});
