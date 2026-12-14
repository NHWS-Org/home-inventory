import { useState, type FormEvent } from "react";
import { updateBackupSchedule, triggerScheduledBackup } from "../../api";
import FeedbackMessage from "../../components/FeedbackMessage";
import { adminButton, adminControl } from "../../components/adminStyles";

type Schedule = {
  frequency: string;
  interval_days?: number;
  interval_hours?: number;
  interval_minutes?: number;
  retention: number;
};

interface BackupScheduleManagerProps {
  currentConfig: Schedule | null;
  onSaved: (schedule: Schedule) => void;
}

const weekdays = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];

export default function BackupScheduleManager({ currentConfig, onSaved }: BackupScheduleManagerProps) {
  const [schedule, setSchedule] = useState<Schedule>(currentConfig ?? { frequency: "none", retention: 5 });
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleUpdate = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setFeedback(null);
    try {
      await updateBackupSchedule(schedule);
      onSaved(schedule);
    } catch (error) {
      console.error("Errore nell'aggiornamento della schedulazione:", error);
      setFeedback({ type: "error", text: "Errore nell'aggiornamento della schedulazione. Riprova." });
    } finally {
      setLoading(false);
    }
  };

  const handleTriggerBackup = async () => {
    setLoading(true);
    setFeedback(null);
    try {
      await triggerScheduledBackup();
      setFeedback({ type: "success", text: "Backup eseguito manualmente!" });
    } catch (error) {
      console.error("Errore nell'esecuzione manuale del backup:", error);
      setFeedback({ type: "error", text: "Errore nell'esecuzione manuale del backup. Riprova." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="space-y-5" onSubmit={handleUpdate}>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Configura quando eseguire i backup automatici e quanti conservarne.
      </p>
      {feedback && <FeedbackMessage type={feedback.type}>{feedback.text}</FeedbackMessage>}
      <label className="block space-y-1 text-sm font-medium">
        <span>Frequenza</span>
        <select
          value={schedule.frequency}
          onChange={(event) => setSchedule({ ...schedule, frequency: event.target.value })}
          className={adminControl}
        >
          <option value="none">Disabilitato</option>
          <option value="hourly">Ogni ora</option>
          <option value="daily">Giornaliero</option>
          <option value="weekly">Settimanale</option>
        </select>
      </label>

      {schedule.frequency !== "none" && (
        <div className="grid gap-3 sm:grid-cols-3">
          {schedule.frequency === "weekly" && (
            <label className="block space-y-1 text-sm font-medium">
              <span>Giorno</span>
              <select value={schedule.interval_days ?? 0} onChange={(event) => setSchedule({ ...schedule, interval_days: Number(event.target.value) })} className={adminControl}>
                {weekdays.map((day, index) => <option key={day} value={index}>{day}</option>)}
              </select>
            </label>
          )}
          {(schedule.frequency === "daily" || schedule.frequency === "weekly") && (
            <label className="block space-y-1 text-sm font-medium">
              <span>Ora</span>
              <input type="number" inputMode="numeric" min={0} max={23} required value={schedule.interval_hours ?? 0}
                onChange={(event) => setSchedule({ ...schedule, interval_hours: Number(event.target.value) })} className={adminControl} />
            </label>
          )}
          <label className="block space-y-1 text-sm font-medium">
            <span>Minuto</span>
            <input type="number" inputMode="numeric" min={0} max={59} required value={schedule.interval_minutes ?? 0}
              onChange={(event) => setSchedule({ ...schedule, interval_minutes: Number(event.target.value) })} className={adminControl} />
          </label>
        </div>
      )}
      {schedule.frequency === "hourly" && <p className="text-xs text-gray-500 dark:text-gray-400">Il backup viene eseguito ogni ora al minuto indicato.</p>}

      <label className="block space-y-1 text-sm font-medium">
        <span>Numero massimo di backup da conservare</span>
        <input type="number" inputMode="numeric" min={1} required value={schedule.retention}
          onChange={(event) => setSchedule({ ...schedule, retention: Number(event.target.value) })} className={adminControl} />
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={loading} className={adminButton.primary}>Salva configurazione</button>
        <button type="button" onClick={handleTriggerBackup} disabled={loading} className={adminButton.secondary}>Esegui backup ora</button>
      </div>
    </form>
  );
}
