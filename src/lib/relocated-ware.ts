/**
 * Eine Fehlort-Ware darf erst nach bestaetigter Verschiebung als IST gelten.
 * Der SOLL-Lagerplatz darf dabei bereits abgeschlossen sein.
 */

import { BearbStatus, type InventarTyp } from "@prisma/client";
import { createHmac, timingSafeEqual } from "node:crypto";

const OFFER_LIFETIME_MS = 2 * 60 * 60 * 1000;

type RelocationOffer = {
    userId: string;
    inventarId: string;
    sollWareId: string;
    fundortCode: string;
};

function offerSignature(offer: RelocationOffer, timestamp: number, secret: string) {
    return createHmac("sha256", secret)
        .update(JSON.stringify(["omcl-relocation-v1", offer.userId, offer.inventarId,
            offer.sollWareId, offer.fundortCode, timestamp]))
        .digest("hex");
}

export function signRelocationOffer(offer: RelocationOffer, now: number, secret: string) {
    return `${now}.${offerSignature(offer, now, secret)}`;
}

export function verifyRelocationOffer(
    token: string,
    offer: RelocationOffer,
    now: number,
    secret: string
) {
    const match = /^(\d{13})\.([a-f0-9]{64})$/.exec(token);
    if (!match) return false;
    const timestamp = Number(match[1]);
    if (timestamp > now + 60_000 || now - timestamp >= OFFER_LIFETIME_MS) return false;
    return timingSafeEqual(
        Buffer.from(match[2], "hex"),
        Buffer.from(offerSignature(offer, timestamp, secret), "hex")
    );
}

// Auch ein theoretisch leerer Platz ist ein Fundort, wenn er aktiv zum Inventartyp gehoert.
export function isValidFundort({
    hasSollWare,
    position,
    inventarTyp,
}: {
    hasSollWare: boolean;
    position: { aktiv: boolean; inventarTyp: InventarTyp | null } | null;
    inventarTyp: InventarTyp | null;
}): boolean {
    if (hasSollWare) return true;
    return Boolean(position?.aktiv && inventarTyp && position.inventarTyp === inventarTyp);
}

export function getRelocatedWareError({
    inventoryOpen,
    ware,
    inventarId,
    fundortCode,
    fundortExists,
    alreadyRecorded,
}: {
    inventoryOpen: boolean;
    ware: { inventarId: string; lagerplatzCode: string; bearbStatus: BearbStatus } | null;
    inventarId: string;
    fundortCode: string;
    fundortExists: boolean;
    alreadyRecorded: boolean;
}): string | null {
    if (!inventoryOpen) return "Das Inventar ist nicht mehr offen.";
    if (!ware || ware.inventarId !== inventarId || ware.bearbStatus === BearbStatus.vernichtet) {
        return "Diese Ware gehört nicht zu diesem offenen Inventar.";
    }
    if (!fundortExists || ware.lagerplatzCode === fundortCode) {
        return "Der Fundort passt nicht zu dieser Fehlort-Meldung.";
    }
    if (alreadyRecorded) return "Dieser Barcode wurde bereits erfasst.";
    return null;
}
