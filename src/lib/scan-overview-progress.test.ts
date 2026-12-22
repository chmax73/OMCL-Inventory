/**
 * Prueft den Gesamtzaehler der Lagerplatz-Uebersicht ohne Inventurdaten zu aendern.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { filterLagerplaetzeForOverview, getNextOpenLagerplatzCode, getScannedCountFromLagerplaetze } from "./scan-overview-progress";

test("ein weiterer Scan erscheint im Gesamtzaehler ohne Inventar-Neuladen", () => {
    const lagerplaetze = [{ istCount: 8 }, { istCount: 6 }];
    assert.equal(getScannedCountFromLagerplaetze(lagerplaetze), 14);
    assert.equal(getScannedCountFromLagerplaetze([{ istCount: 8 }, { istCount: 7 }]), 15);
    assert.equal(getScannedCountFromLagerplaetze([]), 0);
});

test("ueberpruefte Lagerplaetze lassen sich ausblenden und wieder anzeigen", () => {
    const lagerplaetze = [
        { code: "0346", raum: "Labor A", ueberprueft: true, istCount: 2 },
        { code: "0347", raum: "Labor B", ueberprueft: false, istCount: 1 },
    ];
    assert.deepEqual(filterLagerplaetzeForOverview(lagerplaetze, "", false), lagerplaetze);
    assert.deepEqual(filterLagerplaetzeForOverview(lagerplaetze, "", true), [lagerplaetze[1]]);
    assert.deepEqual(filterLagerplaetzeForOverview(lagerplaetze, "Labor B", true), [lagerplaetze[1]]);
    assert.deepEqual(filterLagerplaetzeForOverview(lagerplaetze, "0346", true), []);
    assert.deepEqual(filterLagerplaetzeForOverview(lagerplaetze, "0346", false), [lagerplaetze[0]]);
    assert.equal(getScannedCountFromLagerplaetze(lagerplaetze), 3);
});

test("nach Abschluss folgt die naechste offene Lagerplatz-Karte statt des Listenanfangs", () => {
    const lagerplaetze = [
        { code: "0345", ueberprueft: false },
        { code: "0346", ueberprueft: true },
        { code: "0347", ueberprueft: true },
        { code: "0348", ueberprueft: false },
    ];
    assert.equal(getNextOpenLagerplatzCode(lagerplaetze, "0346"), "0348");
    assert.equal(getNextOpenLagerplatzCode(lagerplaetze, "0348"), "0345");
    assert.equal(getNextOpenLagerplatzCode(lagerplaetze, "unbekannt"), null);
    assert.equal(getNextOpenLagerplatzCode([{ code: "0346", ueberprueft: true }], "0346"), null);
});
