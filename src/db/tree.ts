import type { ItemRecord, LocationNode, LocationTreeNode } from '@/types/models';

export function buildLocationMap(locations: LocationNode[]): Map<string, LocationNode> {
  const map = new Map<string, LocationNode>();
  for (const loc of locations) {
    if (loc.deletedAt === null) {
      map.set(loc.id, loc);
    }
  }
  return map;
}

/**
 * Computes the ordered breadcrumb names from root to the given locationId.
 * Guarded against accidental cycles.
 */
export function getLocationPathNames(
  locationId: string,
  locationMap: Map<string, LocationNode>
): string[] {
  const names: string[] = [];
  const visited = new Set<string>();
  let currentId: string | null = locationId;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const node = locationMap.get(currentId);
    if (!node) break;
    names.unshift(node.name);
    currentId = node.parentId;
  }

  return names;
}

export function getLocationPathString(
  locationId: string,
  locationMap: Map<string, LocationNode>,
  separator = ' › '
): string {
  const names = getLocationPathNames(locationId, locationMap);
  return names.length > 0 ? names.join(separator) : '未归类位置';
}

export function getLocationAncestorIds(
  locationId: string,
  locationMap: Map<string, LocationNode>
): string[] {
  const ids: string[] = [];
  const visited = new Set<string>();
  let currentId: string | null = locationId;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const node = locationMap.get(currentId);
    if (!node) break;
    ids.unshift(node.id);
    currentId = node.parentId;
  }

  return ids;
}

/**
 * Validates that moving `locationId` under `targetParentId` will not create a cycle.
 */
export function canMoveLocation(
  locationId: string,
  targetParentId: string | null,
  locations: LocationNode[]
): boolean {
  if (targetParentId === null) return true;
  if (locationId === targetParentId) return false;

  const map = buildLocationMap(locations);
  const visited = new Set<string>();
  let cursor: string | null = targetParentId;

  while (cursor && !visited.has(cursor)) {
    if (cursor === locationId) return false;
    visited.add(cursor);
    cursor = map.get(cursor)?.parentId ?? null;
  }

  return true;
}

/**
 * Collects a location and all its non-deleted descendant IDs.
 */
export function collectSubtreeLocationIds(
  rootId: string,
  locations: LocationNode[]
): string[] {
  const active = locations.filter((l) => l.deletedAt === null);
  const childrenMap = new Map<string, string[]>();
  for (const loc of active) {
    if (loc.parentId) {
      const list = childrenMap.get(loc.parentId) ?? [];
      list.push(loc.id);
      childrenMap.set(loc.parentId, list);
    }
  }

  const result: string[] = [];
  const visited = new Set<string>();
  const queue = [rootId];

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    result.push(id);
    const children = childrenMap.get(id) ?? [];
    for (const childId of children) {
      queue.push(childId);
    }
  }

  return result;
}

/**
 * Builds a nested spatial tree enriched with direct/recursive item counts and paths.
 */
export function buildLocationTree(
  locations: LocationNode[],
  items: ItemRecord[]
): LocationTreeNode[] {
  const activeLocations = locations.filter((l) => l.deletedAt === null);
  const locationMap = buildLocationMap(activeLocations);

  const directCounts = new Map<string, number>();
  for (const item of items) {
    if (item.deletedAt === null && item.status !== 'consumed') {
      directCounts.set(item.locationId, (directCounts.get(item.locationId) ?? 0) + 1);
    }
  }

  const nodeMap = new Map<string, LocationTreeNode>();
  for (const loc of activeLocations) {
    const pathNames = getLocationPathNames(loc.id, locationMap);
    nodeMap.set(loc.id, {
      ...loc,
      children: [],
      directItemCount: directCounts.get(loc.id) ?? 0,
      totalItemCount: directCounts.get(loc.id) ?? 0,
      pathNames,
      pathString: pathNames.join(' › '),
    });
  }

  const roots: LocationTreeNode[] = [];
  for (const node of nodeMap.values()) {
    if (node.parentId && nodeMap.has(node.parentId)) {
      nodeMap.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortAndSum = (node: LocationTreeNode, seen: Set<string>): number => {
    if (seen.has(node.id)) return 0;
    seen.add(node.id);
    node.children.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh'));
    let total = node.directItemCount;
    for (const child of node.children) {
      total += sortAndSum(child, seen);
    }
    node.totalItemCount = total;
    return total;
  };

  roots.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh'));
  const seen = new Set<string>();
  for (const root of roots) {
    sortAndSum(root, seen);
  }

  return roots;
}

/**
 * Deterministically breaks any parent cycles introduced after concurrent offline merges.
 * Older-updated edge in a cycle is detached to root (`parentId = null`).
 */
export function repairLocationCycles(locations: LocationNode[]): {
  locations: LocationNode[];
  repairedCount: number;
} {
  const byId = new Map<string, LocationNode>(locations.map((l) => [l.id, { ...l }]));
  let repairedCount = 0;

  for (const node of byId.values()) {
    if (node.deletedAt !== null || node.parentId === null) continue;
    const chain: LocationNode[] = [];
    const indexInChain = new Map<string, number>();
    let cursor: LocationNode | undefined = node;

    while (cursor && cursor.deletedAt === null && cursor.parentId !== null) {
      if (indexInChain.has(cursor.id)) {
        const cycleStart = indexInChain.get(cursor.id)!;
        const cycleNodes = chain.slice(cycleStart);
        // Break the cycle at the node with the oldest updatedAt (tie-break by id).
        cycleNodes.sort((a, b) => a.updatedAt - b.updatedAt || a.id.localeCompare(b.id));
        const victim = cycleNodes[0];
        victim.parentId = null;
        victim.updatedAt = Math.max(victim.updatedAt + 1, Date.now());
        repairedCount += 1;
        break;
      }
      indexInChain.set(cursor.id, chain.length);
      chain.push(cursor);
      cursor = byId.get(cursor.parentId);
    }
  }

  return {
    locations: Array.from(byId.values()),
    repairedCount,
  };
}
