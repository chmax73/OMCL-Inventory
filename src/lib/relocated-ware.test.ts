/**
 * Nur ein belegter Fehlort-Fund in einem offenen Inventar darf nach der Verschiebung zaehlen.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { BearbStatus, InventarTyp } from "@prisma/client";
import { getRelocatedWareError, isValidFundort, signRelocationOffer, verifyRelocationOffer } from "./relocated-ware";

const valid = {
    inventoryOpen: true,
    ware: { inventarId: "inventar-1", lagerplatzCode: "0346", bearbStatus: BearbStatus.erfasst },
    inventarId: "inventar-1",
    fundortCode: "0347",
    fundortExists: true,
    alreadyRecorded: false,
};

test("verschobene Ware zaehlt am SOLL-Ort auch wenn dieser schon abgeschlossen ist", () => {
    assert.equal(getRelocatedWareError(valid), null);
});

test("fremde, eliminierte, unbelegte und doppelte Erfassungen werden abgelehnt", () => {
    assert.match(getRelocatedWareError({ ...valid, inventoryOpen: false })!, /nicht mehr offen/);
    assert.match(getRelocatedWareError({ ...valid, ware: null })!, /gehört nicht/);
    assert.match(getRelocatedWareError({ ...valid, inventarId: "inventar-2" })!, /gehört nicht/);
    assert.match(getRelocatedWareError({ ...valid, ware: { ...valid.ware, bearbStatus: BearbStatus.vernichtet } })!, /gehört nicht/);
    assert.match(getRelocatedWareError({ ...valid, fundortExists: false })!, /Fundort/);
    assert.match(getRelocatedWareError({ ...valid, fundortCode: "0346" })!, /Fundort/);
    assert.match(getRelocatedWareError({ ...valid, alreadyRecorded: true })!, /bereits erfasst/);
});

test("ein leerer aktiver Katalogplatz des gleichen Inventartyps ist ein gueltiger Fundort", () => {
    const leer = {
        hasSollWare: false,
        position: { aktiv: true, inventarTyp: InventarTyp.MUSTER },
        inventarTyp: InventarTyp.MUSTER,
    };
    assert.equal(isValidFundort(leer), true);
    assert.equal(isValidFundort({ ...leer, hasSollWare: true, position: null }), true);
});

test("unbekannte, inaktive und fremde Plaetze ohne SOLL-Ware sind kein Fundort", () => {
    const leer = { hasSollWare: false, inventarTyp: InventarTyp.MUSTER };
    assert.equal(isValidFundort({ ...leer, position: null }), false);
    assert.equal(isValidFundort({ ...leer, position: { aktiv: false, inventarTyp: InventarTyp.MUSTER } }), false);
    assert.equal(isValidFundort({ ...leer, position: { aktiv: true, inventarTyp: InventarTyp.SUBSTANZEN } }), false);
    assert.equal(isValidFundort({ ...leer, position: { aktiv: false, inventarTyp: null }, inventarTyp: null }), false);
});

test("nur der kurz zuvor scannende Benutzer kann genau diesen Fehlort-Fund bestaetigen", () => {
    const offer = { userId: "user-1", inventarId: "inventar-1", sollWareId: "soll-1", fundortCode: "0347" };
    const now = Date.now();
    const token = signRelocationOffer(offer, now, "server-secret");
    assert.equal(verifyRelocationOffer(token, offer, now, "server-secret"), true);
    assert.equal(verifyRelocationOffer(token, { ...offer, userId: "user-2" }, now, "server-secret"), false);
    assert.equal(verifyRelocationOffer(token, { ...offer, sollWareId: "soll-2" }, now, "server-secret"), false);
    assert.equal(verifyRelocationOffer(token, { ...offer, fundortCode: "0348" }, now, "server-secret"), false);
    assert.equal(verifyRelocationOffer(token, offer, now + 2 * 60 * 60 * 1000, "server-secret"), false);
    assert.equal(verifyRelocationOffer("invalid", offer, now, "server-secret"), false);
});
