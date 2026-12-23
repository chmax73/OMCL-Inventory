# OMCL Inventur Tool

Diese Datei gilt für die Arbeit mit Claude Code im Ordner `omcl-inventur/`. Antworten, Doku und UI-Texte: Deutsch in Schweizer Rechtschreibung (ss statt ß, «Guillemets», 1'502).

## Verbindliche Regeln

1. **`.env` und `.env.local` nie öffnen oder ausgeben**, auch nicht über `cat`, `grep`, Skripte oder `printenv`. Variablennamen stehen unten. Die Sperre in `.claude/settings.json` ist nur ein Zusatzschutz.
2. **Nie `prisma db push --force-reset` oder `prisma db seed` ausführen.** In der Datenbank liegen echte Inventurdaten.
3. **Datenbankänderungen nur additiv und erst nach ausdrücklicher Freigabe.** Das gilt für jeden Weg: Prisma CLI, SQL, Skripte, Supabase-Dashboard und Supabase-Connector.
4. **Commit, Push und Deployment nur nach ausdrücklicher Freigabe.** Ein Push auf `main` löst automatisch ein Production-Deployment auf Vercel aus.

Was daraus folgt:

- Es gibt **keine lokale Datenbank**. Auch `npm run dev` arbeitet mit der Datenbank aus `DATABASE_URL`. Klicks in der lokalen App (scannen, importieren, abschliessen) können deshalb echte Daten ändern.
- Ohne Freigabe auch nicht ausführen: `prisma db push`, `prisma migrate …`, `prisma db execute`, `prisma studio` und `npm run bootstrap-admin -- … --apply`. Unbedenklich ist `prisma generate`.
- `docs/SCHEMA_RESET_WORKFLOW.md` beschreibt genau die verbotenen Befehle. Nicht befolgen.
- `docs/LAGERPOSITION_KATALOG_ROLLOUT.sql` wurde am 22.12.2026 ausgeführt und darf nicht nochmals laufen.

## Zweck

Web-App für die jährliche Inventur des Swissmedic OMCL nach ISO/IEC 17025:2017. Sie vergleicht den SOLL-Bestand aus LIMS-Excel-Exporten mit den Barcode-Scans vor Ort (IST) und dokumentiert Abweichungen sowie wichtige Aktionen im Audit Trail.

Production: https://omcl-inventur.vercel.app

## Welche Quelle gilt

Bei Widersprüchen gilt der **Code**, danach `HANDOVER.md` (Stand 22.12.2026), danach `docs/`. Das PRD `../Inventur_WebApp_PRD_Windsurf.md` ist von Januar 2026 und nur noch Hintergrund.

| Quelle | Sagt | Tatsächlich im Code |
| --- | --- | --- |
| PRD | REST-Endpunkte unter `/api/…` | Keine API-Routen, nur Server Actions |
| PRD | PDF-Bericht | Nur Vorschau, der PDF-Knopf ist deaktiviert («bald verfügbar») |
| PRD | «Offline-nah» | Kein Offline-Betrieb |
| PRD | Zwei Warentypen, kein Inventartyp | Drei Inventartypen, zusätzlich Abweichungsstatus, Archiv und Lagerpositions-Katalog |
| Kommentar in `schema.prisma` | `verantwortlich` kann Inventare erstellen und abschliessen | Nur `admin` kann das |
| `README.md` | – | Unverändertes Next.js-Template |

## Architektur

- **Framework:** Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS 4, daisyUI, Lucide. Importalias `@/*` für `src/*`.
- **Daten:** Supabase Postgres, Prisma 7 mit `@prisma/adapter-pg`. Immer den Singleton `src/lib/prisma.ts` verwenden. Das Schema liegt in `prisma/schema.prisma`; einen Ordner `prisma/migrations` gibt es nicht. Bisherige Änderungen liefen als additives SQL und sind in `docs/*_ROLLOUT.*` beschrieben.
- **Prisma Client:** Import aus `@prisma/client`. `src/generated/prisma` ist ein veralteter, git-ignorierter Rest und wird nicht verwendet.
- **Hosting:** Vercel (`vercel.json`), mit Analytics und Speed Insights.

| Pfad | Inhalt |
| --- | --- |
| `src/app/**/page.tsx` | Seiten, interaktive meist als Client Components |
| `src/app/**/actions.ts` | Server Actions: Rechteprüfung, Datenbankzugriff, Audit |
| `src/lib/` | Fachregeln als kleine, getestete Funktionen |
| `src/lib/auth/`, `src/lib/supabase/` | Identität, Rollen, Session, Supabase-Clients |
| `src/components/`, `src/context/` | Gemeinsame UI, angemeldeter Benutzer |
| `src/scripts/` | Einmalige Hilfsskripte, nicht Teil der App |

### Anmeldung und Schutz

- Supabase Auth per E-Mail und Passwort. `users.id` entspricht der Supabase-Auth-ID, `users.name` enthält die E-Mail.
- `src/proxy.ts` erneuert nur Cookies und ist **kein** Zugriffsschutz. Auch ausgeblendete Navigationslinks schützen nichts.
- **Jede** Server Action mit geschützten Daten ruft `requireAuthenticatedAppUser()` oder `requireAdminUser()` aus `src/lib/auth/identity.ts` auf. Nie einer Benutzer-ID oder Rolle aus dem Browser vertrauen.
- Beim ersten Login ist ein Passwortwechsel Pflicht. Nach zwei Stunden ohne Aktivität endet die Session (signiertes HTTP-only-Cookie).

## Rollen

| Rolle | Rechte |
| --- | --- |
| `admin` | Alles. Exklusiv: Inventare erstellen, SOLL importieren, abschliessen und archivieren, Lagerpositionen, Audit-Verlauf, Benutzerverwaltung |
| `user` | Scannen, Lagerplätze prüfen und wiedereröffnen, Abweichungen bearbeiten, abgleichen und exportieren, Reports und Archiv ansehen |
| `verantwortlich` | Altbestand im Enum. Hat faktisch die Rechte von `user` und kann nicht mehr vergeben werden |

## Fachregeln

- **Inventartypen:** `MUSTER` (Barcode `M-`), `SUBSTANZEN` und `CHEMIKALIEN_SAEULEN` (beide `S-`). Pro Typ ist nur ein offenes Inventar erlaubt, verschiedene Typen laufen parallel.
- **Barcodes:** `M-123456`, `S-1234`, `S-1234-123` oder `S-1234-123-12`.
- **Import:** Ein erneuter Import **ersetzt alle SOLL-Waren** des Inventars. Abgeschlossene und archivierte Inventare sind gesperrt. Die Räume `3300`, `3001–3099` und `8001–8200` werden übersprungen.
- **Vernichtet/eliminiert:** Bleibt dokumentiert, braucht keinen Scan und zählt nicht zum Fortschritt.
- **Falscher Ort:** Der Scan allein speichert nichts. Erst die bestätigte Verschiebung erzeugt einen gültigen IST-Scan am SOLL-Lagerplatz und verwirft offene Abweichungen dieser Ware.
- **Unbekannter Barcode:** Wird als IST-Scan und als Abweichung `neu` gespeichert.
- **Lagerplatz abschliessen:** Per Knopf oder durch erneutes Scannen des Lagerplatzcodes. Ist noch keine SOLL-Ware gescannt, fragt die App beim Scan nach. Nicht gescannte SOLL-Waren werden zu Abweichungen `fehlend`.
- **Leerer Lagerplatz:** Gilt erst nach dem zweiten Scan des Lagerplatzcodes als geprüft und leer.
- **Abweichungen:** Die UI zeigt «Erledigt», gespeichert wird `bestaetigt`. Der Kommentar ist optional. Änderungen sind nur bei offenen Inventaren möglich.
- **Abschluss:** Offene Punkte sind nur Warnungen. Ein Admin darf vorzeitig abschliessen, die offenen Punkte stehen dann im Audit.
- **Lagerpositionen:** Jede aktive Position hat genau einen Inventartyp. Nur deaktivieren, nie löschen. Der aktuelle Stand steht in der Datenbank, nicht in den Excel- und SQL-Dateien unter `docs/`.

## Befehle

Alle im Ordner `omcl-inventur/` ausführen.

```bash
npm ci                 # Abhängigkeiten installieren, generiert den Prisma Client
npm run dev            # Entwicklung auf http://localhost:3000 (Achtung: echte Datenbank)
npx tsc --noEmit       # Typprüfung
npm run lint           # ESLint
npm run build          # prisma generate und Next.js-Build
npm run start          # Gebauten Server starten (Achtung: echte Datenbank)
```

Tests laufen mit dem Node-Testrunner und brauchen weder Datenbank noch ENV-Dateien. Ein Script `npm test` gibt es nicht:

```bash
node --import tsx --test $(find src -name '*.test.ts' -o -name '*.test.tsx')
```

Einzelner Test:

```bash
node --import tsx --test src/lib/barcode-validation.test.ts
```

Vor jeder Übergabe Tests, Typprüfung und Lint ausführen und Fehler offen melden.

## ENV-Variablen (nur Namen)

- `DATABASE_URL`: Postgres-Verbindung für App und Prisma CLI
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: Supabase Auth
- `SUPABASE_SERVICE_ROLE_KEY`: geheim und nur serverseitig. Dient der Benutzerverwaltung und signiert Session und Verschiebungen. Nie mit `NEXT_PUBLIC_` versehen.
- `SUPABASE_DB_CA_CERT`: optional, CA für die TLS-Prüfung der Datenbank
- `DIRECT_DATABASE_URL`: wird vom Code nicht gelesen

## Konventionen

- Fachregeln als reine Funktion in `src/lib/` ablegen und daneben mit `*.test.ts` testen.
- Eingaben auf dem Server prüfen, neue Schemas mit Zod.
- Zusammengehörige Schreibvorgänge samt Audit-Eintrag in einer `prisma.$transaction` speichern.
- Keine Zugangsdaten oder Inventardaten in Logs, Tests oder Commits.
- Dateien beginnen mit einem kurzen deutschen Kommentar zu ihrem Zweck.

## Bekannte Einschränkungen

- Nicht im Audit Trail: normale Barcode-Scans (stehen in `ware_ist`), Excel-Import, Archivierung und Benutzerverwaltung.
- Die Abschlusswarnung zählt beim Total nur Lagerplätze mit SOLL-Ware, bei den geprüften aber auch leere. Ungeprüfte Plätze können dadurch unerwähnt bleiben.
- Weitere offene Punkte: `HANDOVER.md`.
