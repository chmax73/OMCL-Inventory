/**
 * Eine Ware darf nur am vorgesehenen, noch offenen Lagerplatz als gefunden gelten.
 * Diese Regeln gelten fuer Scanner und manuelle Bestaetigungen gleichermassen.
 */

import { BearbStatus } from "@prisma/client";

export function getFoundWareError({
    inventoryOpen,
    ware,
    inventarId,
    lagerplatzCode,
    locationChecked,
    alreadyRecorded,
}: {
    inventoryOpen: boolean;
    ware: { inventarId: string; lagerplatzCode: string; bearbStatus: BearbStatus } | null;
    inventarId: string;
    lagerplatzCode: string;
    locationChecked: boolean;
    alreadyRecorded: boolean;
}): string | null {
    if (!inventoryOpen) return "Das Inventar ist nicht mehr offen.";
    if (!ware || ware.inventarId !== inventarId || ware.lagerplatzCode !== lagerplatzCode ||
        ware.bearbStatus === BearbStatus.vernichtet) {
        return "Diese Ware gehört nicht zu diesem offenen Lagerplatz.";
    }
    if (locationChecked) return "Dieser Lagerplatz ist bereits überprüft. Bitte zuerst wiedereröffnen.";
    if (alreadyRecorded) return "Dieser Barcode wurde bereits erfasst.";
    return null;
}
