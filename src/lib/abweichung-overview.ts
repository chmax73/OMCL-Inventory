/**
 * Fuehrt die Abweichungslisten aller offenen Inventare fuer die Menue-Seite zusammen.
 */

import type { InventarTyp } from "@prisma/client";

export function combineOpenInventarAbweichungen<T>(
    inventare: { typ: InventarTyp }[],
    listen: T[][]
): (T & { inventarTyp: InventarTyp })[] {
    return inventare.flatMap((inventar, index) =>
        listen[index].map((abweichung) => ({ ...abweichung, inventarTyp: inventar.typ }))
    );
}
