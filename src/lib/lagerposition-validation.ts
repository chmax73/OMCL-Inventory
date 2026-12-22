/**
 * Nur echte, nicht ausgeschlossene vierstellige Lagerpositionen duerfen in den Katalog.
 */

import { z } from "zod";
import { InventarTyp } from "@prisma/client";
import { isExcludedInventoryLocation } from "./inventory-import-locations";

export const lagerpositionCodeSchema = z.string().trim()
    .regex(/^\d{4}$/, "Bitte genau vier Ziffern als Lagerplatzcode eingeben.")
    .refine((code) => !isExcludedInventoryLocation(code), "Labor- und Entsorgungsräume sind ausgeschlossen.");

export const lagerpositionAddSchema = z.object({
    code: lagerpositionCodeSchema,
    inventarTyp: z.enum(InventarTyp, "Bitte einen Inventartyp auswählen."),
});

export const lagerpositionAssignSchema = lagerpositionAddSchema;

export const lagerpositionStatusSchema = z.object({
    code: lagerpositionCodeSchema,
    aktiv: z.boolean(),
});
