/**
 * Nur belegte Funde duerfen eine offene Abweichung automatisch verwerfen.
 * Ein Fehlort-Fund ersetzt keinen gueltigen IST-Scan am SOLL-Lagerplatz.
 */

import { AbweichungStatus, AbweichungTyp } from "@prisma/client";

export function getReconciliationReason({
    typ, status, sollLagerplatz, validOkAtSoll,
}: {
    typ: AbweichungTyp;
    status: AbweichungStatus;
    sollLagerplatz: string | null;
    validOkAtSoll: boolean;
}): string | null {
    if (status !== AbweichungStatus.offen || !sollLagerplatz) return null;
    if (typ !== AbweichungTyp.fehlend && typ !== AbweichungTyp.falsch) return null;
    if (validOkAtSoll) return `Automatisch verworfen: mittlerweile am SOLL-Lagerplatz ${sollLagerplatz} erfasst.`;
    return null;
}
