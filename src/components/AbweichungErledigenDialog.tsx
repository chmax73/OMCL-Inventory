/**
 * Ein gemeinsamer Dialog fuer das Erledigen einer Abweichung mit optionalem Kommentar.
 */

"use client";

import { useState } from "react";
import { CheckCircle } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { completeAbweichung } from "@/app/abweichungen/actions";
import type { AbweichungItem } from "@/app/abweichungen/actions";
import { completeAbweichungSchema } from "@/lib/abweichung-validation";

type CompleteInput = z.infer<typeof completeAbweichungSchema>;

export default function AbweichungErledigenDialog({
    item,
    onClose,
    onSaved,
}: {
    item: Pick<AbweichungItem, "id" | "primarschluessel">;
    onClose: () => void;
    onSaved: () => Promise<void>;
}) {
    const [error, setError] = useState<string | null>(null);
    const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<CompleteInput>({
        resolver: zodResolver(completeAbweichungSchema),
        defaultValues: { abweichungId: item.id, kommentar: "" },
    });

    const onSubmit = handleSubmit(async ({ abweichungId, kommentar }) => {
        setError(null);
        try {
            const result = await completeAbweichung(abweichungId, kommentar);
            if (!result.success) {
                setError(result.error ?? "Abweichung konnte nicht erledigt werden.");
                return;
            }
            await onSaved();
            onClose();
        } catch {
            setError("Verbindung fehlgeschlagen. Bitte die Liste aktualisieren und den Status prüfen.");
        }
    });

    return (
        <dialog className="modal modal-open">
            <div className="modal-box">
                <h3 className="text-lg font-bold">Abweichung erledigen</h3>
                <p className="mt-3 rounded-box bg-base-200 p-3 font-mono font-bold break-all">{item.primarschluessel}</p>
                <form onSubmit={(event) => void onSubmit(event)}>
                    <input type="hidden" {...register("abweichungId")} />
                    <label className="label mt-4" htmlFor="abweichung-kommentar">Kommentar (optional)</label>
                    <textarea id="abweichung-kommentar" {...register("kommentar")}
                        className="textarea textarea-bordered w-full" rows={3} maxLength={1000}
                        placeholder="z.B. Ware geprüft und geklärt" />
                    {errors.kommentar && <p className="mt-1 text-sm text-error">{errors.kommentar.message}</p>}
                    {errors.abweichungId && <p className="mt-1 text-sm text-error">{errors.abweichungId.message}</p>}
                    {error && <p role="alert" className="mt-2 text-sm text-error">{error}</p>}
                    <div className="modal-action">
                        <button type="button" className="btn" disabled={isSubmitting} onClick={onClose}>Abbrechen</button>
                        <button type="submit" className="btn btn-success gap-2" disabled={isSubmitting}>
                            {isSubmitting ? <span className="loading loading-spinner loading-sm" />
                                : <CheckCircle className="h-5 w-5" />}
                            Erledigt
                        </button>
                    </div>
                </form>
            </div>
            <button type="button" className="modal-backdrop" aria-label="Schliessen"
                disabled={isSubmitting} onClick={onClose} />
        </dialog>
    );
}
