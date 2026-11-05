/**
 * Hält die vereinbarten Ausnahmen des Chemikalien-Auszuges beim Import fest.
 */

export function chemicalLocationSkipReason(location: unknown, eliminated: boolean): "missing" | "rack" | null {
    const code = String(location ?? "").trim();
    if (/Fach\/Rack\s*[12]\b/i.test(code)) return "rack";
    // Eliminierte Lots bleiben als Kontroll-Eintraege erhalten, brauchen aber keinen Lagerplatz.
    if (!code && !eliminated) return "missing";
    return null;
}
