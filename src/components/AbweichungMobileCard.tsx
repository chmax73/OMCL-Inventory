/**
 * Zeigt eine Abweichung auf schmalen Bildschirmen ohne breite Tabelle.
 * Dieselben Entscheidungen wie in der Desktop-Liste bleiben erreichbar.
 */

"use client";

import { AlertTriangle, CheckCircle, XCircle } from "lucide-react";
import { AbweichungStatus, AbweichungTyp, type InventarTyp } from "@prisma/client";
import type { AbweichungItem } from "@/app/abweichungen/actions";
import { getInventarLabel } from "@/lib/inventory-types";

type MobileItem = AbweichungItem & { inventarTyp?: InventarTyp };

const typLabels = {
    [AbweichungTyp.fehlend]: "Fehlend",
    [AbweichungTyp.falsch]: "Falscher Ort",
    [AbweichungTyp.neu]: "Neu gefunden",
};

export default function AbweichungMobileCard({
    item,
    disabled,
    onConfirm,
    onDiscard,
    onReopen,
}: {
    item: MobileItem;
    disabled: boolean;
    onConfirm: () => void;
    onDiscard: () => void;
    onReopen: () => void;
}) {
    return (
        <article className="rounded-box border border-base-300 bg-base-100 p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="break-all font-mono font-semibold">{item.primarschluessel}</span>
                <span className={`badge gap-1 ${item.status === AbweichungStatus.offen
                    ? "badge-warning" : item.status === AbweichungStatus.bestaetigt
                        ? "badge-success" : "badge-ghost"}`}>
                    {item.status === AbweichungStatus.offen ? <AlertTriangle className="h-3 w-3" />
                        : item.status === AbweichungStatus.bestaetigt ? <CheckCircle className="h-3 w-3" />
                            : <XCircle className="h-3 w-3" />}
                    {item.status === AbweichungStatus.offen ? "Offen"
                        : item.status === AbweichungStatus.bestaetigt ? "Bestätigt" : "Verworfen"}
                </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="badge badge-outline">{typLabels[item.typ]}</span>
                {item.inventarTyp && <span>{getInventarLabel(item.inventarTyp)}</span>}
            </div>
            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                <dt className="text-base-content/60">Lagerplatz</dt>
                <dd>{item.lagerplatzCode || "-"}</dd>
                <dt className="text-base-content/60">Bezeichnung</dt>
                <dd className="break-words">{item.bezeichnung || "-"}</dd>
                {item.kommentar && (
                    <>
                        <dt className="text-base-content/60">Kommentar</dt>
                        <dd className="break-words">{item.kommentar}</dd>
                    </>
                )}
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
                {item.status === AbweichungStatus.offen ? (
                    <>
                        <button type="button" className="btn btn-primary btn-sm min-h-11 flex-1" disabled={disabled} onClick={onConfirm}>
                            Bestätigen
                        </button>
                        <button type="button" className="btn btn-outline btn-sm min-h-11 flex-1" disabled={disabled} onClick={onDiscard}>
                            Verwerfen
                        </button>
                    </>
                ) : (
                    <button type="button" className="btn btn-outline btn-sm min-h-11" disabled={disabled} onClick={onReopen}>
                        Wieder eröffnen
                    </button>
                )}
            </div>
        </article>
    );
}
