/**
 * Meldet einen Scan am falschen Ort, bevor ein IST-Eintrag geschrieben wird.
 * Alte Fehlort-Scans duerfen keine gueltigen Scans blockieren oder mitzaehlen.
 */

import { ScanTyp, type InventarTyp } from "@prisma/client";
import { getInventarLabel } from "./inventory-types";

export const NON_WRONG_SCAN_WHERE = {
    scanTyp: { not: ScanTyp.falsch },
} as const;

export function getWrongLocationScanResult(expectedCode: string, scannedCode: string) {
    if (expectedCode === scannedCode) return null;

    return {
        success: true as const,
        scanTyp: ScanTyp.falsch,
        message: `Ware am falschen Ort - erwartet: ${expectedCode}`,
    };
}

export function getWrongInventoryScanResult(expectedType: InventarTyp) {
    return {
        success: true as const,
        scanTyp: ScanTyp.falsch,
        message: `Barcode gehört zum Inventar ${getInventarLabel(expectedType)}. Bitte dort scannen.`,
    };
}
