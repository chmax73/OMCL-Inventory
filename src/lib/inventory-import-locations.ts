/**
 * Labor- und Entsorgungsraeume werden bei allen Inventartypen nicht importiert.
 */

export function isExcludedInventoryLocation(location: unknown): boolean {
    if (typeof location === "number" && !Number.isInteger(location)) return false;
    const code = String(location ?? "").trim();
    const match = /^(\d{4})(?:$|[\s/-])/.exec(code);
    if (!match) return false;

    const room = Number(match[1]);
    return room === 3300 || (room >= 3001 && room <= 3099) || (room >= 8001 && room <= 8200);
}
