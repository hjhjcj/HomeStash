import { repairLocationCycles } from '@/db/tree';
import type { DeviceSyncEnvelope, ItemRecord, LocationNode } from '@/types/models';

export interface MergeResult {
  locations: LocationNode[];
  items: ItemRecord[];
  pulledLocations: number;
  pulledItems: number;
  repairedCycles: number;
}

function isNewerRecord(
  candidate: { updatedAt: number; updatedBy: string },
  existing: { updatedAt: number; updatedBy: string }
): boolean {
  if (candidate.updatedAt !== existing.updatedAt) {
    return candidate.updatedAt > existing.updatedAt;
  }
  return candidate.updatedBy.localeCompare(existing.updatedBy) > 0;
}

/**
 * Deterministically merges remote device sync envelopes into local state
 * using record-level LWW (timestamp + deviceId tie-breaker) and soft-delete tombstones,
 * then repairs any spatial parent cycles caused by concurrent offline moves.
 */
export function mergeDeviceEnvelopes(
  localLocations: LocationNode[],
  localItems: ItemRecord[],
  remoteEnvelopes: DeviceSyncEnvelope[]
): MergeResult {
  const locationMap = new Map<string, LocationNode>(
    localLocations.map((loc) => [loc.id, { ...loc }])
  );
  const itemMap = new Map<string, ItemRecord>(
    localItems.map((item) => [item.id, { ...item, aliases: [...item.aliases] }])
  );

  let pulledLocations = 0;
  let pulledItems = 0;

  for (const envelope of remoteEnvelopes) {
    for (const remoteLoc of envelope.locations) {
      const existing = locationMap.get(remoteLoc.id);
      if (!existing || isNewerRecord(remoteLoc, existing)) {
        locationMap.set(remoteLoc.id, { ...remoteLoc });
        pulledLocations += 1;
      }
    }

    for (const remoteItem of envelope.items) {
      const existing = itemMap.get(remoteItem.id);
      if (!existing || isNewerRecord(remoteItem, existing)) {
        itemMap.set(remoteItem.id, {
          ...remoteItem,
          aliases: [...remoteItem.aliases],
        });
        pulledItems += 1;
      }
    }
  }

  const repaired = repairLocationCycles(Array.from(locationMap.values()));

  return {
    locations: repaired.locations,
    items: Array.from(itemMap.values()),
    pulledLocations,
    pulledItems,
    repairedCycles: repaired.repairedCount,
  };
}
