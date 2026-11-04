/**
 * Zaehlt die bereits gescannten Waren aus den angezeigten Lagerplaetzen.
 * So nutzen Gesamtanzeige und Lagerplatz-Karten dieselben aktuellen Daten.
 */

export function getScannedCountFromLagerplaetze(
    lagerplaetze: readonly { istCount: number }[]
): number {
    return lagerplaetze.reduce((total, lagerplatz) => total + lagerplatz.istCount, 0);
}

export function filterLagerplaetzeForOverview<T extends { code: string; raum: string | null; ueberprueft: boolean }>(
    lagerplaetze: readonly T[],
    searchTerm: string,
    hideVerified: boolean
): T[] {
    const search = searchTerm.toLowerCase();
    return lagerplaetze.filter((lagerplatz) =>
        (!hideVerified || !lagerplatz.ueberprueft) &&
        (lagerplatz.code.toLowerCase().includes(search) ||
            Boolean(lagerplatz.raum?.toLowerCase().includes(search)))
    );
}
