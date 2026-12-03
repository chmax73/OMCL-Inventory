/**
 * Dashboard-Seite (Startseite)
 * ----------------------------
 * Zeigt eine Übersicht über laufende und abgeschlossene Inventare.
 * Getrennt nach Muster und Substanzen.
 * 
 * Dies ist eine Server Component - Daten werden direkt aus der DB geladen.
 */

// Force dynamic rendering - keine statische Generierung während Build
export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardPlus, ScanBarcode, AlertTriangle, CheckCircle, Lock, FileText, ListChecks, Archive, FlaskConical, Package, Beaker } from "lucide-react";
import { getDashboardStats, getInventarList, type InventarListItem } from "./actions";
import ArchiveButton from "@/components/ArchiveButton";
import { getVerifiedIdentity } from "@/lib/auth/identity";

// Wiederverwendbare Inventar-Tabelle für Muster und Substanzen
function InventarTabelle({ inventare, neuLink, label, canCreate }: {
  inventare: InventarListItem[];
  neuLink: string;
  label: string;
  canCreate: boolean;
}) {
  if (inventare.length === 0) {
    return (
      <div className="text-center py-8 text-base-content/50">
        <ClipboardPlus className="w-12 h-12 mx-auto mb-2 opacity-50" />
        <p>Noch keine {label}-Inventare vorhanden</p>
        {canCreate && (
          <Link href={neuLink} className="btn btn-primary btn-sm mt-4">
            Erstes {label}-Inventar erstellen
          </Link>
        )}
      </div>
    );
  }

  return (
    <>
    <div className="space-y-3 md:hidden">
      {inventare.map((inv) => {
        const fortschritt = inv.sollWaren > 0
          ? Math.round((inv.istScans / inv.sollWaren) * 100)
          : 0;
        return (
          <div key={inv.id} className="rounded-box border border-base-300 bg-base-100 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`badge ${inv.abgeschlossen ? "badge-success" : "badge-warning"}`}>
                {inv.abgeschlossen ? "Abgeschlossen" : "Offen"}
              </span>
              <span className="text-sm text-base-content/70">
                {new Date(inv.erstelltAm).toLocaleDateString("de-CH")}
              </span>
            </div>
            <p className="mt-2 text-sm text-base-content/70">Erstellt von {inv.erstelltVon}</p>
            <div className="mt-3 flex items-center gap-3">
              <progress
                className={`progress flex-1 ${inv.abgeschlossen ? "progress-success" : "progress-warning"}`}
                value={fortschritt}
                max="100"
              />
              <span className="text-sm font-semibold">{inv.istScans}/{inv.sollWaren}</span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href={inv.abgeschlossen ? `/inventar/${inv.id}/report` : `/scan?inventarId=${inv.id}`} className="btn btn-primary btn-sm min-h-11">
                {inv.abgeschlossen ? "Report" : "Weiter scannen"}
              </Link>
              <Link href={`/inventar/${inv.id}/abweichungen`} className="btn btn-warning btn-sm min-h-11">
                Abweichungen
              </Link>
              {canCreate && (inv.abgeschlossen
                ? <ArchiveButton inventarId={inv.id} />
                : <Link href={`/inventar/${inv.id}/abschliessen`} className="btn btn-success btn-sm min-h-11">
                    Abschliessen
                  </Link>)}
            </div>
          </div>
        );
      })}
    </div>
    <div className="hidden overflow-x-auto md:block">
      <table className="table">
        <thead>
          <tr>
            <th>Status</th>
            <th>Erstellt am</th>
            <th>Erstellt von</th>
            <th>Fortschritt</th>
            <th>Aktionen</th>
          </tr>
        </thead>
        <tbody>
          {inventare.map((inv) => {
            const fortschritt = inv.sollWaren > 0
              ? Math.round((inv.istScans / inv.sollWaren) * 100)
              : 0;

            return (
              <tr key={inv.id}>
                <td>
                  {inv.abgeschlossen ? (
                    <span className="badge badge-success gap-1">
                      <CheckCircle className="w-3 h-3" />
                      Abgeschlossen
                    </span>
                  ) : (
                    <span className="badge badge-warning gap-1">
                      <ScanBarcode className="w-3 h-3" />
                      Offen
                    </span>
                  )}
                </td>
                <td>{new Date(inv.erstelltAm).toLocaleDateString("de-CH")}</td>
                <td>{inv.erstelltVon}</td>
                <td>
                  <progress
                    className={`progress w-24 ${inv.abgeschlossen ? "progress-success" : "progress-warning"}`}
                    value={fortschritt}
                    max="100"
                  ></progress>
                  <span className="ml-2 text-sm">{inv.istScans}/{inv.sollWaren}</span>
                </td>
                <td className="flex gap-2">
                  {inv.abgeschlossen ? (
                    <>
                      <Link href={`/inventar/${inv.id}/report`} className="btn btn-sm btn-primary gap-1">
                        <FileText className="w-3 h-3" />
                        Report
                      </Link>
                      <Link href={`/inventar/${inv.id}/abweichungen`} className="btn btn-sm btn-warning gap-1">
                        <ListChecks className="w-3 h-3" />
                        Abweichungen
                      </Link>
                      {canCreate && <ArchiveButton inventarId={inv.id} />}
                    </>
                  ) : (
                    <>
                      <Link href={`/scan?inventarId=${inv.id}`} className="btn btn-sm btn-primary">
                        Weiter scannen
                      </Link>
                      <Link href={`/inventar/${inv.id}/abweichungen`} className="btn btn-sm btn-warning gap-1">
                        <ListChecks className="w-3 h-3" />
                        Abweichungen
                      </Link>
                      {canCreate && (
                        <Link href={`/inventar/${inv.id}/abschliessen`} className="btn btn-sm btn-success gap-1">
                          <Lock className="w-3 h-3" />
                          Abschliessen
                        </Link>
                      )}
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}

export default async function Dashboard() {
  const identity = await getVerifiedIdentity();
  if (identity?.mustChangePassword) redirect("/auth/password");
  if (!identity?.appUser) redirect("/auth/login");
  const canCreate = identity?.appUser?.rolle === "admin";

  // Alle drei Inventartypen bleiben unabhaengig voneinander.
  const [stats, musterInventare, substanzenInventare, chemikalienInventare] = await Promise.all([
    getDashboardStats(),
    getInventarList("MUSTER"),
    getInventarList("SUBSTANZEN"),
    getInventarList("CHEMIKALIEN_SAEULEN"),
  ]);

  return (
    <div className="space-y-6">
      {/* Seitentitel */}
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold">Dashboard</h1>
        <Link href="/archiv" className="btn btn-ghost gap-1">
          <Archive className="w-5 h-5" />
          Archiv
        </Link>
      </div>

      {/* Statistik-Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Offene Inventare */}
        <div className="stat bg-base-200 rounded-box">
          <div className="stat-figure text-warning">
            <ScanBarcode className="w-8 h-8" />
          </div>
          <div className="stat-title">Offene Inventare</div>
          <div className="stat-value text-warning">{stats.offeneInventare}</div>
          <div className="stat-desc">In Bearbeitung</div>
        </div>

        {/* Abgeschlossen */}
        <div className="stat bg-base-200 rounded-box">
          <div className="stat-figure text-success">
            <CheckCircle className="w-8 h-8" />
          </div>
          <div className="stat-title">Abgeschlossen</div>
          <div className="stat-value text-success">{stats.abgeschlosseneInventare}</div>
          <div className="stat-desc">Dieses Jahr</div>
        </div>

        {/* Offene Abweichungen */}
        <div className="stat bg-base-200 rounded-box">
          <div className="stat-figure text-error">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <div className="stat-title">Offene Abweichungen</div>
          <div className="stat-value text-error">{stats.offeneAbweichungen}</div>
          <div className="stat-desc">Zu klären</div>
        </div>

        {/* Heute gescannt */}
        <div className="stat bg-base-200 rounded-box">
          <div className="stat-figure text-info">
            <ScanBarcode className="w-8 h-8" />
          </div>
          <div className="stat-title">Heute gescannt</div>
          <div className="stat-value text-info">{stats.heuteGescannt}</div>
          <div className="stat-desc">Waren erfasst</div>
        </div>
      </div>

      {/* Muster-Inventare */}
      <div className="card border border-sky-200 bg-sky-100 shadow-sm">
        <div className="card-body">
          <div className="flex items-center justify-between">
            <h2 className="card-title gap-2">
              <Package className="w-5 h-5 text-primary" />
              Muster-Inventare
            </h2>
            {canCreate && (
              <Link href="/inventar/neu?typ=MUSTER" className="btn btn-sm btn-primary gap-1">
                <ClipboardPlus className="w-4 h-4" />
                Neues Muster-Inventar
              </Link>
            )}
          </div>
          <InventarTabelle inventare={musterInventare} neuLink="/inventar/neu?typ=MUSTER" label="Muster" canCreate={canCreate} />
        </div>
      </div>

      {/* RM & Substanzen-Inventare */}
      <div className="card border border-rose-200 bg-rose-100 shadow-sm">
        <div className="card-body">
          <div className="flex items-center justify-between">
            <h2 className="card-title gap-2">
              <FlaskConical className="w-5 h-5 text-secondary" />
              RM & Substanzen-Inventare
            </h2>
            {canCreate && (
              <Link href="/inventar/neu?typ=SUBSTANZEN" className="btn btn-sm btn-secondary gap-1">
                <ClipboardPlus className="w-4 h-4" />
                Neues RM & Substanzen-Inventar
              </Link>
            )}
          </div>
          <InventarTabelle inventare={substanzenInventare} neuLink="/inventar/neu?typ=SUBSTANZEN" label="RM & Substanzen" canCreate={canCreate} />
        </div>
      </div>
      {/* Chemikalien und Saeulen */}
      <div className="card bg-emerald-50 shadow-sm">
        <div className="card-body">
          <div className="flex items-center justify-between">
            <h2 className="card-title gap-2">
              <Beaker className="w-5 h-5 text-emerald-800" />
              Chemikalien und Säulen
            </h2>
            {canCreate && (
              <Link href="/inventar/neu?typ=CHEMIKALIEN_SAEULEN" className="btn btn-sm bg-emerald-100 text-emerald-950 hover:bg-emerald-200 gap-1">
                <ClipboardPlus className="w-4 h-4" />
                Neues Inventar
              </Link>
            )}
          </div>
          <InventarTabelle inventare={chemikalienInventare} neuLink="/inventar/neu?typ=CHEMIKALIEN_SAEULEN" label="Chemikalien und Säulen" canCreate={canCreate} />
        </div>
      </div>
    </div>
  );
}
