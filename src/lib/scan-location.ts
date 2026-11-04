/**
 * Meldet einen Scan am falschen Ort, bevor ein IST-Eintrag geschrieben wird.
 * Alte Fehlort-Scans duerfen keine gueltigen Scans blockieren oder mitzaehlen.
 */

import { ScanTyp } from "@prisma/client";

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
