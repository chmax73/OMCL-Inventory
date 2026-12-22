/**
 * Zeigt die Lagerpositions-Verwaltung nur verifizierten Admins.
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import { getVerifiedIdentity } from "@/lib/auth/identity";
import { isAdminRole } from "@/lib/auth/roles";
import { getLagerpositionen } from "./actions";
import LagerpositionenPanel from "./LagerpositionenPanel";

export default async function LagerpositionenPage() {
    const identity = await getVerifiedIdentity();
    if (!identity) redirect("/auth/login");
    if (identity.mustChangePassword) redirect("/auth/password");
    if (!isAdminRole(identity.appUser?.rolle)) {
        return <div className="alert alert-error">Diese Seite ist nur fuer Admins zugaenglich.
            <Link href="/" className="link">Zum Dashboard</Link>
        </div>;
    }
    const positionen = await getLagerpositionen().catch(() => null);
    if (positionen === null) {
        return <div className="alert alert-warning">
            Lagerpositionen konnten noch nicht geladen werden. Bitte zuerst die freigegebene Datenbank-Erweiterung einspielen.
        </div>;
    }
    return <LagerpositionenPanel positionen={positionen} />;
}
