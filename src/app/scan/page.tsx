/**
 * Scan-Seite
 * ----------
 * Ermöglicht das Scannen von Barcodes an Lagerplätzen.
 * Zeigt SOLL-Waren und erfasst IST-Scans.
 */

"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
    ScanBarcode,
    MapPin,
    Package,
    CheckCircle,
    XCircle,
    AlertTriangle,
    ArrowLeft,
    Search,
    FlaskConical,
    Beaker,
    Eye,
    EyeOff,
} from "lucide-react";
import { useUser } from "@/context/UserContext";
import { getUppercaseBarcodeSuggestion } from "@/lib/barcode-validation";
import { getInventarLabel } from "@/lib/inventory-types";
import { getLocationRescanAction } from "@/lib/scan-location";
import { filterLagerplaetzeForOverview, getNextOpenLagerplatzCode, getScannedCountFromLagerplaetze } from "@/lib/scan-overview-progress";
import {
    getActiveInventar,
    getOpenInventareForScan,
    getLagerplaetze,
    getSollWarenForLagerplatz,
    scanBarcode,
    confirmSollWareManually,
    confirmRelocatedWare,
    confirmLagerplatz,
    confirmEmptyLagerplatz,
    isLagerplatzUeberprueft,
    reopenLagerplatz,
    type ActiveInventar,
    type LagerplatzInfo,
    type SollWare,
    type ScanResult,
} from "./actions";

// Fehler-Ton abspielen: zwei kurze tiefe Pieptöne (Web Audio API)
function playErrorBeep() {
    try {
        const ctx = new AudioContext();
        const playTone = (startTime: number) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.type = "square";
            osc.frequency.value = 300; // tiefer Ton = Fehler
            gain.gain.value = 0.3;
            osc.start(startTime);
            osc.stop(startTime + 0.15);
        };
        playTone(ctx.currentTime);
        playTone(ctx.currentTime + 0.25);
    } catch {
        // Audio nicht verfügbar – ignorieren
    }
}

