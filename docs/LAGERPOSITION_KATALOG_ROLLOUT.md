# Lagerposition-Katalog: Freigabe vor dem Datenbank-Rollout

`LAGERPOSITION_KATALOG_ROLLOUT.sql` wurde am 2026-12-22 nach Freigabe
**einmalig in Supabase ausgefuehrt**. Bitte nicht erneut ausfuehren: Die Tabelle
existiert bereits. Der SHA-256 der ausgefuehrten Datei lautet
`757ca045a31e54e1f5bd6549e7d0d9d1e60dcf13d880708c61f3af21cc7d447b`.

Die additive Aenderung legt nur `public.lagerposition_soll` mit vierstelligem
Code, optionalem `inventar_typ`, Aktiv-Status und Zeitstempeln an. Eine
CHECK-Bedingung verhindert aktive Positionen ohne Inventartyp. Ein Index
unterstuetzt die Anzeige nach Typ und Aktiv-Status. Die Tabelle hat RLS;
`anon` und `authenticated` erhalten keinen direkten Data-API-Zugriff.

Die Werte stammen aus `LAGERPOSITION_ZUORDNUNG.xlsx`, abgeglichen mit der
abgeschlossenen Inventur (nur lesend):

- 1'502 eindeutige scannbare Codes insgesamt.
- 1'111 eindeutig zugeordnet und aktiv: 659 Muster, 254 RM/Substanzen,
  198 Chemikalien/Saeulen.
- 391 vorerst inaktiv und ohne Typ: 387 ohne historischen SOLL-Beleg und
  vier mehrdeutige Codes (`1616`, `1905`, `2809`, `6203`).

Die 391 offenen Codes sind nach der Freigabe in der Admin-Verwaltung sichtbar,
aber noch in keiner Scan-Uebersicht. Ein Admin kann sie zuordnen und damit
aktivieren. Das Ausgangs-Excel bleibt unveraendert; spaetere Admin-Aenderungen
werden in der Datenbank und im Audit, nicht in der Datei festgehalten.

Die SQL-Datei wurde als Transaktion ausgefuehrt. Die Nachkontrolle bestaetigte
1'502 neue Katalogpositionen (659 Muster, 254 RM/Substanzen, 198 Chemikalien/
Saeulen aktiv; 391 ohne Typ inaktiv), aktives RLS und keine direkten SELECT-/
INSERT-Rechte fuer `anon` oder `authenticated`. Die Zaehler aller bisherigen
Inventar-, Waren-, Pruefungs-, Audit- und Benutzertabellen blieben unveraendert.

**Der App-Code ist noch nicht deployed.** Vor einem spaeteren Release die
relevanten Tests und den Build ausfuehren, *danach* den zugehoerigen Code
veroeffentlichen. Es ist kein weiterer Datenbank-Rollout noetig.
Weder `prisma db push --force-reset` noch `prisma db seed` auf Production
ausfuehren: Beide koennten offizielle Inventurdaten vernichten.
