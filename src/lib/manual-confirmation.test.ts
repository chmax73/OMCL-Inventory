/**
 * Verhindert, dass ein Klick fremde, eliminierte oder bereits erfasste Ware abhakelt.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { BearbStatus } from "@prisma/client";
import { getFoundWareError } from "./manual-confirmation";

const valid = {
    inventoryOpen: true,
    ware: { inventarId: "inventar-1", lagerplatzCode: "0346", bearbStatus: BearbStatus.erfasst },
    inventarId: "inventar-1",
    lagerplatzCode: "0346",
    locationChecked: false,
    alreadyRecorded: false,
};

test("offene SOLL-Ware am passenden Lagerplatz darf bestaetigt werden", () => {
    assert.equal(getFoundWareError(valid), null);
});

test("fremde, eliminierte und schon abgeschlossene Eintraege bleiben gesperrt", () => {
    assert.match(getFoundWareError({ ...valid, ware: null })!, /gehört nicht/);
    assert.match(getFoundWareError({ ...valid, inventarId: "inventar-2" })!, /gehört nicht/);
    assert.match(getFoundWareError({ ...valid, lagerplatzCode: "0347" })!, /gehört nicht/);
    assert.match(getFoundWareError({ ...valid, ware: { ...valid.ware!, bearbStatus: BearbStatus.vernichtet } })!, /gehört nicht/);
    assert.match(getFoundWareError({ ...valid, inventoryOpen: false })!, /nicht mehr offen/);
    assert.match(getFoundWareError({ ...valid, locationChecked: true })!, /wiedereröffnen/);
    assert.match(getFoundWareError({ ...valid, alreadyRecorded: true })!, /bereits erfasst/);
});
