/**
 * Gemeinsame Bezeichnungen und Barcode-Regeln fuer die drei Inventartypen.
 */

import { InventarTyp } from "@prisma/client";

export function isSubstanceInventory(typ: InventarTyp): boolean {
    return typ === InventarTyp.SUBSTANZEN || typ === InventarTyp.CHEMIKALIEN_SAEULEN;
}

export function getInventarLabel(typ: InventarTyp): string {
    switch (typ) {
        case InventarTyp.MUSTER:
            return "Muster";
        case InventarTyp.SUBSTANZEN:
            return "RM & Substanzen";
        case InventarTyp.CHEMIKALIEN_SAEULEN:
            return "Chemikalien und Säulen";
    }
}
