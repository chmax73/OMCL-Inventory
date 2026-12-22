<!-- Uebergabe des produktiven OMCL Inventur Tools; keine Zugangsdaten eintragen. -->

# OMCL Inventur Tool - Handover

Stand: `main` bei `13f8eb0`. Production: https://omcl-inventur.vercel.app.
Dieses Dokument beschreibt den Code und die zuletzt geprueften Betriebsdaten;
aktuelle Inventar- und Lagerpositionszahlen immer direkt in der App nachsehen.

## Architektur

- **Frontend und Server:** Next.js 16 App Router, React 19, TypeScript,
  Tailwind CSS/daisyUI, Lucide. Seiten und Server Actions liegen unter
  `src/app/`; interaktive Ansichten sind Client Components. Das Root-Layout
  (`src/app/layout.tsx`) bindet Navigation, Session-Monitor sowie Vercel
  Analytics und Speed Insights ein.
- **Login und Rechte:** Supabase Auth mit `@supabase/ssr`; `src/proxy.ts`
  erneuert Cookies, ist aber **kein** Berechtigungsschutz. Geschuetzte
  Server Actions pruefen die Identitaet in `src/lib/auth/identity.ts`.
  Die UUID eines App-Benutzers (`users.id`) entspricht der Supabase-Auth-ID;
  angemeldet wird sich per E-Mail. Rollen: `admin`, `user`,
  `verantwortlich`; Admin-Aktionen pruefen die Rolle serverseitig.
  Beim ersten Login ist ein Passwortwechsel noetig; nach zwei Stunden ohne
  Aktivitaet endet die Session.
- **Daten:** Supabase Postgres, Prisma 7 mit `@prisma/adapter-pg` und dem
  Singleton `src/lib/prisma.ts`. Das Modell steht in `prisma/schema.prisma`:
  `Inventar`, `WareSoll`, `WareIst`, `Abweichung`,
  `LagerplatzUeberprueft`, `LagerpositionSoll`, `AuditTrail` und `User`.
  Ein Inventar ist genau einem Typ (`MUSTER`, `SUBSTANZEN`,
  `CHEMIKALIEN_SAEULEN`) zugeordnet. Es gibt **keine lokale Datenbank**.
- **Arbeitsablauf:** Admin erstellt Inventare und importiert LIMS-Excel unter
  `src/app/inventar/[id]/upload/`. Die Scan-Actions unter `src/app/scan/`
  vergleichen SOLL/IST, bestaetigen Lagerplaetze und dokumentieren Funde.
  `src/app/lagerpositionen/` verwaltet den typisierten SOLL-Katalog;
  `src/app/abweichungen/` zeigt, bearbeitet und exportiert Abweichungen.
  `src/app/audit/`, `src/app/archiv/` und die Inventar-Reports ergaenzen
  den Ablauf.

## Lokal starten und pruefen

Im App-Verzeichnis, mit gesetzten ENV-Variablen und Zugriff auf das
**vorgesehene Supabase-Projekt**:

```bash
npm ci
npm run dev
npm run build
npm run lint
node --import tsx --test $(find src -name '*.test.ts' -print)
```

`npm ci` und `npm run build` generieren den Prisma Client; `npm run build`
fuehrt ausserdem den Next.js-Build aus. Es gibt derzeit kein `npm test`
Script. `npm run start` startet den zuvor gebauten Server.
`npm run bootstrap-admin`, `prisma db seed` und Import-/Reset-Befehle **nicht** als
Test gegen Production ausfuehren: Sie koennen echte Daten anlegen,
ueberschreiben oder loeschen. Die Tests oben brauchen keine Datenbank-Schreibzugriffe.

Production wird ueber GitHub `main` automatisch von Vercel gebaut
(`vercel.json`). Nach einem Release den Vercel-Status fuer den **genauen
Commit**, die Login-Seite und die Gast-Weiterleitung pruefen; einen
angemeldeten Scan/Entscheid nur mit geeigneten Testdaten ausfuehren.

## Benoetigte ENV-Namen

Nur Namen, **keine Werte**. `.env`/`.env.local` sind git-ignoriert;
gleichnamige Einstellungen werden fuer Production in Vercel hinterlegt.

| Name | Verwendung |
| --- | --- |
| `DATABASE_URL` | Postgres-Verbindung fuer Prisma Client und Prisma CLI |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase-URL fuer Auth im Browser und auf dem Server |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Oeffentlicher Supabase-Schluessel fuer Auth |
| `SUPABASE_SERVICE_ROLE_KEY` | **Nur serverseitig:** Benutzerverwaltung und Signatur der Inaktivitaets-Session |

Optional bzw. derzeit nicht unmittelbar vom App-Code benoetigt:

