/**
 * Sortiert Abweichungen nach Lagerplatz, ohne die urspruengliche Liste zu veraendern.
 * Eintraege ohne Lagerplatz stehen am Schluss.
 */

export function sortAbweichungen<T extends { lagerplatzCode: string | null; primarschluessel: string }>(
    items: T[],
    sortBy: "lagerplatz" | "barcode"
): T[] {
    return [...items].sort((a, b) => {
        if (sortBy === "lagerplatz") {
            if (!a.lagerplatzCode) return b.lagerplatzCode ? 1 : a.primarschluessel.localeCompare(b.primarschluessel);
            if (!b.lagerplatzCode) return -1;
            const location = a.lagerplatzCode.localeCompare(b.lagerplatzCode, "de-CH", { numeric: true });
            if (location !== 0) return location;
        }
        return a.primarschluessel.localeCompare(b.primarschluessel, "de-CH", { numeric: true });
    });
}
