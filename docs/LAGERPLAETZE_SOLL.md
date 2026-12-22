# SOLL-Lagerplaetze aus F139 EG

Die Excel-Datei `LAGERPLAETZE_SOLL.xlsx` fuehrt die scannbaren Lagerplaetze
aller Tabs in einem Blatt zusammen. Die Quell-Tabs dienen nur der
Nachvollziehbarkeit, nicht der Zuordnung zu einem Inventartyp.

- 1'502 vierstellige Lagerplatzcodes als Text, einschliesslich fuehrender Nullen.
- Die 320 Einschub-/Box-Positionen im Schrank `0173A` haben keinen scannbaren
  Lagerplatzcode. Sie wurden auf Wunsch nicht in die SOLL-Liste aufgenommen.
- Drei reine Bemerkungszeilen sind keine Standorte und fehlen in der SOLL-Liste.
- Die ausgeschlossenen Labor-/Entsorgungsbereiche `3001-3099`, `3300` und
  `8001-8200` kommen in dieser Datei nicht vor.

Die Liste ist eine lokale Arbeitsgrundlage, kein Datenbank-Import. Insbesondere
werden die bereits abgeschlossenen Inventare dadurch nicht geaendert.
Die getrennte `LAGERPOSITION_ZUORDNUNG.xlsx` zeigt fuer jede Position den
aus der abgeschlossenen Inventur abgeleiteten Inventartyp oder eine noch
offene Zuordnung. Nur eindeutig zugeordnete Positionen werden anfangs aktiv.
