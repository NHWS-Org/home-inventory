import { useEffect, useRef, useState } from "react";
import { getAllSettings, setSetting, deleteSetting } from "../../api";
import ConfirmDialog from "../../components/ConfirmDialog";
import FeedbackMessage from "../../components/FeedbackMessage";
import { adminButton, adminControl } from "../../components/adminStyles";

interface Setting {
  key: string;
  value: string;
  protected?: boolean;
}

const settingRow = "grid grid-cols-2 gap-2 rounded-xl border border-gray-200 p-3 dark:border-gray-700 sm:grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto] lg:items-center";
const settingKey = "col-span-2 min-w-0 break-all sm:col-span-3 lg:col-span-1";
const settingValue = `${adminControl} col-span-2 min-w-0 sm:col-span-1`;

export default function GeneralSettings() {
  const [settings, setSettings] = useState<Setting[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const [showProtected, setShowProtected] = useState(false);
  const [showEditable, setShowEditable] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (messageTimer.current) clearTimeout(messageTimer.current);
  }, []);

  const clearMessageLater = () => {
    if (messageTimer.current) clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage(""), 3000);
  };

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const data = await getAllSettings();
        setSettings(data);
      } catch {
        setMessage("Errore durante il caricamento dei settings.");
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  const handleUpdate = async (key: string, value: string) => {
    try {
      await setSetting(key, value);
      setMessage(`Setting "${key}" aggiornato`);
    } catch {
      setMessage("Errore durante l'aggiornamento.");
    }
    clearMessageLater();
  };

  const handleDelete = async (key: string) => {
    try {
      await deleteSetting(key);
      setSettings(settings.filter((s) => s.key !== key));
      setMessage(`Setting "${key}" rimosso`);
    } catch {
      setMessage("Errore durante l'eliminazione.");
    }
    clearMessageLater();
  };

  const handleCreate = async () => {
    if (!newKey.trim()) return;
    const upperKey = newKey.toUpperCase();
    try {
      await setSetting(upperKey, newValue);
      setSettings([...settings, { key: upperKey, value: newValue }].sort((a, b) => a.key.localeCompare(b.key)));
      setMessage(`Setting "${upperKey}" creato`);
      setNewKey("");
      setNewValue("");
    } catch {
      setMessage("Errore durante la creazione.");
    }
    clearMessageLater();
  };

  if (loading) return <div>Caricamento impostazioni...</div>;

  return (
    <div className="space-y-4 p-4 sm:px-6">
      <h2 className="text-lg font-semibold">Impostazioni generali</h2>

      <button onClick={() => setShowProtected(!showProtected)} className="text-md font-semibold mt-4 flex items-center">
        {showProtected ? "▼" : "►"} Parametri protetti ({settings.filter((s) => s.protected).length})
      </button>
      {showProtected && (
        <div className="space-y-2">
          {settings
            .filter((s) => s.protected)
            .sort((a, b) => a.key.localeCompare(b.key))
            .map((setting, idx) => (
              <div key={`protected-${idx}`} className={settingRow}>
                <span className={settingKey}>
                  {setting.key}
                  <span className="ml-1 text-xs text-gray-500">(protetto)</span>
                </span>
                <input
                  aria-label={`Valore ${setting.key}`}
                  className={settingValue}
                  value={setting.value}
                  onChange={(e) => {
                    const newVal = e.target.value;
                    setSettings((prev) =>
                      prev.map((s) => (s.key === setting.key ? { ...s, value: newVal } : s))
                    );
                  }}
                />
                <button onClick={() => handleUpdate(setting.key, setting.value)} className={adminButton.primary}>
                  Salva
                </button>
                <button
                  disabled
                  className={adminButton.secondary}
                >
                  Elimina
                </button>
              </div>
          ))}
        </div>
      )}

      <button onClick={() => setShowEditable(!showEditable)} className="text-md font-semibold mt-4 flex items-center">
        {showEditable ? "▼" : "►"} Parametri modificabili ({settings.filter((s) => !s.protected).length})
      </button>
      {showEditable && (
        <div className="space-y-2">
          {settings
            .filter((s) => !s.protected)
            .sort((a, b) => a.key.localeCompare(b.key))
            .map((setting, idx) => (
              <div key={`editable-${idx}`} className={settingRow}>
                <span className={settingKey}>{setting.key}</span>
                <input
                  aria-label={`Valore ${setting.key}`}
                  className={settingValue}
                  value={setting.value}
                  onChange={(e) => {
                    const newVal = e.target.value;
                    setSettings((prev) =>
                      prev.map((s) => (s.key === setting.key ? { ...s, value: newVal } : s))
                    );
                  }}
                />
                <button onClick={() => handleUpdate(setting.key, setting.value)} className={adminButton.primary}>
                  Salva
                </button>
                <button
                  onClick={() => setDeleteTarget(setting.key)}
                  className={adminButton.danger}
                >
                  Elimina
                </button>
              </div>
          ))}
        </div>
      )}

      <div className="mt-4 border-t pt-4">
        <h3 className="text-md font-semibold">Aggiungi nuovo setting</h3>
        <div className="mt-2 grid w-full grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <input
            className={`${adminControl} min-w-0`}
            aria-label="Chiave"
            placeholder="Chiave"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value.toUpperCase())}
          />
          <input
            className={`${adminControl} min-w-0`}
            aria-label="Valore"
            placeholder="Valore"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
          />
          <button onClick={handleCreate} className={adminButton.primary}>
            Aggiungi
          </button>
        </div>
      </div>

      {message && (
        <FeedbackMessage type={message.includes("Errore") ? "error" : "success"}>{message}</FeedbackMessage>
      )}
      <ConfirmDialog open={deleteTarget !== null} title="Elimina impostazione" message={`Eliminare il parametro "${deleteTarget ?? ""}"?`} onClose={() => setDeleteTarget(null)} onConfirm={() => {
        if (deleteTarget !== null) void handleDelete(deleteTarget);
        setDeleteTarget(null);
      }} />
    </div>
  );
}