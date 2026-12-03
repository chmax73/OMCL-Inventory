/**
 * Erstellt aus der sichtbaren Abweichungsliste eine Excel-Datei.
 * Die Datei wird nur im Browser erzeugt; dazu wird nichts gespeichert.
 */

import type { AbweichungItem } from "@/app/abweichungen/actions";
import type { InventarTyp } from "@prisma/client";
import { getInventarLabel } from "./inventory-types";

type ExportItem = AbweichungItem & { inventarTyp?: InventarTyp };

const COLUMN_WIDTHS = [23, 15, 18, 22, 44, 20, 65, 25, 20];

function excelText(value: string | null | undefined): string {
    const text = value ?? "";
    return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

export function getAbweichungenExportRows(items: ExportItem[], includeInventar: boolean): string[][] {
    const headers = [
        ...(includeInventar ? ["Inventar"] : []),
        "Status", "Typ", "Barcode", "Bezeichnung", "Lagerplatz",
        "Kommentar", "Bestätigt durch", "Bestätigt am",
    ];
    return [
        headers,
        ...items.map((item) => [
            ...(includeInventar ? [item.inventarTyp ? getInventarLabel(item.inventarTyp) : ""] : []),
            { offen: "Offen", bestaetigt: "Bestätigt", verworfen: "Verworfen" }[item.status],
            { fehlend: "Fehlend", falsch: "Falscher Ort", neu: "Neu gefunden" }[item.typ],
            excelText(item.primarschluessel),
            excelText(item.bezeichnung),
            excelText(item.lagerplatzCode),
            excelText(item.kommentar),
            excelText(item.bestaetigtDurch),
            item.bestaetigtAm ? new Date(item.bestaetigtAm).toLocaleString("de-CH") : "",
        ]),
    ];
}

export async function downloadAbweichungenExcel(items: ExportItem[], includeInventar: boolean) {
    const XLSX = await import("xlsx");
    const sheet = XLSX.utils.aoa_to_sheet(getAbweichungenExportRows(items, includeInventar));
    sheet["!cols"] = COLUMN_WIDTHS.slice(includeInventar ? 0 : 1).map((wch) => ({ wch }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Abweichungen");
    XLSX.writeFile(workbook, `Abweichungen-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
