/**
 * Admins koennen scannbare Lagerpositionen suchen, ergaenzen und deaktivieren.
 * Alte Inventur-Pruefungen bleiben beim Deaktivieren erhalten.
 */

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Plus, Search } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { type z } from "zod";
import { InventarTyp } from "@prisma/client";
import { getInventarLabel } from "@/lib/inventory-types";
import { lagerpositionAddSchema } from "@/lib/lagerposition-validation";
import { addLagerposition, assignLagerpositionTyp, setLagerpositionStatus } from "./actions";

type Position = {
    code: string;
    inventarTyp: InventarTyp | null;
    aktiv: boolean;
    erstelltAm: Date;
    deaktiviertAm: Date | null;
};
type AddInput = z.infer<typeof lagerpositionAddSchema>;
const inventarTypen = Object.values(InventarTyp);

export default function LagerpositionenPanel({ positionen }: { positionen: Position[] }) {
    const router = useRouter();
    const [search, setSearch] = useState("");
    const [showAll, setShowAll] = useState(false);
    const [onlyUnassigned, setOnlyUnassigned] = useState(false);
    const [showMore, setShowMore] = useState(false);
    const [pendingCode, setPendingCode] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<AddInput>({
        resolver: zodResolver(lagerpositionAddSchema),
        defaultValues: { code: "", inventarTyp: undefined },
    });

    const visible = positionen.filter((position) =>
        (showAll || position.aktiv || position.inventarTyp === null) &&
        (!onlyUnassigned || position.inventarTyp === null) &&
        position.code.includes(search.trim())
    );
    const displayed = showMore ? visible : visible.slice(0, 100);
    const activeCount = positionen.filter((position) => position.aktiv).length;
    const unassignedCount = positionen.filter((position) => position.inventarTyp === null).length;

    const onAdd = handleSubmit(async ({ code, inventarTyp }) => {
        setError(null);
        setMessage(null);
        const result = await addLagerposition({ code, inventarTyp });
        if (!result.success) {
            setError(result.error ?? "Lagerposition konnte nicht gespeichert werden.");
            return;
        }
        reset();
        setMessage(`Lagerposition ${code} für ${getInventarLabel(inventarTyp)} hinzugefügt.`);
        router.refresh();
    });

    const onToggle = async (code: string, aktiv: boolean) => {
        if (!aktiv && !window.confirm(
            `Lagerposition ${code} für künftige Inventuren deaktivieren? Bereits erfasste Prüfungen bleiben erhalten.`
        )) return;
        setError(null);
        setMessage(null);
        setPendingCode(code);
        try {
            const result = await setLagerpositionStatus({ code, aktiv });
            if (!result.success) setError(result.error ?? "Änderung fehlgeschlagen.");
            else {
                setMessage(`Lagerposition ${code} ${aktiv ? "reaktiviert" : "deaktiviert"}.`);
                router.refresh();
            }
        } catch {
            setError("Verbindung fehlgeschlagen. Bitte nochmals versuchen.");
        } finally {
            setPendingCode(null);
        }
    };

    const onAssign = async (code: string, currentType: InventarTyp | null, inventarTyp: InventarTyp) => {
        if (currentType === inventarTyp) return;
        if (currentType && !window.confirm(
            `Lagerposition ${code} von ${getInventarLabel(currentType)} zu ${getInventarLabel(inventarTyp)} verschieben? ` +
            "Bereits abgeschlossene Inventare und Audit-Einträge bleiben unverändert."
        )) return;
        setError(null);
        setMessage(null);
        setPendingCode(code);
        try {
            const result = await assignLagerpositionTyp({ code, inventarTyp });
            if (!result.success) setError(result.error ?? "Zuordnung fehlgeschlagen.");
            else {
                setMessage(`Lagerposition ${code} gehört nun zu ${getInventarLabel(inventarTyp)}.`);
                router.refresh();
            }
        } catch {
            setError("Verbindung fehlgeschlagen. Bitte nochmals versuchen.");
        } finally {
            setPendingCode(null);
        }
    };

    return <div className="mx-auto max-w-4xl space-y-6">
        <div>
            <h1 className="text-3xl font-bold">Lagerposition-Verwaltung</h1>
            <p className="mt-1 text-base-content/70">
                {activeCount} aktive Positionen, {unassignedCount} ohne Zuordnung.
                Jede aktive Position gehört genau zu einem Inventartyp.
            </p>
        </div>
        <form onSubmit={(event) => void onAdd(event)} className="card bg-base-200">
            <div className="card-body gap-3">
                <h2 className="card-title"><Plus className="h-5 w-5" /> Lagerposition hinzufügen</h2>
                <div className="flex flex-col gap-2 sm:flex-row">
                    <input {...register("code")} placeholder="z.B. 0346" inputMode="numeric" maxLength={4}
                        aria-label="Vierstelliger Lagerplatzcode" className="input input-bordered flex-1" />
                    <select {...register("inventarTyp")} aria-label="Inventartyp" className="select select-bordered sm:w-56">
                        <option value="">Inventartyp wählen</option>
                        {inventarTypen.map((typ) => <option key={typ} value={typ}>{getInventarLabel(typ)}</option>)}
                    </select>
                    <button type="submit" disabled={isSubmitting} className="btn btn-primary">
                        {isSubmitting ? <span className="loading loading-spinner loading-sm" /> : <Plus className="h-4 w-4" />}
                        Hinzufügen
                    </button>
                </div>
                {errors.code && <p className="text-sm text-error">{errors.code.message}</p>}
                {errors.inventarTyp && <p className="text-sm text-error">{errors.inventarTyp.message}</p>}
            </div>
        </form>
        {error && <div className="alert alert-error">{error}</div>}
        {message && <div className="alert alert-success">{message}</div>}
        <div className="card bg-base-200">
            <div className="card-body">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <label className="input input-bordered flex flex-1 items-center gap-2">
                        <Search className="h-4 w-4" />
                        <input value={search} onChange={(event) => { setSearch(event.target.value); setShowMore(false); }}
                            placeholder="Lagerposition suchen" className="grow" />
                    </label>
                    <label className="label cursor-pointer gap-2">
                        <input type="checkbox" className="checkbox checkbox-sm" checked={showAll}
                            onChange={(event) => { setShowAll(event.target.checked); setShowMore(false); }} />
                        <span>Deaktivierte anzeigen</span>
                    </label>
                    <label className="label cursor-pointer gap-2">
                        <input type="checkbox" className="checkbox checkbox-sm" checked={onlyUnassigned}
                            onChange={(event) => { setOnlyUnassigned(event.target.checked); setShowMore(false); }} />
                        <span>Nur ohne Typ ({unassignedCount})</span>
                    </label>
                </div>
                <p className="text-sm text-base-content/70">{visible.length} Positionen gefunden</p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {displayed.map((position) => <div key={position.code}
                        className="space-y-2 rounded-box border border-base-300 bg-base-100 p-3">
                        <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 font-mono">
                                <MapPin className="h-4 w-4 text-primary" /> {position.code}
                            </span>
                            <button type="button" className={`btn btn-xs ${position.aktiv ? "btn-ghost" : "btn-outline"}`}
                                disabled={pendingCode !== null || (!position.aktiv && !position.inventarTyp)}
                                onClick={() => void onToggle(position.code, !position.aktiv)}>
                                {pendingCode === position.code ? <span className="loading loading-spinner loading-xs" />
                                    : position.aktiv ? "Entfernen" : "Reaktivieren"}
                            </button>
                        </div>
                        <select aria-label={`Inventartyp für Lagerposition ${position.code}`}
                            className="select select-bordered select-sm w-full"
                            value={position.inventarTyp ?? ""}
                            disabled={pendingCode !== null}
                            onChange={(event) => void onAssign(position.code, position.inventarTyp, event.target.value as InventarTyp)}>
                            <option value="" disabled>Zuordnung offen</option>
                            {inventarTypen.map((typ) => <option key={typ} value={typ}>{getInventarLabel(typ)}</option>)}
                        </select>
                    </div>)}
                </div>
                {!showMore && visible.length > 100 && <button type="button" className="btn btn-ghost"
                    onClick={() => setShowMore(true)}>Alle {visible.length} anzeigen</button>}
            </div>
        </div>
    </div>;
}