export default function ScanPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user } = useUser();
    const userId = user?.id;
    const barcodeInputRef = useRef<HTMLInputElement>(null);
    const scanInFlightRef = useRef(false);
    const refreshVersionRef = useRef(0);
    const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const completedLocationRef = useRef<string | null>(null);
    const overviewFocusCodeRef = useRef<string | null>(null);
    const inventarIdParam = searchParams.get("inventarId") || undefined;

    const [inventar, setInventar] = useState<ActiveInventar | null>(null);
    const [openInventare, setOpenInventare] = useState<{ id: string; typ: ActiveInventar["typ"] }[]>([]);
    const [lagerplaetze, setLagerplaetze] = useState<LagerplatzInfo[]>([]);
    const [selectedLagerplatz, setSelectedLagerplatz] = useState<string | null>(null);
    const [sollWaren, setSollWaren] = useState<SollWare[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isScanning, setIsScanning] = useState(false);
    const [manualConfirmId, setManualConfirmId] = useState<string | null>(null);
    const [barcode, setBarcode] = useState("");
    const [lastScanResult, setLastScanResult] = useState<ScanResult | null>(null);
    const pendingMove = lastScanResult?.moveConfirmation;
    const [searchTerm, setSearchTerm] = useState("");
    const [hideVerified, setHideVerified] = useState(false);
    const [isUeberprueft, setIsUeberprueft] = useState(false);
    const [isConfirming, setIsConfirming] = useState(false);
    const [isReturningToOverview, setIsReturningToOverview] = useState(false);

    useEffect(() => () => {
        if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
    }, []);

    useEffect(() => {
        if (selectedLagerplatz || isReturningToOverview || !overviewFocusCodeRef.current) return;
        const code = overviewFocusCodeRef.current;
        const frame = requestAnimationFrame(() => {
            const card = Array.from(document.querySelectorAll<HTMLElement>("[data-lagerplatz-code]"))
                .find((element) => element.dataset.lagerplatzCode === code);
            if (card) {
                card.scrollIntoView({ block: "center", behavior: "auto" });
                overviewFocusCodeRef.current = null;
            }
        });
        return () => cancelAnimationFrame(frame);
    }, [selectedLagerplatz, isReturningToOverview, lagerplaetze, hideVerified, searchTerm]);

    // Daten laden
    useEffect(() => {
        if (!userId) return;
        async function loadData() {
            setIsLoading(true);
            try {
                const choices = inventarIdParam ? [] : await getOpenInventareForScan();
                setOpenInventare(choices);
                const selectedId = inventarIdParam || (choices.length === 1 ? choices[0].id : null);
                const activeInventar = selectedId ? await getActiveInventar(selectedId) : null;
                setInventar(activeInventar);
                setSelectedLagerplatz(null);

                if (activeInventar) {
                    const plaetze = await getLagerplaetze(activeInventar.id);
                    setLagerplaetze(plaetze);
                } else {
                    setLagerplaetze([]);
                }
            } catch (error) {
                console.error("Scan-Daten konnten nicht geladen werden:", error);
            } finally {
                setIsLoading(false);
            }
        }
        loadData();
    }, [inventarIdParam, userId]);

    // SOLL-Waren und Überprüft-Status laden wenn Lagerplatz gewählt
    useEffect(() => {
        const requestVersion = ++refreshVersionRef.current;
        if (!userId || !inventar || !selectedLagerplatz) return;
        const inventarId = inventar.id;
        const lagerplatzCode = selectedLagerplatz;

        async function loadSollWaren() {
            try {
                const [waren, ueberprueft] = await Promise.all([
                    getSollWarenForLagerplatz(inventarId, lagerplatzCode),
                    isLagerplatzUeberprueft(inventarId, lagerplatzCode),
                ]);
                if (requestVersion !== refreshVersionRef.current) return;
                setSollWaren(waren);
                setIsUeberprueft(ueberprueft);
            } catch (error) {
                console.error("Lagerplatz konnte nicht geladen werden:", error instanceof Error ? error.name : "unbekannt");
            }
        }
        loadSollWaren();
    }, [inventar, selectedLagerplatz, userId]);

    // Erst nach dem Rendern des wieder beschreibbaren Feldes fokussieren.
    useEffect(() => {
        if (selectedLagerplatz && !isScanning && !isUeberprueft && !pendingMove) {
            barcodeInputRef.current?.focus();
        }
    }, [selectedLagerplatz, isScanning, isUeberprueft, pendingMove]);

    // Barcode scannen
    const handleScan = async () => {
        if (!barcode.trim() || !inventar || !selectedLagerplatz || !user || pendingMove ||
            scanInFlightRef.current || isReturningToOverview) return;
        let scannedBarcode = barcode.trim();
        const suggestion = getUppercaseBarcodeSuggestion(scannedBarcode, inventar.typ);
        if (suggestion) {
            const confirmed = window.confirm(
                `Meinten Sie "${suggestion}" mit grossem ${suggestion[0]}? Nur mit "Ja" wird dieser Barcode geprüft.`
            );
            if (!confirmed) {
                setLastScanResult({ success: false, error: "Ungültiger Barcode. Bitte mit dem richtigen Grossbuchstaben eingeben." });
                playErrorBeep();
                barcodeInputRef.current?.focus();
                return;
            }
            scannedBarcode = suggestion;
        }
        const lagerplatzCode = selectedLagerplatz;
        const inventarId = inventar.id;
        scanInFlightRef.current = true;
        setIsScanning(true);
        try {
            const rescanAction = getLocationRescanAction(
                scannedBarcode, lagerplaetze.find((lp) => lp.code === lagerplatzCode)
            );
            // Bereits abgeschlossen: weiterer Scan desselben Codes aendert nichts.
            if (rescanAction && isUeberprueft) return;
            if (rescanAction === "abschliessen" || rescanAction === "nachfragen") {
                if (rescanAction === "nachfragen" && !window.confirm(
                    `An Lagerplatz ${lagerplatzCode} wurde noch keine SOLL-Ware gescannt. ` +
                    "Trotzdem abschliessen? Alle offenen SOLL-Waren werden als fehlend erfasst."
                )) {
                    setLastScanResult(null);
                    return;
                }
                await completeLagerplatz(inventarId, lagerplatzCode);
                return;
            }
            if (rescanAction === "leer") {
                const emptyResult = await confirmEmptyLagerplatz(inventarId, lagerplatzCode);
                if (emptyResult.success) {
                    setLastScanResult({ success: true, scanTyp: "ok", message: `Lagerposition ${lagerplatzCode} geprüft und leer.` });
                    setIsUeberprueft(true);
                    setFehlendeWarenCount(0);
                    completedLocationRef.current = lagerplatzCode;
                    returnTimerRef.current = setTimeout(() => {
                        returnTimerRef.current = null;
                        void returnToOverview();
                    }, 1500);
                } else {
                    setLastScanResult({ success: false, error: emptyResult.error });
                    playErrorBeep();
                }
                return;
            }
            const result = await scanBarcode(inventarId, lagerplatzCode, scannedBarcode);
            setLastScanResult(result);

            if (result.success) {
                if (result.scanTyp && result.scanTyp !== "ok") playErrorBeep();
                if (result.scanTyp === "falsch") return;
                const requestVersion = ++refreshVersionRef.current;
                void Promise.all([
                    getSollWarenForLagerplatz(inventarId, lagerplatzCode),
                    getLagerplaetze(inventarId),
                ]).then(([waren, plaetze]) => {
                    if (requestVersion !== refreshVersionRef.current) return;
                    setSollWaren(waren);
                    setLagerplaetze(plaetze);
                }).catch((error: unknown) => {
                    console.error("Scan-Ansicht konnte nicht aktualisiert werden:", error instanceof Error ? error.name : "unbekannt");
                });
            } else {
                playErrorBeep();
            }
        } catch {
            setLastScanResult({ success: false, error: "Scan fehlgeschlagen. Bitte Verbindung pruefen und erneut versuchen." });
            playErrorBeep();
        } finally {
            setBarcode("");
            scanInFlightRef.current = false;
            setIsScanning(false);
        }
    };

    const handleConfirmMove = async () => {
        if (!pendingMove || !inventar || !selectedLagerplatz || !user ||
            pendingMove.inventarId !== inventar.id || pendingMove.fundortCode !== selectedLagerplatz ||
            scanInFlightRef.current || isReturningToOverview) return;
        if (!window.confirm(
            `${pendingMove.primarschluessel} wurde wirklich von ${pendingMove.fundortCode} an den SOLL-Lagerplatz ${pendingMove.sollLagerplatzCode} verschoben? ` +
            "Erst mit «OK» wird die Ware dort als IST erfasst, auch wenn der SOLL-Lagerplatz abgeschlossen ist. " +
            "Bereits offene Abweichungen zu dieser Ware werden als verworfen markiert und bleiben im Verlauf nachvollziehbar."
        )) return;

        scanInFlightRef.current = true;
        setIsScanning(true);
        try {
            const result = await confirmRelocatedWare(
                pendingMove.inventarId, pendingMove.sollWareId, pendingMove.fundortCode, pendingMove.token
            );
            setLastScanResult(result.success ? result : { ...result, moveConfirmation: pendingMove });
            if (!result.success) {
                playErrorBeep();
                return;
            }
            const requestVersion = ++refreshVersionRef.current;
            void Promise.all([
                getSollWarenForLagerplatz(inventar.id, selectedLagerplatz),
                getLagerplaetze(inventar.id),
            ]).then(([waren, plaetze]) => {
                if (requestVersion !== refreshVersionRef.current) return;
                setSollWaren(waren);
                setLagerplaetze(plaetze);
            }).catch((error: unknown) => {
                console.error("Scan-Ansicht konnte nicht aktualisiert werden:", error instanceof Error ? error.name : "unbekannt");
            });
        } catch {
            setLastScanResult({
                success: false,
                error: "Verschiebung konnte nicht gespeichert werden. Bitte Verbindung prüfen.",
                moveConfirmation: pendingMove,
            });
            playErrorBeep();
        } finally {
            scanInFlightRef.current = false;
            setIsScanning(false);
        }
    };

    const handleConfirmManual = async (ware: SollWare) => {
        if (!inventar || !selectedLagerplatz || !user || ware.isNeu || ware.gescannt ||
            isUeberprueft || scanInFlightRef.current || isReturningToOverview) return;
        if (!window.confirm(`${ware.primarschluessel} ist physisch an Lagerplatz ${selectedLagerplatz} vorhanden? Manuell bestätigen?`)) return;

        const inventarId = inventar.id;
        const lagerplatzCode = selectedLagerplatz;
        const requestVersion = ++refreshVersionRef.current;
        scanInFlightRef.current = true;
        setIsScanning(true);
        setManualConfirmId(ware.id);
        try {
            const result = await confirmSollWareManually(inventarId, lagerplatzCode, ware.id);
            setLastScanResult(result);
            if (!result.success) {
                playErrorBeep();
                return;
            }
            try {
                const [waren, plaetze] = await Promise.all([
                    getSollWarenForLagerplatz(inventarId, lagerplatzCode),
                    getLagerplaetze(inventarId),
                ]);
                if (requestVersion !== refreshVersionRef.current) return;
                setSollWaren(waren);
                setLagerplaetze(plaetze);
            } catch {
                setLastScanResult({
                    success: true,
                    scanTyp: "ok",
                    message: "Ware manuell bestätigt. Anzeige konnte nicht aktualisiert werden; bitte Seite neu laden.",
                });
            }
        } catch {
            setLastScanResult({ success: false, error: "Manuelle Bestätigung fehlgeschlagen. Bitte Verbindung prüfen." });
            playErrorBeep();
        } finally {
            setManualConfirmId(null);
            scanInFlightRef.current = false;
            setIsScanning(false);
        }
    };

    // Enter-Taste zum Scannen
    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Enter") {
            e.preventDefault();
            handleScan();
        }
    };

    // State für Anzahl fehlender Waren
    const [fehlendeWarenCount, setFehlendeWarenCount] = useState<number | null>(null);

    const returnToOverview = async () => {
        if (!inventar || scanInFlightRef.current || isReturningToOverview) return;
        const requestVersion = ++refreshVersionRef.current;
        setIsReturningToOverview(true);
        try {
            const [aktuellesInventar, plaetze] = await Promise.all([
                getActiveInventar(inventar.id),
                getLagerplaetze(inventar.id),
            ]);
            if (requestVersion !== refreshVersionRef.current) return;
            setInventar(aktuellesInventar);
            setLagerplaetze(plaetze);
            const completedCode = completedLocationRef.current;
            completedLocationRef.current = null;
            overviewFocusCodeRef.current = completedCode
                ? getNextOpenLagerplatzCode(plaetze, completedCode) ?? (hideVerified ? null : completedCode)
                : null;
            if (completedCode) setSearchTerm("");
            setSelectedLagerplatz(null);
            setLastScanResult(null);
            setIsUeberprueft(false);
            setFehlendeWarenCount(null);
        } catch (error) {
            console.error("Lagerplatz-Übersicht konnte nicht aktualisiert werden:", error);
            setLastScanResult({ success: false, error: "Übersicht konnte nicht aktualisiert werden. Bitte Seite neu laden." });
        } finally {
            setIsReturningToOverview(false);
        }
    };

    const handleBackToOverview = () => {
        if (returnTimerRef.current) {
            clearTimeout(returnTimerRef.current);
            returnTimerRef.current = null;
        }
        void returnToOverview();
    };

    // Gemeinsamer Abschluss fuer den Knopf und den erneuten Lagerplatz-Scan
    const completeLagerplatz = async (inventarId: string, lagerplatzCode: string) => {
        const result = await confirmLagerplatz(inventarId, lagerplatzCode);
        if (!result.success) {
            setLastScanResult({ success: false, error: result.error });
            playErrorBeep();
            return;
        }
        const fehlend = result.fehlendeWaren ?? 0;
        setLastScanResult(fehlend > 0
            ? { success: true, message: `Lagerplatz ${lagerplatzCode} abgeschlossen. ${fehlend} fehlende Ware(n) als Abweichung erfasst.` }
            : { success: true, scanTyp: "ok", message: `Lagerplatz ${lagerplatzCode} abgeschlossen.` });
        setIsUeberprueft(true);
        setFehlendeWarenCount(fehlend);
        completedLocationRef.current = lagerplatzCode;
        // Zurück zur Lagerplatz-Auswahl nach längerem Timeout wenn Abweichungen
        returnTimerRef.current = setTimeout(() => {
            returnTimerRef.current = null;
            void returnToOverview();
        }, fehlend > 0 ? 3000 : 1500);
    };

    // Lagerplatz per Knopf als überprüft markieren
    const handleConfirmLagerplatz = async () => {
        if (!inventar || !selectedLagerplatz || !user || scanInFlightRef.current || isReturningToOverview) return;

        scanInFlightRef.current = true;
        setIsConfirming(true);
        try {
            await completeLagerplatz(inventar.id, selectedLagerplatz);
        } catch {
            setLastScanResult({ success: false, error: "Lagerplatz konnte nicht abgeschlossen werden. Bitte Verbindung prüfen." });
            playErrorBeep();
        } finally {
            scanInFlightRef.current = false;
            setIsConfirming(false);
        }
    };

    // Gefilterte Lagerplätze
    const filteredLagerplaetze = filterLagerplaetzeForOverview(lagerplaetze, searchTerm, hideVerified);
    const verifiedCount = lagerplaetze.filter((lp) => lp.ueberprueft).length;

    // Nicht angemeldet
    if (!user) {
        return (
            <div className="max-w-md mx-auto mt-12">
                <div className="card bg-base-200 shadow-xl">
                    <div className="card-body text-center">
                        <AlertTriangle className="w-16 h-16 text-warning mx-auto mb-4" />
                        <h1 className="text-2xl font-bold">Nicht angemeldet</h1>
                        <p className="text-base-content/70 mt-2">
                            Bitte melde dich an, um zu scannen.
                        </p>
                        <div className="card-actions justify-center mt-4">
                            <button onClick={() => router.push("/login")} className="btn btn-primary">
                                Zur Anmeldung
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (isLoading) {
        return (
            <div className="flex items-center justify-center min-h-[60vh]">
                <span className="loading loading-spinner loading-lg text-primary"></span>
            </div>
        );
    }

    if (!inventar && openInventare.length > 1 && !inventarIdParam) {
        return (
            <div className="mx-auto max-w-2xl space-y-4">
                <h1 className="text-3xl font-bold">Inventar zum Scannen wählen</h1>
                <p className="text-base-content/70">Mehrere Inventare sind gleichzeitig offen. Wähle das richtige Inventar, bevor Du einen Lagerplatz scannst.</p>
                {openInventare.map((choice) => (
                    <button
                        key={choice.id}
                        type="button"
                        onClick={() => router.push(`/scan?inventarId=${choice.id}`)}
                        className={`flex w-full items-center gap-3 rounded-box border p-5 text-left font-semibold ${choice.typ === "MUSTER"
                            ? "border-sky-200 bg-sky-100 text-sky-950"
                            : choice.typ === "SUBSTANZEN"
                                ? "border-rose-200 bg-rose-100 text-rose-950"
                                : "border-emerald-200 bg-emerald-100 text-emerald-950"}`}
                    >
                        {choice.typ === "MUSTER" ? <Package className="h-6 w-6" /> : choice.typ === "SUBSTANZEN" ? <FlaskConical className="h-6 w-6" /> : <Beaker className="h-6 w-6" />}
                        {getInventarLabel(choice.typ)}
                    </button>
                ))}
            </div>
        );
    }

    // Kein aktives Inventar
    if (!inventar) {
        return (
            <div className="max-w-md mx-auto mt-12">
                <div className="card bg-base-200 shadow-xl">
                    <div className="card-body text-center">
                        <AlertTriangle className="w-16 h-16 text-warning mx-auto mb-4" />
                        <h1 className="text-2xl font-bold">Kein offenes Inventar</h1>
                        <p className="text-base-content/70 mt-2">
                            Es gibt kein aktives Inventar zum Scannen.
                        </p>
                        <div className="card-actions justify-center mt-4">
                            {user.rolle === "admin" && (
                                <button onClick={() => router.push("/inventar/neu")} className="btn btn-primary">
                                    Neues Inventar erstellen
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // Kein Lagerplatz gewählt - Lagerplatz-Auswahl anzeigen
    if (!selectedLagerplatz) {
        return (
            <div className="space-y-6">
                <div className={`rounded-box border p-5 ${inventar.typ === "MUSTER"
                    ? "border-sky-200 bg-sky-100 text-sky-950"
                    : inventar.typ === "SUBSTANZEN"
                        ? "border-rose-200 bg-rose-100 text-rose-950"
                        : "border-emerald-200 bg-emerald-100 text-emerald-950"}`}>
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-3">
                            <div className="rounded-xl bg-white/70 p-3">
                                {inventar.typ === "MUSTER"
                                    ? <Package className="h-6 w-6" />
                                    : inventar.typ === "SUBSTANZEN"
                                        ? <FlaskConical className="h-6 w-6" />
                                        : <Beaker className="h-6 w-6" />}
                            </div>
                            <div>
                                <p className="text-xs font-bold uppercase tracking-widest">
                                    {getInventarLabel(inventar.typ)}-Inventar
                                </p>
                                <h1 className="text-3xl font-bold">Lagerplatz wählen</h1>
                            </div>
                        </div>
                        <div className="self-start rounded-full bg-white/80 px-4 py-2 text-sm font-semibold sm:self-auto">
                            {getScannedCountFromLagerplaetze(lagerplaetze)} / {inventar.sollWarenCount} gescannt
                        </div>
                    </div>
                </div>

                {/* Suche mit Auto-Select bei exaktem Match */}
                <div className="form-control">
                    <div className="input-group">
                        <span className="bg-base-200">
                            <Search className="w-5 h-5" />
                        </span>
                        <input
                            type="text"
                            placeholder="Lagerplatz scannen oder suchen..."
                            className="input input-bordered w-full"
                            value={searchTerm}
                            onChange={(e) => {
                                const value = e.target.value;
                                setSearchTerm(value);
                                // Auto-Select wenn exakter Match gefunden
                                const exactMatch = lagerplaetze.find(
                                    (lp) => lp.code.toLowerCase() === value.toLowerCase() &&
                                        (!hideVerified || !lp.ueberprueft)
                                );
                                if (exactMatch) {
                                    setSelectedLagerplatz(exactMatch.code);
                                    setSearchTerm("");
                                }
                            }}
                            autoFocus
                        />
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                        type="button"
                        className="btn btn-outline btn-sm gap-2"
                        aria-pressed={hideVerified}
                        onClick={() => setHideVerified((current) => !current)}
                    >
                        {hideVerified ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                        {hideVerified ? "Überprüfte anzeigen" : "Überprüfte ausblenden"} ({verifiedCount})
                    </button>
                    <span className="text-sm text-base-content/70">
                        {filteredLagerplaetze.length} von {lagerplaetze.length} Lagerplätzen angezeigt
                    </span>
                </div>

                {/* Lagerplatz-Liste */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredLagerplaetze.map((lp) => (
                        <div
                            key={lp.code}
                            data-lagerplatz-code={lp.code}
                            className={`card transition-colors ${lp.ueberprueft
                                ? "bg-success/20 border-2 border-success"
                                : "bg-base-200 hover:bg-base-300"
                                }`}
                        >
                            <div className="card-body p-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <MapPin className={`w-5 h-5 ${lp.ueberprueft ? "text-success" : "text-primary"}`} />
                                        <span className="font-bold">{lp.code}</span>
                                    </div>
                                    {lp.ueberprueft && (
                                        <span className="badge badge-success gap-1">
                                            <CheckCircle className="w-3 h-3" />
                                            Überprüft
                                        </span>
                                    )}
                                </div>
                                {lp.raum && <p className="text-sm text-base-content/70">{lp.raum}</p>}
                                <div className="mt-2">
                                    <progress
                                        className={`progress w-full ${lp.ueberprueft ? "progress-success" : "progress-warning"}`}
                                        value={lp.istCount}
                                        max={lp.sollCount}
                                    ></progress>
                                    <p className="text-xs text-right mt-1">
                                        {lp.istCount} / {lp.sollCount}
                                    </p>
                                </div>
                                {/* Buttons */}
                                <div className="mt-3 flex gap-2">
                                    {lp.ueberprueft ? (
                                        <>
                                            <span className="text-sm text-success font-semibold flex items-center gap-1">
                                                <CheckCircle className="w-4 h-4" />
                                                Abgeschlossen
                                            </span>
                                            <button
                                                onClick={async (e) => {
                                                    e.stopPropagation();
                                                    if (!inventar || !user) return;
                                                    if (!confirm(`Lagerplatz ${lp.code} wiedereröffnen?`)) return;
                                                    await reopenLagerplatz(inventar.id, lp.code);
                                                    const plaetze = await getLagerplaetze(inventar.id);
                                                    setLagerplaetze(plaetze);
                                                }}
                                                className="btn btn-sm btn-ghost btn-xs text-warning"
                                            >
                                                Wiedereröffnen
                                            </button>
                                        </>
                                    ) : (
                                        <button
                                            onClick={() => setSelectedLagerplatz(lp.code)}
                                            className="btn btn-sm btn-primary flex-1"
                                        >
                                            Scannen
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                {filteredLagerplaetze.length === 0 && (
                    <div className="text-center py-8 text-base-content/50">
                        <MapPin className="w-12 h-12 mx-auto mb-2 opacity-50" />
                        <p>{hideVerified ? "Keine nicht überprüften Lagerplätze gefunden. Überprüfte bei Bedarf wieder anzeigen." : "Keine Lagerplätze gefunden"}</p>
                    </div>
                )}
            </div>
        );
    }

    // Lagerplatz gewählt - Scan-Interface anzeigen
    const currentLagerplatz = lagerplaetze.find((lp) => lp.code === selectedLagerplatz);
    const unscannedCount = sollWaren.filter((w) => !w.gescannt).length;

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                    <button onClick={handleBackToOverview} disabled={isScanning || isReturningToOverview} className="btn btn-ghost btn-sm">
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div>
                        <h1 className="text-2xl font-bold flex items-center gap-2">
                            <MapPin className="w-6 h-6 text-primary" />
                            {selectedLagerplatz}
                        </h1>
                        {currentLagerplatz?.raum && (
                            <p className="text-base-content/70">{currentLagerplatz.raum}</p>
                        )}
                        <p className="text-xs text-base-content/70">{getInventarLabel(inventar.typ)}-Inventar</p>
                    </div>
                </div>
                <div className="badge badge-lg badge-primary gap-2">
                    {sollWaren.filter((w) => w.gescannt).length} / {sollWaren.length} gescannt
                </div>
            </div>

            {/* Barcode-Eingabe */}
            <div className="card bg-base-200">
                <div className="card-body">
                    <div className="flex flex-col gap-3 sm:flex-row sm:gap-4">
                        <input
                            ref={barcodeInputRef}
                            type="text"
                            placeholder="Barcode scannen oder eingeben..."
                            className="input input-bordered input-lg w-full min-w-0 flex-1"
                            value={barcode}
                            onChange={(e) => setBarcode(e.target.value)}
                            onKeyDown={handleKeyDown}
                            readOnly={isScanning || isReturningToOverview || !!pendingMove}
                        />
                        <button
                            onClick={handleScan}
                            disabled={!barcode.trim() || isScanning || isReturningToOverview || !!pendingMove}
                            className="btn btn-primary btn-lg w-full sm:w-auto"
                        >
                            {isScanning ? (
                                <span className="loading loading-spinner"></span>
                            ) : (
                                <ScanBarcode className="w-6 h-6" />
                            )}
                        </button>
                    </div>
                    {currentLagerplatz?.sollCount === 0 && sollWaren.length === 0 && !isUeberprueft && (
                        <p className="mt-3 text-sm text-base-content/70">
                            Falls die Position physisch leer ist: den Lagerplatzcode {selectedLagerplatz} ein zweites Mal scannen.
                            Gefundene Ware stattdessen mit ihrem M- oder S-Barcode erfassen.
                        </p>
                    )}

                    {Boolean(currentLagerplatz?.sollCount) && !isUeberprueft && (
                        <p className="mt-3 text-sm text-base-content/70">
                            Alles gescannt? Zum Abschliessen den Lagerplatzcode {selectedLagerplatz} erneut scannen.
                            Noch offene Waren werden als fehlend erfasst.
                        </p>
                    )}

                    {/* Letztes Scan-Ergebnis */}
                    {lastScanResult && (
                        <div
                            className={`alert mt-4 ${lastScanResult.success
                                ? lastScanResult.scanTyp === "ok"
                                    ? "alert-success"
                                    : "alert-warning"
                                : "alert-error"
                                }`}
                        >
                            {lastScanResult.success ? (
                                lastScanResult.scanTyp === "ok" ? (
                                    <CheckCircle className="w-5 h-5" />
                                ) : (
                                    <AlertTriangle className="w-5 h-5" />
                                )
                            ) : (
                                <XCircle className="w-5 h-5" />
                            )}
                            <div>
                                <span>{lastScanResult.message || lastScanResult.error}</span>
                                {pendingMove && (
                                    <div className="mt-2 space-y-2">
                                        <p className="text-sm">
                                            Bitte die Ware zuerst physisch an Lagerplatz {pendingMove.sollLagerplatzCode} verschieben.
                                            Ohne Bestätigung wird kein IST-Scan erfasst.
                                        </p>
                                        <div className="flex flex-wrap gap-2">
                                            <button
                                                type="button"
                                                className="btn btn-success btn-sm"
                                                disabled={isScanning}
                                                onClick={() => void handleConfirmMove()}
                                            >
                                                Verschoben und bestätigen
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-ghost btn-sm"
                                                disabled={isScanning}
                                                onClick={() => setLastScanResult(null)}
                                            >
                                                Noch nicht verschoben
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Waren-Liste (SOLL + NEU gefunden) */}
            <div className="card bg-base-200">
                <div className="card-body">
                    <h2 className="card-title">
                        Waren an diesem Lagerplatz
                        {unscannedCount > 0 && (
                            <span className="badge badge-warning">{unscannedCount} offen</span>
                        )}
                        {sollWaren.filter(w => w.isNeu).length > 0 && (
                            <span className="badge badge-info">{sollWaren.filter(w => w.isNeu).length} neu gefunden</span>
                        )}
                    </h2>
                    {!isUeberprueft && unscannedCount > 0 && (
                        <p className="text-sm text-base-content/70">
                            Barcode nicht lesbar? Nur physisch vorhandene Waren mit «Bestätigen» manuell erfassen.
                        </p>
                    )}

                    <div className="overflow-x-auto">
                        <table className="table">
                            <thead>
                                <tr>
                                    <th>Status</th>
                                    <th>Barcode</th>
                                    <th>Bezeichnung</th>
                                    <th>Temperatur</th>
                                </tr>
                            </thead>
                            <tbody>
                                {/* Zuerst SOLL-Waren (nicht gescannt) */}
                                {sollWaren.filter(w => !w.isNeu && !w.gescannt).map((ware) => (
                                    <tr key={ware.id}>
                                        <td>
                                            <div className="flex items-center gap-2">
                                                <span className="badge badge-ghost gap-1">
                                                    <Package className="w-3 h-3" />
                                                    Offen
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => void handleConfirmManual(ware)}
                                                    disabled={isUeberprueft || isScanning || isReturningToOverview}
                                                    className="btn btn-outline btn-success btn-xs gap-1"
                                                    title="Ware nach physischer Prüfung manuell bestätigen"
                                                    aria-label={`${ware.primarschluessel} manuell bestätigen`}
                                                >
                                                    {manualConfirmId === ware.id
                                                        ? <span className="loading loading-spinner loading-xs" />
                                                        : <CheckCircle className="h-3 w-3" />}
                                                    Bestätigen
                                                </button>
                                            </div>
                                        </td>
                                        <td className="font-mono">{ware.primarschluessel}</td>
                                        <td>{ware.bezeichnung || "-"}</td>
                                        <td>{ware.temperatur || "-"}</td>
                                    </tr>
                                ))}
                                {/* Dann gescannte SOLL-Waren */}
                                {sollWaren.filter(w => !w.isNeu && w.gescannt).map((ware) => (
                                    <tr key={ware.id} className="opacity-50">
                                        <td>
                                            {ware.scanTyp === "ok" ? (
                                                <span className="badge badge-success gap-1">
                                                    <CheckCircle className="w-3 h-3" />
                                                    {ware.manuellBestaetigt ? "Manuell" : "OK"}
                                                </span>
                                            ) : (
                                                <span className="badge badge-warning gap-1">
                                                    <AlertTriangle className="w-3 h-3" />
                                                    Falsch
                                                </span>
                                            )}
                                        </td>
                                        <td className="font-mono">{ware.primarschluessel}</td>
                                        <td>{ware.bezeichnung || "-"}</td>
                                        <td>{ware.temperatur || "-"}</td>
                                    </tr>
                                ))}
                                {/* Zuletzt NEU gefundene Waren */}
                                {sollWaren.filter(w => w.isNeu).map((ware) => (
                                    <tr key={ware.id} className="bg-info/10">
                                        <td>
                                            <span className="badge badge-info gap-1">
                                                <AlertTriangle className="w-3 h-3" />
                                                Neu gefunden
                                            </span>
                                        </td>
                                        <td className="font-mono">{ware.primarschluessel}</td>
                                        <td className="italic text-base-content/50">Nicht im SOLL</td>
                                        <td>-</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Bestätigungs-Button */}
                    <div className="mt-6 flex justify-end">
                        {isUeberprueft ? (
                            <div className={`alert ${fehlendeWarenCount && fehlendeWarenCount > 0 ? "alert-warning" : "alert-success"}`}>
                                <CheckCircle className="w-5 h-5" />
                                <div>
                                    <span className="font-bold">Lagerplatz wurde als überprüft markiert!</span>
                                    {fehlendeWarenCount !== null && fehlendeWarenCount > 0 && (
                                        <p className="text-sm mt-1">
                                            {fehlendeWarenCount} fehlende Ware(n) als Abweichung erfasst.
                                        </p>
                                    )}
                                </div>
                            </div>
                        ) : currentLagerplatz?.sollCount === 0 && sollWaren.length === 0 ? (
                            <p className="text-sm text-base-content/70">
                                Für eine leere Position bitte den Lagerplatzcode erneut scannen.
                            </p>
                        ) : (
                            <button
                                onClick={handleConfirmLagerplatz}
                                disabled={isConfirming || isScanning || isReturningToOverview}
                                className="btn btn-success btn-lg gap-2"
                            >
                                {isConfirming ? (
                                    <>
                                        <span className="loading loading-spinner loading-sm"></span>
                                        Wird bestätigt...
                                    </>
                                ) : (
                                    <>
                                        <CheckCircle className="w-5 h-5" />
                                        Scan Lagerposition beendet
                                    </>
                                )}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
