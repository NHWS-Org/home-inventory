import type { Inventory } from '../types';

export type ContainerPath = 'inventories' | 'checklists';
export type ContainerSort = 'name' | 'date' | 'created' | 'item_count';
export interface ContainerNavigationState {
  basePath: ContainerPath;
  filter: string;
  containers: Array<Pick<Inventory, 'id' | 'name'>>;
}

export function sortContainers<T extends Pick<Inventory, 'name' | 'item_count' | 'data_ins' | 'data_mod'>>(
  containers: T[], sortBy: ContainerSort, sortOrder: 'asc' | 'desc',
): T[] {
  return [...containers].sort((a, b) => {
    const difference = sortBy === 'name' ? a.name.localeCompare(b.name)
      : sortBy === 'item_count' ? a.item_count - b.item_count
        : sortBy === 'created' ? new Date(a.data_ins).getTime() - new Date(b.data_ins).getTime()
          : new Date(a.data_mod).getTime() - new Date(b.data_mod).getTime();
    return sortOrder === 'asc' ? difference : -difference;
  });
}

export function getContainerNavigation(state: unknown, basePath: ContainerPath): ContainerNavigationState | null {
  if (!state || typeof state !== 'object' || !('containerNavigation' in state)) return null;
  const value = state.containerNavigation;
  if (!value || typeof value !== 'object'
    || !('basePath' in value) || value.basePath !== basePath
    || !('filter' in value) || typeof value.filter !== 'string'
    || !('containers' in value) || !Array.isArray(value.containers)
    || !value.containers.every((container: unknown) =>
      container !== null && typeof container === 'object'
      && 'id' in container && typeof container.id === 'number' && Number.isSafeInteger(container.id) && container.id > 0
      && 'name' in container && typeof container.name === 'string')) return null;
  return { basePath, filter: value.filter, containers: value.containers };
}
