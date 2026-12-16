import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { parseItemSortCriteria, type ItemSortCriterion } from './utils/itemSorting';

type Direction = 'asc' | 'desc';
const pending = new Map<string, Promise<void>>();
const failedCriteria = new Map<string, ItemSortCriterion[]>();
const failedPriority = new Map<string, Direction>();

function serialized<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const request = (pending.get(key) ?? Promise.resolve()).then(operation);
  const settled = request.then(() => undefined, () => undefined);
  pending.set(key, settled);
  void settled.then(() => { if (pending.get(key) === settled) pending.delete(key); });
  return request;
}

export function useItemSortPreferences(userId: number | undefined, containerId: string | undefined, checklist: boolean) {
  const [criteria, setCriteria] = useState<ItemSortCriterion[]>([{ field: 'name', direction: 'asc' }]);
  const [priority, setPriority] = useState<Direction>('desc');
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(userId === undefined || !containerId);
  const [criteriaError, setCriteriaError] = useState(false);
  const [priorityError, setPriorityError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const criteriaRef = useRef(criteria);
  const priorityRef = useRef(priority);
  const active = useRef(false);
  const criteriaVersion = useRef(0);
  const priorityVersion = useRef(0);
  const criteriaKey = `criteria:${userId}:${containerId}`;
  const priorityKey = `priority:${userId}`;

  useEffect(() => {
    active.current = true;
    if (userId === undefined || !containerId) {
      return () => { active.current = false; };
    }
    const loadCriteria = serialized(criteriaKey, async () => {
      const response = await api.get<{ criteria: unknown }>(`/sort-preferences/containers/${containerId}`);
      const saved = parseItemSortCriteria(response.data.criteria);
      if (checklist && saved.some(entry => entry.field === 'quantity')) throw new Error('Ordinamento non valido per la lista');
      return saved;
    });
    const loadPriority = checklist
      ? serialized(priorityKey, async () => (await api.get<{ priority_order: Direction }>('/sort-preferences/priority')).data.priority_order)
      : Promise.resolve<Direction>('desc');
    let cancelled = false;
    void Promise.all([loadCriteria, loadPriority]).then(([savedCriteria, savedPriority]) => {
      if (cancelled) return;
      if (!['asc', 'desc'].includes(savedPriority)) {
        throw new Error('Preferenze di ordinamento non valide');
      }
      const currentCriteria = failedCriteria.get(criteriaKey) ?? savedCriteria;
      const currentPriority = failedPriority.get(priorityKey) ?? savedPriority;
      criteriaRef.current = currentCriteria;
      priorityRef.current = currentPriority;
      setCriteria(currentCriteria);
      setPriority(currentPriority);
      setCriteriaError(failedCriteria.has(criteriaKey));
      setPriorityError(checklist && failedPriority.has(priorityKey));
      setLoaded(true);
    }).catch(error => {
      console.error('Caricamento ordinamento non riuscito:', error);
      if (!cancelled) setLoadError(true);
    });
    return () => { cancelled = true; active.current = false; };
  }, [userId, containerId, checklist, criteriaKey, priorityKey, attempt]);

  const saveCriteria = useCallback((value: ItemSortCriterion[]) => {
    criteriaRef.current = value;
    setCriteria(value);
    const version = ++criteriaVersion.current;
    const token = localStorage.getItem('access_token');
    void serialized(criteriaKey, async () => {
      try {
        if (localStorage.getItem('access_token') !== token) throw new Error('Sessione cambiata prima del salvataggio');
        await api.put(`/sort-preferences/containers/${containerId}`, { criteria: value });
        failedCriteria.delete(criteriaKey);
      } catch (error) {
        failedCriteria.set(criteriaKey, value);
        throw error;
      }
    })
      .then(() => { if (active.current && version === criteriaVersion.current) setCriteriaError(false); })
      .catch(error => {
        console.error('Salvataggio ordinamento non riuscito:', error);
        if (active.current && version === criteriaVersion.current) setCriteriaError(true);
      });
  }, [criteriaKey, containerId]);

  const savePriority = useCallback((value: Direction) => {
    priorityRef.current = value;
    setPriority(value);
    const version = ++priorityVersion.current;
    const token = localStorage.getItem('access_token');
    void serialized(priorityKey, async () => {
      try {
        if (localStorage.getItem('access_token') !== token) throw new Error('Sessione cambiata prima del salvataggio');
        await api.put('/sort-preferences/priority', { priority_order: value });
        failedPriority.delete(priorityKey);
      } catch (error) {
        failedPriority.set(priorityKey, value);
        throw error;
      }
    })
      .then(() => { if (active.current && version === priorityVersion.current) setPriorityError(false); })
      .catch(error => {
        console.error('Salvataggio priorità non riuscito:', error);
        if (active.current && version === priorityVersion.current) setPriorityError(true);
      });
  }, [priorityKey]);

  return {
    criteria, priority, loaded, loadError, criteriaError, priorityError,
    saveCriteria, savePriority,
    retryLoad: () => { setLoaded(false); setLoadError(false); setAttempt(value => value + 1); },
    retryCriteria: () => saveCriteria(criteriaRef.current),
    retryPriority: () => savePriority(priorityRef.current),
  };
}
