import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { getChecklists, getInventories } from '../api';
import { getContainerNavigation, sortContainers, type ContainerNavigationState, type ContainerPath } from '../utils/containerNavigation';

export default function ContainerNavigation({ basePath, currentId, search }: { basePath: ContainerPath; currentId: number; search: string }) {
  const location = useLocation();
  const context = getContainerNavigation(location.state, basePath);
  const filter = search.trim();
  const [result, setResult] = useState<ContainerNavigationState | { basePath: ContainerPath; filter: string; error: true } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const hasContext = context !== null && context.filter === filter;

  useEffect(() => {
    if (hasContext) return;
    let active = true;
    const load = async () => {
      try {
        const containers = await (basePath === 'inventories' ? getInventories(filter) : getChecklists(filter));
        const prefix = basePath === 'inventories' ? 'inventory' : 'checklist';
        const storedSort = localStorage.getItem(`${prefix}_sortBy`);
        const sortBy = storedSort === 'name' || storedSort === 'date' || storedSort === 'item_count' ? storedSort : 'created';
        const sortOrder = localStorage.getItem(`${prefix}_sortOrder`) === 'desc' ? 'desc' : 'asc';
        if (active) {
          setResult({ basePath, filter, containers: sortContainers(containers, sortBy, sortOrder).map(({ id, name }) => ({ id, name })) });
        }
      } catch {
        if (active) setResult({ basePath, filter, error: true });
      }
    };
    void load();
    return () => { active = false; };
  }, [basePath, hasContext, filter, attempt]);

  const currentResult = result?.basePath === basePath && result.filter === filter ? result : null;
  if (!hasContext && currentResult && 'error' in currentResult) return (
    <div role="alert" className="text-xs text-red-700 dark:text-red-300">
      Navigazione non disponibile. <button type="button" className="min-h-11 underline" onClick={() => setAttempt(value => value + 1)}>Riprova</button>
    </div>
  );
  const navigation = hasContext ? context : currentResult && 'containers' in currentResult ? currentResult : null;
  if (!navigation) return <p role="status" className="text-xs text-gray-500">Caricamento contenitori...</p>;
  if (filter && navigation.containers.length === 0) return <p role="status" className="text-xs text-gray-500">Nessun contenitore corrisponde alla ricerca.</p>;
  const index = navigation.containers.findIndex(container => container.id === currentId);
  if (!filter && (index < 0 || navigation.containers.length < 2)) return null;
  const query = navigation.filter ? `?filtro=${encodeURIComponent(navigation.filter)}` : '';
  const control = "flex h-11 min-w-0 items-center justify-center gap-1 rounded-xl border border-gray-300 px-2 text-sm text-gray-700 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800";
  return (
    <nav aria-label={basePath === 'inventories' ? 'Scorri inventari' : 'Scorri liste'} className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
      {([-1, 1] as const).map(direction => {
        const target = navigation.containers[index + direction];
        const label = direction === -1 ? 'Precedente' : 'Successivo';
        const icon = direction === -1 ? <FiChevronLeft aria-hidden="true" className="shrink-0" /> : <FiChevronRight aria-hidden="true" className="shrink-0" />;
        return target ? (
          <Link key={direction} to={`/${basePath}/${target.id}${query}`} state={{ containerNavigation: navigation }}
            aria-label={`${label}: ${target.name}`} title={`${label}: ${target.name}`} className={control}>
            {direction === -1 && icon}
            <span className="min-w-0 truncate">{target.name}</span>
            {direction === 1 && icon}
          </Link>
        ) : <button key={direction} type="button" disabled aria-label={label} className={`${control} opacity-30`}>{icon}</button>;
      })}
      <span title={index < 0 ? 'Il contenitore corrente non corrisponde alla ricerca' : undefined} style={{ width: `${String(navigation.containers.length).length * 2 + 1}ch` }} className="text-center text-xs tabular-nums text-gray-500 dark:text-gray-400">{index + 1}/{navigation.containers.length}</span>
    </nav>
  );
}
