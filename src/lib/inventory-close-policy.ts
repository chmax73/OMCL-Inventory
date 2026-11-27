/**
 * Zeigt offene Arbeiten vor dem Abschluss an, ohne Admins an einem
 * bewusst vorzeitigen Abschluss zu hindern.
 */

export type CloseStats = {
    sollWaren: number;
    istScans: number;
    lagerplaetzeTotal: number;
    lagerplaetzeUeberprueft: number;
    abweichungenOffen: number;
};

export function getCloseWarnings(stats: CloseStats): string[] {
    const warnings: string[] = [];
    const unreviewed = Math.max(0, stats.lagerplaetzeTotal - stats.lagerplaetzeUeberprueft);
    const unscanned = Math.max(0, stats.sollWaren - stats.istScans);

    if (unreviewed > 0) warnings.push(`${unreviewed} Lagerplätze sind noch nicht überprüft`);
    if (unscanned > 0) warnings.push(`${unscanned} SOLL-Waren sind noch nicht erfasst`);
    if (stats.abweichungenOffen > 0) warnings.push(`${stats.abweichungenOffen} Abweichungen sind noch offen`);

    return warnings;
}
