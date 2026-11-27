import type { DeliveryItem, DeliveryStatus } from "./types";

export function mergeUniqueById<T>(
  existing: T[],
  incoming: T[],
  getId: (item: T) => number
): T[] {
  if (existing.length === 0) {
    return [...incoming];
  }
  const indexById = new Map<number, number>();
  const merged = [...existing];
  for (let i = 0; i < merged.length; i += 1) {
    indexById.set(getId(merged[i]), i);
  }
  for (const item of incoming) {
    const id = getId(item);
    const existingIdx = indexById.get(id);
    if (existingIdx !== undefined) {
      merged[existingIdx] = item;
    } else {
      indexById.set(id, merged.length);
      merged.push(item);
    }
  }
  return merged;
}

export interface WindowReloadPageSpec {
  page: number;
  pageSize: number;
}

export function planWindowReload(
  loadedCount: number,
  defaultBatchSize: number,
  maxApiPageSize = 200
): WindowReloadPageSpec[] {
  const safeBatch = Math.max(1, Math.min(maxApiPageSize, defaultBatchSize));
  const targetCount = Math.max(safeBatch, loadedCount);
  if (targetCount <= maxApiPageSize) {
    return [{ page: 1, pageSize: targetCount }];
  }
  const chunkCount = Math.ceil(targetCount / maxApiPageSize);
  const chunkPageSize = Math.min(
    maxApiPageSize,
    Math.ceil(targetCount / chunkCount)
  );
  const specs: WindowReloadPageSpec[] = [];
  for (let page = 1; page <= chunkCount; page += 1) {
    specs.push({ page, pageSize: chunkPageSize });
  }
  return specs;
}

export interface KanbanColumnSlice {
  items: DeliveryItem[];
  total: number;
}

export interface KanbanDrawerSelection {
  activeStatus: DeliveryStatus | null;
  orderedIds: number[];
  shouldPrefetchMore: boolean;
}

export function resolveKanbanDrawerSelection(
  columnsByStatus: Record<DeliveryStatus, KanbanColumnSlice>,
  visibleStatuses: DeliveryStatus[],
  selectedDeliveryId: number | null,
  fallbackStatus: DeliveryStatus | null
): KanbanDrawerSelection {
  if (selectedDeliveryId === null) {
    return {
      activeStatus: null,
      orderedIds: [],
      shouldPrefetchMore: false,
    };
  }

  const allStatuses: DeliveryStatus[] = [
    ...visibleStatuses,
    ...(
      [
        "pending_planning",
        "in_production",
        "pending_approval",
        "changes_requested",
        "approved",
        "cancelled",
      ] as DeliveryStatus[]
    ).filter((st) => !visibleStatuses.includes(st)),
  ];

  for (const statusKey of allStatuses) {
    const slice = columnsByStatus[statusKey];
    if (!slice) continue;
    const idx = slice.items.findIndex((item) => item.id === selectedDeliveryId);
    if (idx >= 0) {
      const hasMore = slice.items.length < slice.total;
      const nearEnd = idx >= slice.items.length - 2;
      return {
        activeStatus: statusKey,
        orderedIds: slice.items.map((item) => item.id),
        shouldPrefetchMore: hasMore && nearEnd,
      };
    }
  }

  if (fallbackStatus && columnsByStatus[fallbackStatus]) {
    const fallbackSlice = columnsByStatus[fallbackStatus];
    return {
      activeStatus: fallbackStatus,
      orderedIds: fallbackSlice.items.map((item) => item.id),
      shouldPrefetchMore: false,
    };
  }

  return {
    activeStatus: null,
    orderedIds: [],
    shouldPrefetchMore: false,
  };
}
