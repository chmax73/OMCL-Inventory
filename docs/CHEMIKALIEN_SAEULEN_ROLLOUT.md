<!-- Additiver, datenerhaltender Datenbank-Schritt fuer den dritten Inventartyp. -->

# Chemikalien und Saeulen

Der neue Inventartyp teilt sich Tabellen und Warentyp mit den bestehenden
Inventaren, benoetigt aber einen weiteren Wert im Postgres-Enum `InventarTyp`.
Nach Abgleich von Auth- und Datenbank-Projekt wird nur dieser Wert hinzugefuegt:

```sql
ALTER TYPE "InventarTyp" ADD VALUE IF NOT EXISTS 'CHEMIKALIEN_SAEULEN';
```

Kontrolle (lesend):

```sql
SELECT enumlabel FROM pg_enum
WHERE enumtypid = '"InventarTyp"'::regtype
ORDER BY enumsortorder;
SELECT typ, count(*) FROM inventar GROUP BY typ ORDER BY typ;
```

Kein Reset und kein Seed auf der laufenden Datenbank: Beide wuerden vorhandene
Inventurdaten ersetzen. Bestehende Inventare, Scans und Abweichungen bleiben
erhalten. Die Excel-Datei wird erst durch einen Admin in ein eigens erstelltes
Chemikalien-und-Saeulen-Inventar importiert.
