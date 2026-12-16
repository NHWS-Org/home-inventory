import { useEffect, useMemo, useState } from "react";
import {
  listBackups,
  getBackupCompatibilityMap,
  createBackup,
  downloadBackup,
  deleteBackup,
  convertLegacyBackup,
  deleteLegacyBackup,
  deleteBackupsBulk,
  restoreBackup,
  restoreBackupGuided,
  uploadBackup,
  getBackupSchedule,
  getSetting
} from "../../api";
import BackupScheduleManager from "./BackupScheduleManager";
import BackupComparisonPanel from "./BackupComparisonPanel";
import AppDialog from "../../components/AppDialog";
import { adminButton, adminControl } from "../../components/adminStyles";
import { useConfirmation } from "../../components/useConfirmation";
import { getApiErrorMessage } from "../../utils/errorMessages";
import { formatDateTime } from "../../utils/dateTime";

export default function BackupManagementPage() {
  const { confirm, dialog } = useConfirmation();
  const [backups, setBackups] = useState<{
    filename: string;
    legacy?: boolean;
    size: number;
    modified: string;
    has_metadata?: boolean;
    db_alembic_version?: string | null;
    db_alembic_version_label?: string | null;
    current_db_alembic_version?: string | null;
    current_db_alembic_version_label?: string | null;
    restorable_on_current_db?: boolean;
    restore_compatibility?: {
      compatible?: boolean;
      strategy?: string;
      reason?: string;
    };
    metadata?: {
      format?: string;
      created_at?: string;
      db_alembic_version?: string;
    } | null;
  }[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string>("");
  const [messageType, setMessageType] = useState<"success" | "error" | "">("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedMetadataFile, setSelectedMetadataFile] = useState<File | null>(null);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduleConfig, setScheduleConfig] = useState<{
    frequency: string;
    interval_days?: number;
    interval_hours?: number;
    interval_minutes?: number;
    retention: number;
  } | null>(null);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const [compatibilityMap, setCompatibilityMap] = useState<{
    revisions: string[];
    revision_labels?: Record<string, string | null>;
    matrix: Array<{
      source_revision: string;
      targets: Array<{
        target_revision: string;
        compatible: boolean;
        strategy?: string;
        reason?: string;
      }>;
    }>;
    explicit_rules: Array<{
      source_revision: string;
      target_revision: string;
      strategy?: string;
      reason?: string;
    }>;
  } | null>(null);

  const [filterText, setFilterText] = useState("");
  const [backupTypeFilter, setBackupTypeFilter] = useState<"all" | "manual" | "auto" | "uploaded">("all");
  const [sortField, setSortField] = useState<"filename" | "modified" | "size">("modified");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [selectedBackupNames, setSelectedBackupNames] = useState<string[]>([]);
  const [comparison, setComparison] = useState<{ before: string; after: string | null } | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<{
    filename: string;
    metadata?: {
      format?: string;
      created_at?: string;
      db_alembic_version?: string;
    } | null;
    db_alembic_version?: string | null;
    db_alembic_version_label?: string | null;
    current_db_alembic_version?: string | null;
    current_db_alembic_version_label?: string | null;
    restorable_on_current_db?: boolean;
    restore_compatibility?: {
      compatible?: boolean;
      strategy?: string;
      reason?: string;
    };
  } | null>(null);

  const revisionDisplay = (revision?: string | null): string => {
    if (!revision) return "n/d";
    const label = compatibilityMap?.revision_labels?.[revision];
    return label || revision;
  };

  useEffect(() => {
    fetchBackups();
  }, []);

  useEffect(() => {
    const fetchCompatibilityMap = async () => {
      try {
        const data = await getBackupCompatibilityMap();
        setCompatibilityMap(data);
      } catch (error) {
        console.error("Errore nel caricamento mappa compatibilita backup:", error);
        setCompatibilityMap(null);
      }
    };

    fetchCompatibilityMap();
  }, []);

  useEffect(() => {
    const fetchSchedule = async () => {
      try {
        const settings = await getBackupSchedule();
        if (settings && typeof settings === "object") {
          setScheduleConfig({
            frequency: settings.frequency || "none",
            interval_days: settings.interval_days || 0,
            interval_hours: settings.interval_hours || 0,
            interval_minutes: settings.interval_minutes || 0,
            retention: settings.retention || 7
          });
        } else {
          setScheduleConfig(null);
        }
        // Caricamento di lastRunSetting separato dal controllo su settings
        try {
          const lastRunSetting = await getSetting("BACKUP_LAST_RUN");
          if (typeof lastRunSetting === "string") {
            setLastRun(formatDateTime(lastRunSetting));
          } else if (lastRunSetting && typeof lastRunSetting === "object" && "value" in lastRunSetting) {
            setLastRun(formatDateTime(lastRunSetting.value));
          }
        } catch (err) {
          console.error("Errore nel caricamento di BACKUP_LAST_RUN:", err);
        }
      } catch (error) {
        console.error("Errore nel caricamento della schedulazione:", error);
      }
    };
    fetchSchedule();
  }, []);

  useEffect(() => {
    if (message !== "") {
      const timer = setTimeout(() => {
        setMessage("");
        setMessageType("");
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [message]);

  const fetchBackups = async () => {
    setLoading(true);
    try {
      const data = await listBackups();
      setBackups(
        (
          data as {
            filename: string;
            legacy?: boolean;
            size: number;
            modified: string;
            has_metadata?: boolean;
            db_alembic_version?: string | null;
            db_alembic_version_label?: string | null;
            current_db_alembic_version?: string | null;
            current_db_alembic_version_label?: string | null;
            restorable_on_current_db?: boolean;
            restore_compatibility?: {
              compatible?: boolean;
              strategy?: string;
              reason?: string;
            };
            metadata?: {
              format?: string;
              created_at?: string;
              db_alembic_version?: string;
            } | null;
          }[]
        ).sort((a, b) => new Date(b.modified).getTime() - new Date(a.modified).getTime())
      );
    } catch (error) {
      console.error("Errore nel caricamento dei backup:", error);
    } finally {
      setLoading(false);
    }
  };

  const displayedBackups = useMemo(() => {
    return backups
      .filter((b) => {
        const matchText = b.filename.toLowerCase().includes(filterText.toLowerCase());
        const isAuto = b.filename.startsWith("auto_");
        const isUploaded = b.filename.startsWith("uploaded_");
        const matchType =
          backupTypeFilter === "all" ||
          (backupTypeFilter === "manual" && !isAuto && !isUploaded) ||
          (backupTypeFilter === "auto" && isAuto) ||
          (backupTypeFilter === "uploaded" && isUploaded);
        return matchText && matchType;
      })
      .sort((a, b) => {
        const aVal = a[sortField];
        const bVal = b[sortField];
        if (sortField === "modified") {
          return sortDirection === "asc"
            ? new Date(aVal).getTime() - new Date(bVal).getTime()
            : new Date(bVal).getTime() - new Date(aVal).getTime();
        }
        return sortDirection === "asc"
          ? aVal > bVal
            ? 1
            : -1
          : aVal < bVal
          ? 1
          : -1;
      });
  }, [backups, filterText, backupTypeFilter, sortField, sortDirection]);

  useEffect(() => {
    const available = new Set(displayedBackups.map((b) => b.filename));
    setSelectedBackupNames((prev) => prev.filter((name) => available.has(name)));
  }, [displayedBackups]);

  const hasSelectedLegacy = backups.some(backup => backup.legacy && selectedBackupNames.includes(backup.filename));

  const createBackupLocal = async () => {
    setLoading(true);
    try {
      const success = await createBackup();
      if (success) {
        setMessage("Backup creato con successo!");
        setMessageType("success");
        fetchBackups();
      } else {
        setMessage("Errore nella creazione del backup.");
        setMessageType("error");
      }
    } catch (error) {
      console.error("Errore nella creazione del backup:", error);
      setMessage("Errore nella creazione del backup.");
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const uploadBackupLocal = async () => {
    if (!selectedFile) {
      setMessage("Nessun file selezionato.");
      setMessageType("error");
      return;
    }
    const legacy = selectedFile.name.endsWith(".sql");
    if (legacy && selectedMetadataFile?.name !== `${selectedFile.name}.meta.json`) {
      setMessage("Seleziona il file .sql.meta.json corrispondente al backup SQL.");
      setMessageType("error");
      return;
    }
    setLoading(true);
    try {
      await uploadBackup(selectedFile, legacy ? selectedMetadataFile ?? undefined : undefined);
      setMessage(legacy ? "Backup convertito in .hibackup e caricato!" : "Backup caricato con successo!");
      setMessageType("success");
      setSelectedFile(null);
      setSelectedMetadataFile(null);
      fetchBackups();
    } catch (error) {
      console.error("Errore nel caricamento del backup:", error);
      setMessage(getApiErrorMessage(error, "Errore nel caricamento del backup."));
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const downloadBackupLocal = (filename: string) => {
    downloadBackup(filename);
  };

  const convertLegacyBackupLocal = async (filename: string) => {
    setLoading(true);
    try {
      const result = await convertLegacyBackup(filename);
      setMessage(`Backup convertito in ${result.filename}. Sorgenti conservati.`);
      setMessageType("success");
      if (await confirm({ title: "Elimina sorgenti legacy", message: `Conversione completata: ${result.filename}.\nVuoi eliminare i due file sorgenti ${filename} e ${filename}.meta.json? Annulla per conservarli.` }) === true) {
        try {
          await deleteLegacyBackup(filename);
          setMessage(`Backup convertito in ${result.filename}. File sorgenti eliminati.`);
        } catch (error) {
          console.error("Errore nella cancellazione dei sorgenti legacy:", error);
          setMessage(`Backup convertito in ${result.filename}, ma la cancellazione dei sorgenti non e' stata completata. Verifica i file rimasti.`);
          setMessageType("error");
        }
      }
    } catch (error) {
      console.error("Errore nella conversione del backup legacy:", error);
      setMessage(getApiErrorMessage(error, "Errore nella conversione del backup legacy."));
      setMessageType("error");
    } finally {
      await fetchBackups();
      setLoading(false);
    }
  };

  const deleteBackupLocal = async (filename: string, legacy = false) => {
    if (await confirm({ title: "Elimina backup", message: legacy
      ? `Eliminare i file sorgenti ${filename} e ${filename}.meta.json?`
      : `Sei sicuro di voler eliminare il backup ${filename}?` }) !== true) return;
    setLoading(true);
    try {
      if (legacy) await deleteLegacyBackup(filename);
      else await deleteBackup(filename);
      setMessage("Backup eliminato con successo!");
      setMessageType("success");
      fetchBackups();
    } catch (error) {
      console.error("Errore nell'eliminazione del backup:", error);
      setMessage("Errore nell'eliminazione del backup.");
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const toggleBackupSelection = (filename: string) => {
    setSelectedBackupNames((prev) =>
      prev.includes(filename) ? prev.filter((f) => f !== filename) : [...prev, filename]
    );
  };

  const selectAllDisplayed = () => {
    setSelectedBackupNames(displayedBackups.map((b) => b.filename));
  };

  const clearSelection = () => {
    setSelectedBackupNames([]);
  };

  const downloadSelectedBackups = () => {
    if (selectedBackupNames.length === 0) return;
    selectedBackupNames.forEach((filename) => downloadBackupLocal(filename));
    setMessage(`Avviato download di ${selectedBackupNames.length} backup`);
    setMessageType("success");
  };

  const deleteSelectedBackups = async () => {
    if (selectedBackupNames.length === 0) return;
    if (await confirm({ title: "Elimina backup", message: `Sei sicuro di voler eliminare ${selectedBackupNames.length} backup selezionati?${hasSelectedLegacy ? "\nPer i backup SQL legacy verranno eliminati anche i relativi file .sql.meta.json." : ""}` }) !== true) return;

    setLoading(true);
    try {
      const result = await deleteBackupsBulk(selectedBackupNames);
      const deletedCount = result.deleted.length;
      const skippedCount = result.missing.length + result.invalid.length;
      setMessage(
        skippedCount > 0
          ? `Eliminati ${deletedCount} backup. Non eliminati: ${skippedCount}. Verifica i file rimasti e riprova.`
          : `Eliminati ${deletedCount} backup con successo!`
      );
      setMessageType(skippedCount > 0 ? "error" : "success");
      setSelectedBackupNames(previous => previous.filter(filename => !result.deleted.includes(filename)));
      fetchBackups();
    } catch (error) {
      console.error("Errore nell'eliminazione massiva dei backup:", error);
      setMessage("Errore nell'eliminazione massiva dei backup.");
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const restoreBackupLocal = async (filename: string) => {
    setLoading(true);
    try {
      await restoreBackup(filename);
      setMessage("Ripristino base completato con successo!");
      setMessageType("success");
    } catch (error) {
      console.error("Errore nel ripristino del backup:", error);
      setMessage("Errore nel ripristino del backup.");
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const restoreBackupAdvancedLocal = async (filename: string) => {
    const overwriteUsersRoles = await confirm({ title: "Ripristino avanzato", message: "Vuoi sovrascrivere anche utenti e ruoli?", confirmLabel: "Sì", cancelLabel: "No" });
    if (overwriteUsersRoles === null) return false;
    const overwriteSettings = await confirm({ title: "Ripristino avanzato", message: "Vuoi sovrascrivere anche i settings?", confirmLabel: "Sì", cancelLabel: "No" });
    if (overwriteSettings === null) return false;

    let overwriteAdmin = false;
    if (overwriteUsersRoles) {
      overwriteAdmin = await confirm({ title: "Ripristino amministratore", message: "Per sovrascrivere utenti/ruoli devi sovrascrivere anche admin. Confermi?", confirmLabel: "Sì", cancelLabel: "No" }) === true;
      if (!overwriteAdmin) {
        setMessage("Ripristino avanzato annullato: senza sovrascrivere admin non è possibile sovrascrivere utenti/ruoli.");
        setMessageType("error");
        return false;
      }
    }

    setLoading(true);
    try {
      await restoreBackupGuided(filename, {
        mode: "advanced",
        overwrite_users_roles: overwriteUsersRoles,
        overwrite_settings: overwriteSettings,
        overwrite_admin: overwriteAdmin,
      });
      setMessage("Ripristino avanzato completato con successo!");
      setMessageType("success");
    } catch (error) {
      console.error("Errore nel ripristino avanzato:", error);
      setMessage("Errore nel ripristino avanzato.");
      setMessageType("error");
    } finally {
      setLoading(false);
    }
    return true;
  };

  const handleRestoreBaseFromModal = async () => {
    if (!restoreTarget) return;
    if (await confirm({ title: "Ripristino base", message: `Confermi il ripristino BASE del backup ${restoreTarget.filename}?`, confirmLabel: "Ripristina" }) !== true) return;
    await restoreBackupLocal(restoreTarget.filename);
    setRestoreTarget(null);
  };

  const handleRestoreAdvancedFromModal = async () => {
    if (!restoreTarget) return;
    if (await confirm({ title: "Ripristino avanzato", message: `Confermi il ripristino AVANZATO del backup ${restoreTarget.filename}?`, confirmLabel: "Ripristina" }) !== true) return;
    if (await restoreBackupAdvancedLocal(restoreTarget.filename)) setRestoreTarget(null);
  };

  const giorniSettimana = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];

  return (
    <div className="min-w-0 max-w-full space-y-4 overflow-x-hidden p-4">
      <h2 className="text-lg font-semibold">Gestione Backup</h2>
      <div className="p-2 bg-gray-100 dark:bg-gray-800 rounded">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center">
          <div>
            <p className="font-medium">Backup automatico:</p>
            <p className="text-sm text-gray-700 dark:text-white">
              {scheduleConfig && scheduleConfig.frequency !== "none"
                ? `Attivo - Frequenza: ${scheduleConfig.frequency} ${
                    scheduleConfig.frequency === "hourly"
                      ? `al minuto ${String(scheduleConfig.interval_minutes ?? 0).padStart(2, "0")} di ogni ora`
                      : scheduleConfig.frequency === "daily"
                        ? `alle ${scheduleConfig.interval_hours?.toString().padStart(2, "0")}:${scheduleConfig.interval_minutes?.toString().padStart(2, "0")}`
                        : scheduleConfig.frequency === "weekly"
                          ? ` giorno: ${giorniSettimana[scheduleConfig.interval_days ?? 0]} alle ${scheduleConfig.interval_hours ?? 0}:${scheduleConfig.interval_minutes ?? 0}`
                          : ""
                } - Retention: ${scheduleConfig.retention} backup${
                  lastRun ? ` - Ultimo backup: ${lastRun}` : ""
                }`
                : "Nessuna schedulazione configurata."}
            </p>
          </div>
          <button
            onClick={() => setShowScheduleModal(true)}
            className={`${adminButton.secondary} mt-2 sm:mt-0`}
          >
            Modifica Schedulazione
          </button>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:space-x-2 space-y-2 sm:space-y-0">
        <input
          type="file"
          accept=".hibackup,.sql"
          aria-label="Backup .hibackup o .sql"
          onChange={(e) => {
            setSelectedFile(e.target.files ? e.target.files[0] : null);
            setSelectedMetadataFile(null);
          }}
          className={`${adminControl} py-2`}
        />
        {selectedFile?.name.endsWith(".sql") && (
          <label className="text-sm">
            Metadati corrispondenti (.sql.meta.json)
            <input
              type="file"
              accept=".json"
              onChange={(e) => setSelectedMetadataFile(e.target.files?.[0] ?? null)}
              className={`${adminControl} mt-1 py-2`}
            />
          </label>
        )}
        <button
          onClick={uploadBackupLocal}
          disabled={loading || !selectedFile}
          className={adminButton.secondary}
        >
          Carica Backup
          {loading && <span className="ml-2 animate-spin">⏳</span>}
        </button>
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-400">
        I vecchi backup richiedono entrambi i file .sql e .sql.meta.json: vengono
        convertiti in .hibackup senza eseguire il SQL. Il ripristino va confermato separatamente.
      </p>
      <button
        onClick={createBackupLocal}
        disabled={loading}
        className={adminButton.primary}
      >
        Crea Backup
        {loading && <span className="ml-2 animate-spin">⏳</span>}
      </button>

      <details className="border border-gray-200 dark:border-gray-700 rounded p-3 bg-gray-50 dark:bg-gray-800" open={false}>
        <summary className="cursor-pointer font-medium select-none">
          Mappa compatibilita versioni DB
        </summary>
        <div className="mt-3 space-y-3">
          {!compatibilityMap ? (
            <p className="text-sm text-gray-600 dark:text-gray-300">Mappa non disponibile.</p>
          ) : (
            <>
              <p className="text-xs text-gray-600 dark:text-gray-300">
                Cella verde: restore consentito dalla revisione sorgente (riga) alla revisione target (colonna).
              </p>
              <div className="overflow-auto border rounded">
                <table className="min-w-max text-xs">
                  <thead>
                    <tr className="bg-gray-100 dark:bg-gray-700">
                      <th className="sticky left-0 bg-gray-100 dark:bg-gray-700 p-2 text-left">Da \ A</th>
                      {compatibilityMap.revisions.map((revision) => (
                        <th key={`head-${revision}`} className="p-2 text-left whitespace-nowrap">{revisionDisplay(revision)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {compatibilityMap.matrix.map((row) => (
                      <tr key={`row-${row.source_revision}`} className="border-t border-gray-200 dark:border-gray-700">
                        <td className="sticky left-0 bg-white dark:bg-gray-900 p-2 font-semibold whitespace-nowrap">
                          {revisionDisplay(row.source_revision)}
                        </td>
                        {row.targets.map((cell) => (
                          <td
                            key={`cell-${row.source_revision}-${cell.target_revision}`}
                            className={`p-2 whitespace-nowrap ${
                              cell.compatible
                                ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                                : "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300"
                            }`}
                            title={`${cell.strategy || "n/a"} - ${cell.reason || ""}`}
                          >
                            {cell.compatible ? "SI" : "NO"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h4 className="text-sm font-semibold">Regole esplicite</h4>
                {compatibilityMap.explicit_rules.length === 0 ? (
                  <p className="text-xs text-gray-600 dark:text-gray-300">Nessuna regola esplicita.</p>
                ) : (
                  <ul className="mt-1 text-xs space-y-1">
                    {compatibilityMap.explicit_rules.map((rule, idx) => (
                      <li key={`rule-${idx}`}>
                        {rule.source_revision} → {rule.target_revision} ({rule.strategy || "n/a"}) - {rule.reason || ""}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </details>

      {message && (
        <div className={`fixed bottom-4 right-4 z-50 p-3 rounded shadow-lg text-white ${messageType === "success" ? "bg-green-500" : "bg-red-500"} transition-opacity duration-1000`}>
          {message}
        </div>
      )}

      {/* Filtri e ordinamenti */}
      <div className="flex flex-col md:flex-row md:items-end md:space-x-4 space-y-2 md:space-y-0">
        <div>
          <label className="block text-sm font-medium">Filtra per nome:</label>
          <input
            type="text"
            placeholder="Filtra per nome..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setFilterText("");
            }}
            className={`${adminControl} sm:w-64`}
          />
        </div>
        <div>
          <label className="block text-sm font-medium">Visualizza:</label>
          <select
            value={backupTypeFilter}
            onChange={(e) => setBackupTypeFilter(e.target.value as "all" | "manual" | "auto" | "uploaded")}
            className={adminControl}
          >
            <option value="all">Tutti</option>
            <option value="manual">Manuali</option>
            <option value="auto">Automatici</option>
            <option value="uploaded">Caricati</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium">Ordina per:</label>
          <select
            value={sortField}
            onChange={(e) => setSortField(e.target.value as "filename" | "modified" | "size")}
            className={adminControl}
          >
            <option value="modified">Data</option>
            <option value="filename">Nome</option>
            <option value="size">Dimensione</option>
          </select>
          <button
            onClick={() => setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))}
            className={`${adminButton.secondary} mt-2`}
            aria-label={sortDirection === "asc" ? "Ordine crescente" : "Ordine decrescente"}
          >
            {sortDirection === "asc" ? "↑" : "↓"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={selectAllDisplayed}
          className={adminButton.secondary}
        >
          Seleziona tutti (visibili)
        </button>
        <button
          onClick={clearSelection}
          className={adminButton.secondary}
        >
          Deseleziona
        </button>
        <button
          onClick={downloadSelectedBackups}
          disabled={selectedBackupNames.length === 0 || hasSelectedLegacy}
          className={adminButton.secondary}
        >
          Scarica selezionati ({selectedBackupNames.length})
        </button>
        <button
          onClick={deleteSelectedBackups}
          disabled={loading || selectedBackupNames.length === 0}
          className={adminButton.danger}
        >
          Elimina selezionati ({selectedBackupNames.length})
        </button>
        <button
          onClick={() => setComparison({ before: selectedBackupNames[0], after: null })}
          disabled={loading || hasSelectedLegacy || selectedBackupNames.length !== 1}
          className={adminButton.secondary}
        >
          Confronta con DB corrente (1 selezionato)
        </button>
        <button
          onClick={() => setComparison({ before: selectedBackupNames[0], after: selectedBackupNames[1] })}
          disabled={loading || hasSelectedLegacy || selectedBackupNames.length !== 2}
          className={adminButton.secondary}
        >
          Confronta 2 backup selezionati
        </button>
      </div>

      {hasSelectedLegacy && <p role="status" className="text-sm text-gray-600 dark:text-gray-400">
        I backup SQL legacy selezionati possono essere eliminati. Per scaricarli o confrontarli, convertili prima.
      </p>}

      {comparison && (
        <BackupComparisonPanel
          key={JSON.stringify(comparison)}
          beforeFilename={comparison.before}
          afterFilename={comparison.after}
          onClose={() => setComparison(null)}
        />
      )}

      <ul className="space-y-2">
        {displayedBackups.map((backup) => {
            const isAuto = backup.filename.startsWith("auto_");
            const isUploaded = backup.filename.startsWith("uploaded_");
            return (
              <li
                key={backup.filename}
                className={`flex min-w-0 flex-col overflow-hidden border p-2 rounded sm:flex-row sm:justify-between sm:items-center ${
                  isAuto
                    ? "bg-yellow-50 border-yellow-400 dark:bg-amber-950/30 dark:border-amber-700/60 dark:text-gray-100"
                    : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800/40 dark:text-gray-100"
                }`}
              >
                <div className="flex min-w-0 w-full items-start gap-3 sm:flex-1">
                  <input
                    type="checkbox"
                    checked={selectedBackupNames.includes(backup.filename)}
                    onChange={() => toggleBackupSelection(backup.filename)}
                    className="mt-1 w-4 h-4"
                    title={`Seleziona ${backup.filename}`}
                  />
                  <div className="min-w-0 flex-1">
                  <div className="break-all font-medium">{backup.filename}
                    {isAuto && <span className="inline-block text-xs font-semibold text-yellow-800 bg-yellow-200 dark:bg-amber-900/50 dark:text-amber-200 rounded px-2 py-0.5 ml-2">Automatico</span>}
                    {isUploaded && <span className="inline-block text-xs font-semibold text-blue-800 bg-blue-100 dark:bg-blue-900/50 dark:text-blue-200 rounded px-2 py-0.5 ml-2">Caricato</span>}
                  </div>
                  <div className="text-sm text-gray-600 dark:text-gray-400">
                    {(backup.size / 1024).toFixed(2)} KB - {formatDateTime(backup.modified)}
                  </div>
                  <div className="mt-1 space-y-1 break-words text-xs text-gray-600 dark:text-gray-300">
                    <div>
                      <span className="font-semibold">Formato:</span>{" "}
                      {backup.legacy ? "Legacy SQL (da convertire)" : backup.metadata?.format || (backup.has_metadata ? "n/d" : "legacy/no-metadata")}
                    </div>
                    {backup.legacy && !backup.has_metadata && <p className="text-red-700 dark:text-red-400">File .sql.meta.json mancante: aggiungilo per convertire.</p>}
                    {!backup.legacy && <>
                    <div>
                      <span className="font-semibold">Revisione backup:</span>{" "}
                      {backup.db_alembic_version_label || revisionDisplay(backup.db_alembic_version)}
                    </div>
                    <div>
                      <span className="font-semibold">Revisione DB corrente:</span>{" "}
                      {backup.current_db_alembic_version_label || revisionDisplay(backup.current_db_alembic_version)}
                    </div>
                    <div>
                      <span className="font-semibold">Ripristinabile:</span>{" "}
                      {backup.restorable_on_current_db ? (
                        <span className="text-green-700 dark:text-green-400 font-semibold">SI</span>
                      ) : (
                        <span className="text-red-700 dark:text-red-400 font-semibold">NO</span>
                      )}
                    </div>
                    {backup.restore_compatibility?.strategy && (
                      <div>
                        <span className="font-semibold">Strategia:</span>{" "}
                        {backup.restore_compatibility.strategy}
                      </div>
                    )}
                    {backup.restore_compatibility?.reason && (
                      <div>
                        <span className="font-semibold">Motivo:</span>{" "}
                        {backup.restore_compatibility.reason}
                      </div>
                    )}
                    {backup.metadata?.created_at && (
                      <div>
                        <span className="font-semibold">Creato (meta):</span>{" "}
                        {formatDateTime(backup.metadata.created_at)}
                      </div>
                    )}
                    </>}
                  </div>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 mt-2 sm:mt-0">
                  {backup.legacy ? (
                    <button
                      onClick={() => convertLegacyBackupLocal(backup.filename)}
                      disabled={loading || !backup.has_metadata}
                      className={adminButton.primary}
                    >Converti</button>
                  ) : <>
                  <button
                    onClick={() => downloadBackupLocal(backup.filename)}
                    className={adminButton.secondary}
                  >
                    Scarica
                  </button>
                  <button
                    onClick={() =>
                      setRestoreTarget({
                        filename: backup.filename,
                        metadata: backup.metadata,
                        db_alembic_version: backup.db_alembic_version,
                        db_alembic_version_label: backup.db_alembic_version_label,
                        current_db_alembic_version: backup.current_db_alembic_version,
                        current_db_alembic_version_label: backup.current_db_alembic_version_label,
                        restorable_on_current_db: backup.restorable_on_current_db,
                        restore_compatibility: backup.restore_compatibility,
                      })
                    }
                    className={adminButton.primary}
                  >
                    Ripristina
                  </button>
                  </>}
                  <button
                    onClick={() => deleteBackupLocal(backup.filename, backup.legacy)}
                    disabled={loading}
                    className={adminButton.danger}
                  >
                    Elimina
                  </button>
                </div>
              </li>
            );
          })}
      </ul>
      {showScheduleModal && (
        <AppDialog open onClose={() => setShowScheduleModal(false)} title="Schedulazione backup" size="lg">
            <BackupScheduleManager
              currentConfig={scheduleConfig}
              onSaved={(schedule) => {
                setScheduleConfig(schedule);
                setShowScheduleModal(false);
                setMessage("Schedulazione aggiornata!");
                setMessageType("success");
                fetchBackups();
              }}
            />
            <div className="text-right mt-4">
              <button
                onClick={() => setShowScheduleModal(false)}
                className={adminButton.secondary}
              >
                Chiudi
              </button>
            </div>
        </AppDialog>
      )}

      {restoreTarget && (
        <AppDialog open onClose={() => setRestoreTarget(null)} title="Ripristino backup" size="xl">
            <p className="text-sm break-all">
              <span className="font-semibold">File:</span> {restoreTarget.filename}
            </p>

            <div className="text-sm space-y-1 border rounded p-3 bg-gray-50 dark:bg-gray-800">
              <p>
                <span className="font-semibold">Formato:</span> {restoreTarget.metadata?.format || "n/d"}
              </p>
              <p>
                <span className="font-semibold">Revisione backup:</span> {restoreTarget.db_alembic_version_label || revisionDisplay(restoreTarget.db_alembic_version)}
              </p>
              <p>
                <span className="font-semibold">Revisione DB corrente:</span> {restoreTarget.current_db_alembic_version_label || revisionDisplay(restoreTarget.current_db_alembic_version)}
              </p>
              <p>
                <span className="font-semibold">Creato (meta):</span>{" "}
                {formatDateTime(restoreTarget.metadata?.created_at)}
              </p>
              <p>
                <span className="font-semibold">Ripristinabile:</span>{" "}
                {restoreTarget.restorable_on_current_db ? (
                  <span className="text-green-700 dark:text-green-400 font-semibold">SI</span>
                ) : (
                  <span className="text-red-700 dark:text-red-400 font-semibold">NO</span>
                )}
              </p>
              {restoreTarget.restore_compatibility?.strategy && (
                <p>
                  <span className="font-semibold">Strategia:</span> {restoreTarget.restore_compatibility.strategy}
                </p>
              )}
              {restoreTarget.restore_compatibility?.reason && (
                <p>
                  <span className="font-semibold">Motivo:</span> {restoreTarget.restore_compatibility.reason}
                </p>
              )}
            </div>

            <div className="text-sm space-y-2 border rounded p-3 bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800">
              <p className="font-semibold">Differenza tra ripristino Base e Avanzato</p>
              <p>
                <span className="font-semibold">Base:</span> ripristina i dati applicativi principali (inventari,
                elementi, condivisioni, metadati, filtri) mantenendo utenti/ruoli e impostazioni correnti.
              </p>
              <p>
                <span className="font-semibold">Avanzato:</span> stesso ripristino dei dati principali, con richieste
                aggiuntive per decidere se sovrascrivere anche utenti/ruoli e impostazioni.
              </p>
              <p className="text-xs text-gray-700 dark:text-gray-300">
                Nota: se scegli di sovrascrivere utenti/ruoli, devi confermare anche la sovrascrittura dell'utente
                admin per mantenere la coerenza.
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                onClick={handleRestoreBaseFromModal}
                disabled={!restoreTarget.restorable_on_current_db}
                className={adminButton.primary}
              >
                Base (dati core)
              </button>
              <button
                onClick={handleRestoreAdvancedFromModal}
                disabled={!restoreTarget.restorable_on_current_db}
                className={adminButton.secondary}
              >
                Avanzato (con opzioni)
              </button>
              <button
                onClick={() => setRestoreTarget(null)}
                className={adminButton.secondary}
              >
                Annulla
              </button>
            </div>
        </AppDialog>
      )}
      {dialog}
    </div>
  );
}
