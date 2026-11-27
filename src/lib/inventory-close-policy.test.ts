/**
 * Ein vorzeitiger Abschluss muss verbleibende Arbeiten vollständig anzeigen.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { getCloseWarnings } from "./inventory-close-policy";

test("unvollstaendiger Fortschritt bleibt sichtbar, auch wenn ein Admin abschliesst", () => {
    assert.deepEqual(getCloseWarnings({
        sollWaren: 12,
        istScans: 7,
        lagerplaetzeTotal: 4,
        lagerplaetzeUeberprueft: 2,
        abweichungenOffen: 3,
    }), [
        "2 Lagerplätze sind noch nicht überprüft",
        "5 SOLL-Waren sind noch nicht erfasst",
        "3 Abweichungen sind noch offen",
    ]);
});

test("vollstaendiges Inventar zeigt keine Warnungen; negative Differenzen werden begrenzt", () => {
    assert.deepEqual(getCloseWarnings({
        sollWaren: 7,
        istScans: 7,
        lagerplaetzeTotal: 2,
        lagerplaetzeUeberprueft: 2,
        abweichungenOffen: 0,
    }), []);
    assert.deepEqual(getCloseWarnings({
        sollWaren: 7,
        istScans: 8,
        lagerplaetzeTotal: 2,
        lagerplaetzeUeberprueft: 3,
        abweichungenOffen: 0,
    }), []);
});
