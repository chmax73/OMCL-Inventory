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

export function getNextOpenLagerplatzCode(
    lagerplaetze: readonly { code: string; ueberprueft: boolean }[],
    completedCode: string
): string | null {
    const index = lagerplaetze.findIndex((lagerplatz) => lagerplatz.code === completedCode);
    if (index < 0) return null;
    return lagerplaetze.slice(index + 1).find((lagerplatz) => !lagerplatz.ueberprueft)?.code
        ?? lagerplaetze.slice(0, index).reverse().find((lagerplatz) => !lagerplatz.ueberprueft)?.code
        ?? null;
}