- `SUPABASE_DB_CA_CERT`: optionale CA fuer die Pruefung der Postgres-TLS-Verbindung.
- `DIRECT_DATABASE_URL`: in lokalen ENV-Dateien vorhanden, aber vom aktuellen
  `prisma.config.ts` und vom App-Code **nicht** gelesen. Nicht als Ersatz
  fuer `DATABASE_URL` verwenden.

`NODE_ENV` setzt Next.js; `NODE_TLS_REJECT_UNAUTHORIZED` ist keine
einzurichtende App-Variable. `SUPABASE_SERVICE_ROLE_KEY` niemals mit
`NEXT_PUBLIC_` versehen oder in Git committen.

## Getroffene Entscheidungen

- Excel-Import ueberspringt Lagerplaetze `3300`, `3001-3099` und
  `8001-8200` fuer alle drei Inventartypen; bestehende Inventardaten
  wurden durch diese Regel nicht rueckwirkend geaendert.
- Der SOLL-Katalog enthaelt 1'502 scannbare vierstellige Codes mit
  fuehrenden Nullen. Nicht scannbare Einschub-/Box-Bezeichnungen wurden
  ausgeschlossen. Jede aktive Katalogposition hat **genau einen**
  Inventartyp; Admins koennen zuordnen, hinzufuegen und nur weich
  deaktivieren (keine historische Pruefung loeschen). Aenderungen erhalten
  Audit-Eintraege.
- Eine theoretisch leere Position wird erst mit dem **zweiten Scan ihres
  Lagerplatzcodes** als geprueft und leer gespeichert. Ein dort gefundener
  unbekannter Barcode wird eine Abweichung `neu`. Ein bekannter Barcode am
  falschen Ort zeigt den SOLL-Ort; erst die bestaetigte physische
  Verschiebung zaehlt als gueltiger IST-Scan, ohne neue Fehlort-Abweichung.
  `vernichtet`/eliminiert zaehlt nicht als gueltiger Scan.
- Offene Abweichungen werden in der UI mit **Erledigt** und optionalem
  Kommentar bearbeitet; technisch bleibt der bestehende Enum-Wert
  `bestaetigt` erhalten (kein Schema-Reset). Fruehere `verworfen`-Eintraege
  bleiben sichtbar. Der gesonderte Abgleich nachtraeglich korrekt
  gefundener Ware liest beim Oeffnen nur Daten und verwirft Treffer erst
  nach Bestaetigung. Excel-Export verwendet die aktuellen Filter.

## Offene Punkte und bekannte Einschraenkungen

- Bei der letzten **lesenden** Pruefung vor dem Release waren 1'501 von
  1'502 Katalogpositionen zugeordnet; `1850` war noch inaktiv und ohne
  Typ. Das kann sich inzwischen durch einen Admin geaendert haben.
  Inaktive Positionen erscheinen nicht zusaetzlich in der Scan-Uebersicht.
- `docs/LAGERPOSITION_ZUORDNUNG.xlsx` und
  `docs/LAGERPOSITION_KATALOG_ROLLOUT.sql` sind **historische
  Ausgangsstaende**, nicht der aktuelle Datenbestand: spaetere
  Admin-Zuordnungen stehen nur in Supabase. Das additive SQL wurde
  bereits einmal ausgefuehrt und darf nicht erneut angewendet werden.
  `docs/LAGERPOSITION_KATALOG_ROLLOUT.md` enthaelt noch einen inzwischen
  ueberholten Hinweis, der App-Code sei nicht deployed.
- `README.md` ist noch das Next.js-Template;
  `docs/ABWEICHUNG_STATUS_ROLLOUT.md` beschreibt eine fruehere,
  bereits im Schema enthaltene Status-Erweiterung. Vor jeglicher
  Schema-Aenderung den **Ist-Zustand** pruefen und offizielle Daten
  bewahren. `docs/SCHEMA_RESET_WORKFLOW.md` ist kein Workflow fuer
  die produktive Datenbank.
- Beim letzten Lauf: **53 Tests bestanden**, Build erfolgreich. Lint hat
  vier bestehende Warnungen (zwei unbenutzte Funktionen in
  `src/app/audit/actions.ts`, `parseDate` beim Upload und `ClipboardPlus`
  bei der Inventarerstellung). Der CSS-Build meldet ausserdem eine
  nicht blockierende daisyUI-`@property`-Warnung.
- Der neue Erledigt-Klick, die Admin-Zuordnung und doppelte
  Leerplatz-Scans wurden nicht schreibend mit offiziellen Inventardaten
  end-to-end getestet. GET auf `/abweichungen` kann fuer Gaeste HTTP 200
  liefern, weil die Seite clientseitig rendert; geschuetzte Daten und
  Aenderungen verlangen dennoch eine serverseitig gepruefte Anmeldung.
