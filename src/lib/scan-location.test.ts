/**
 * Prueft, dass Fehlort-Scans nur gemeldet und nie als gueltige Scans behandelt werden.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { ScanTyp } from "@prisma/client";
import { getLocationRescanAction, getWrongInventoryScanResult, getWrongLocationScanResult, NON_WRONG_SCAN_WHERE } from "./scan-location";

test("falscher Lagerplatz meldet den Soll-Ort statt einen Speicherauftrag zu liefern", () => {
    assert.deepEqual(getWrongLocationScanResult("0322", "0321"), {
        success: true,
        scanTyp: ScanTyp.falsch,
        message: "Ware am falschen Ort - erwartet: 0322",
    });
    assert.equal(getWrongLocationScanResult("0322", "0322"), null);
});

test("erneuter Lagerplatz-Scan schliesst ab, auch wenn noch SOLL-Ware offen ist", () => {
    assert.equal(getLocationRescanAction("0346", { code: "0346", sollCount: 5, istCount: 5 }), "abschliessen");
    assert.equal(getLocationRescanAction("0346", { code: "0346", sollCount: 5, istCount: 3 }), "abschliessen");
});

test("Lagerplatz-Scan ohne erfasste Ware fragt nach, leere Plaetze behalten ihre Leerpruefung", () => {
    assert.equal(getLocationRescanAction("0346", { code: "0346", sollCount: 5, istCount: 0 }), "nachfragen");
    assert.equal(getLocationRescanAction("0346", { code: "0346", sollCount: 0, istCount: 0 }), "leer");
});

test("andere Codes loesen nie einen Abschluss aus", () => {
    assert.equal(getLocationRescanAction("0347", { code: "0346", sollCount: 5, istCount: 5 }), null);
    assert.equal(getLocationRescanAction("M-022272", { code: "0346", sollCount: 5, istCount: 5 }), null);
    assert.equal(getLocationRescanAction("0346", undefined), null);
});

test("alte Fehlort-Scans blockieren weder die Dublettenpruefung noch die Anzeige", () => {
    assert.deepEqual(NON_WRONG_SCAN_WHERE, { scanTyp: { not: ScanTyp.falsch } });
});

test("Barcode aus einem anderen offenen S-Inventar erzeugt nur eine Warnung", () => {
    assert.deepEqual(getWrongInventoryScanResult("CHEMIKALIEN_SAEULEN"), {
        success: true,
        scanTyp: ScanTyp.falsch,
        message: "Barcode gehört zum Inventar Chemikalien und Säulen. Bitte dort scannen.",
    });
});
