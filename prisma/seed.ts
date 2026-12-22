/**
 * Prisma Seed Script
 * ------------------
 * Dieses Skript erstellt Testdaten für die Entwicklungsumgebung.
 * Es wird mit `npx prisma db seed` ausgeführt.
 */

import { PrismaClient, UserRole, WareTyp, ScanTyp, AbweichungTyp, BearbStatus, InventarTyp } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { config } from "dotenv";
import path from "path";
import { getPostgresPoolConfig } from "../src/lib/postgres-pool";

// Lade Umgebungsvariablen aus .env.local
config({ path: path.resolve(process.cwd(), ".env.local") });
config({ path: path.resolve(process.cwd(), ".env") });

// Prisma 7: Driver Adapter für PostgreSQL mit SSL
const pool = new Pool(getPostgresPoolConfig(process.env.DATABASE_URL, process.env.SUPABASE_DB_CA_CERT));
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
    console.log("🌱 Starte Seeding...");

    // -------------------------------------------------------------------------
    // 1. Benutzer erstellen
    // -------------------------------------------------------------------------
    console.log("👤 Erstelle Benutzer...");

    const adminUser = await prisma.user.create({
        data: {
            name: "Anna Admin",
            rolle: UserRole.admin,
        },
    });

    const verantwortlicherUser = await prisma.user.create({
        data: {
            name: "Viktor Verantwortlich",
            rolle: UserRole.verantwortlich,
        },
    });

    const normalUser = await prisma.user.create({
        data: {
            name: "Urs User",
            rolle: UserRole.user,
        },
    });

    console.log(`   ✓ ${adminUser.name} (Admin)`);
    console.log(`   ✓ ${verantwortlicherUser.name} (Verantwortlich)`);
    console.log(`   ✓ ${normalUser.name} (User)`);

    // -------------------------------------------------------------------------
    // 2. Drei voneinander unabhaengige Inventare erstellen
    // -------------------------------------------------------------------------
    console.log("📋 Erstelle Inventare...");

    const inventarMuster = await prisma.inventar.create({
        data: {
            erstelltVonId: verantwortlicherUser.id,
            typ: InventarTyp.MUSTER,
            abgeschlossen: false,
        },
    });

    const inventarSubstanzen = await prisma.inventar.create({
        data: {
            erstelltVonId: verantwortlicherUser.id,
            typ: InventarTyp.SUBSTANZEN,
            abgeschlossen: false,
        },
    });

    const inventarChemikalien = await prisma.inventar.create({
        data: {
            erstelltVonId: verantwortlicherUser.id,
            typ: InventarTyp.CHEMIKALIEN_SAEULEN,
            abgeschlossen: false,
        },
    });

    console.log(`   ✓ Muster-Inventar erstellt (ID: ${inventarMuster.id.substring(0, 8)}...)`);
    console.log(`   ✓ Substanzen-Inventar erstellt (ID: ${inventarSubstanzen.id.substring(0, 8)}...)`);
    console.log(`   ✓ Chemikalien und Saeulen erstellt (ID: ${inventarChemikalien.id.substring(0, 8)}...)`);

    // Kleiner Lagerpositions-Katalog fuer lokale Testdaten (nicht die produktive SOLL-Liste).
    await prisma.lagerpositionSoll.createMany({
        data: [
            ...["0001", "0002", "0003"].map((code) => ({ code, inventarTyp: InventarTyp.MUSTER })),
            ...["0010", "0011"].map((code) => ({ code, inventarTyp: InventarTyp.SUBSTANZEN })),
            ...["3103", "3104"].map((code) => ({ code, inventarTyp: InventarTyp.CHEMIKALIEN_SAEULEN })),
            { code: "3105", inventarTyp: null, aktiv: false },
        ],
    });

    // -------------------------------------------------------------------------
    // 3. SOLL-Waren (aus LIMS-Export)
    // -------------------------------------------------------------------------
    console.log("📦 Erstelle SOLL-Waren...");

    const sollWaren = [
        // === MUSTER (gehören zum Muster-Inventar) ===
        {
            inventarId: inventarMuster.id,
            typ: WareTyp.muster,
            primarschluessel: "M-022272",
            lagerplatzCode: "0001",
            raum: "Raum 101",
            bezeichnung: "Aspirin Tabletten 500mg",
            temperatur: "15-25°C",
            expDatum: new Date("2025-06-30"),
        },
        {
            inventarId: inventarMuster.id,
            typ: WareTyp.muster,
            primarschluessel: "M-022273",
            lagerplatzCode: "0001",
            raum: "Raum 101",
            bezeichnung: "Ibuprofen Kapseln 400mg",
            temperatur: "15-25°C",
            expDatum: new Date("2025-08-15"),
        },
        {
            inventarId: inventarMuster.id,
            typ: WareTyp.muster,
            primarschluessel: "M-022274",
            lagerplatzCode: "0002",
            raum: "Raum 101",
            bezeichnung: "Paracetamol Sirup 200ml",
            temperatur: "15-25°C",
            expDatum: new Date("2024-12-31"),
        },
        {
            inventarId: inventarMuster.id,
            typ: WareTyp.muster,
            primarschluessel: "M-022275",
            lagerplatzCode: "0003",
            raum: "Raum 102",
            bezeichnung: "Vitamin D3 Tropfen",
            temperatur: "2-8°C",
            expDatum: new Date("2025-03-20"),
        },
        // Vernichtetes Muster
        {
            inventarId: inventarMuster.id,
            typ: WareTyp.muster,
            primarschluessel: "M-022280",
            lagerplatzCode: "VERNICHTET",
            raum: null,
            bezeichnung: "Altes Muster - vernichtet",
            temperatur: null,
            expDatum: null,
            bearbStatus: BearbStatus.vernichtet,
        },
        // === SUBSTANZEN (gehören zum Substanzen-Inventar) ===
        {
            inventarId: inventarSubstanzen.id,
            typ: WareTyp.substanz,
            primarschluessel: "S-0009-001",
            lagerplatzCode: "0010",
            raum: "Raum 201",
            bezeichnung: "Referenzstandard Acetylsalicylsäure",
            temperatur: "-20°C",
            expDatum: new Date("2026-01-15"),
        },
        {
            inventarId: inventarSubstanzen.id,
            typ: WareTyp.substanz,
            primarschluessel: "S-0009-002",
            lagerplatzCode: "0010",
            raum: "Raum 201",
            bezeichnung: "Referenzstandard Ibuprofen",
            temperatur: "-20°C",
            expDatum: new Date("2026-02-28"),
        },
        {
            inventarId: inventarSubstanzen.id,
            typ: WareTyp.substanz,
            primarschluessel: "S-0009-003",
            lagerplatzCode: "0011",
            raum: "Raum 201",
            bezeichnung: "Referenzstandard Paracetamol",
            temperatur: "-20°C",
            expDatum: new Date("2025-11-30"),
            bearbStatus: BearbStatus.erfasst,
        },
        // Eliminierte Substanz (wie vernichtet bei Muster)
        {
            inventarId: inventarSubstanzen.id,
            typ: WareTyp.substanz,
            primarschluessel: "S-0009-010",
            lagerplatzCode: "ELIMINIERT",
            raum: null,
            bezeichnung: "Alte Substanz - eliminiert",
            temperatur: null,
            expDatum: null,
            bearbStatus: BearbStatus.vernichtet,
        },
        // Chemikalien und Saeulen nutzen dieselben Warentypen und S-Barcodes.
        {
            inventarId: inventarChemikalien.id,
            typ: WareTyp.substanz,
            primarschluessel: "S-1865-035-01",
            lagerplatzCode: "3103",
            raum: null,
            bezeichnung: "HPLC-Saeule",
            temperatur: "HPLC-Saeulen",
            expDatum: null,
        },
    ];

    for (const ware of sollWaren) {
        await prisma.wareSoll.create({ data: ware });
    }

    console.log(`   ✓ ${sollWaren.length} SOLL-Waren erstellt`);

    // -------------------------------------------------------------------------
    // 4. IST-Scans (simulierte Barcode-Scans)
    // -------------------------------------------------------------------------
    console.log("📱 Erstelle IST-Scans...");

    const istScans = [
        // Muster: Korrekte Scans
        {
            inventarId: inventarMuster.id,
            primarschluessel: "M-022272",
            lagerplatzCode: "0001",
            userId: normalUser.id,
            scanTyp: ScanTyp.ok,
        },
        {
            inventarId: inventarMuster.id,
            primarschluessel: "M-022273",
            lagerplatzCode: "0001",
            userId: normalUser.id,
            scanTyp: ScanTyp.ok,
        },
        // Substanzen: Korrekter Scan
        {
            inventarId: inventarSubstanzen.id,
            primarschluessel: "S-0009-001",
            lagerplatzCode: "0010",
            userId: normalUser.id,
            scanTyp: ScanTyp.ok,
        },
    ];

    for (const scan of istScans) {
        await prisma.wareIst.create({ data: scan });
    }

    console.log(`   ✓ ${istScans.length} IST-Scans erstellt`);

    // -------------------------------------------------------------------------
    // 5. Abweichungen
    // -------------------------------------------------------------------------
    console.log("⚠️  Erstelle Abweichungen...");

    const abweichungen = [
        {
            inventarId: inventarMuster.id,
            primarschluessel: "M-022274",
            typ: AbweichungTyp.fehlend,
            status: "offen" as const,
            kommentar: null,
            bestaetigtDurchId: null,
        },
    ];

    for (const abw of abweichungen) {
        await prisma.abweichung.create({ data: abw });
    }

    console.log(`   ✓ ${abweichungen.length} Abweichungen erstellt`);

    // -------------------------------------------------------------------------
    // 6. Audit Trail
    // -------------------------------------------------------------------------
    console.log("📝 Erstelle Audit Trail...");

    const auditEntries = [
        {
            userId: verantwortlicherUser.id,
            aktion: "inventar_erstellt",
            entitaet: "inventar",
            referenzId: inventarMuster.id,
            inventarId: inventarMuster.id,
            details: JSON.stringify({ erstellt_von: verantwortlicherUser.name, typ: "MUSTER" }),
        },
        {
            userId: verantwortlicherUser.id,
            aktion: "inventar_erstellt",
            entitaet: "inventar",
            referenzId: inventarSubstanzen.id,
            inventarId: inventarSubstanzen.id,
            details: JSON.stringify({ erstellt_von: verantwortlicherUser.name, typ: "SUBSTANZEN" }),
        },
        {
            userId: verantwortlicherUser.id,
            aktion: "inventar_erstellt",
            entitaet: "inventar",
            referenzId: inventarChemikalien.id,
            inventarId: inventarChemikalien.id,
            details: JSON.stringify({ erstellt_von: verantwortlicherUser.name, typ: "CHEMIKALIEN_SAEULEN" }),
        },
    ];

    for (const entry of auditEntries) {
        await prisma.auditTrail.create({ data: entry });
    }

    console.log(`   ✓ ${auditEntries.length} Audit-Einträge erstellt`);

    // -------------------------------------------------------------------------
    // Zusammenfassung
    // -------------------------------------------------------------------------
    console.log("\n✅ Seeding abgeschlossen!");
    console.log("   Erstellt:");
    console.log("   - 3 Benutzer");
    console.log("   - 3 Inventare (Muster + Substanzen + Chemikalien und Saeulen)");
    console.log(`   - ${sollWaren.length} SOLL-Waren`);
    console.log(`   - ${istScans.length} IST-Scans`);
    console.log(`   - ${abweichungen.length} Abweichungen`);
    console.log(`   - ${auditEntries.length} Audit-Einträge`);
}

main()
    .catch((e) => {
        console.error("❌ Fehler beim Seeding:", e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
