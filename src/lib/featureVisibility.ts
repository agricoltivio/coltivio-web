import { z } from "zod";

// Same structure and ids as the mobile app's local settings (homeTiles, animalsGroups,
// fieldCalendarGroups), so both stay recognisable. Only areas/items that exist in the web
// are listed. Stored per browser in localStorage, not shared with the app or other browsers.

export type FeatureVisibilityItemConfig = {
  itemId: string;
  visible: boolean;
};

export type FeatureVisibilityGroupConfig = {
  groupId: string;
  visible: boolean;
  items: FeatureVisibilityItemConfig[];
};

export type HomeTileConfig = {
  id: string;
  visible: boolean;
};

export type FeatureVisibilitySettings = {
  homeTiles: HomeTileConfig[];
  animalsGroups: FeatureVisibilityGroupConfig[];
  fieldCalendarGroups: FeatureVisibilityGroupConfig[];
};

export type FeatureVisibilityGroupsKey = "animalsGroups" | "fieldCalendarGroups";

// Default order follows the web's sidebar / sub-navigation order
export const DEFAULT_FEATURE_VISIBILITY: FeatureVisibilitySettings = {
  homeTiles: [
    { id: "tasks", visible: true },
    { id: "animalHusbandry", visible: true },
    { id: "fieldCalendar", visible: true },
    { id: "journal", visible: true },
    { id: "wiki", visible: true },
  ],
  animalsGroups: [
    {
      groupId: "animals",
      visible: true,
      items: [
        { itemId: "animals", visible: true },
        { itemId: "earTags", visible: true },
        { itemId: "herds", visible: true },
        { itemId: "outdoorJournal", visible: true },
        { itemId: "breedingCalendar", visible: true },
        { itemId: "tvdImport", visible: true },
      ],
    },
    {
      groupId: "health",
      visible: true,
      items: [
        { itemId: "treatments", visible: true },
        { itemId: "drugs", visible: true },
        { itemId: "parasiteChecks", visible: true },
      ],
    },
    {
      groupId: "tools",
      visible: true,
      items: [{ itemId: "export", visible: true }],
    },
  ],
  fieldCalendarGroups: [
    {
      groupId: "crops",
      visible: true,
      items: [
        { itemId: "crops", visible: true },
        { itemId: "cropFamilies", visible: true },
        { itemId: "cropRotations", visible: true },
      ],
    },
    {
      groupId: "measures",
      visible: true,
      items: [
        { itemId: "sowings", visible: true },
        { itemId: "tillages", visible: true },
        { itemId: "fertilizerApplications", visible: true },
        { itemId: "cropProtectionApplications", visible: true },
        { itemId: "harvests", visible: true },
      ],
    },
    {
      groupId: "resources",
      visible: true,
      items: [
        { itemId: "seeds", visible: true },
        { itemId: "fertilizers", visible: true },
        { itemId: "cropProtectionProducts", visible: true },
      ],
    },
    {
      groupId: "tools",
      visible: true,
      items: [{ itemId: "export", visible: true }],
    },
  ],
};

export const FEATURE_VISIBILITY_STORAGE_KEY = "featureVisibility";

const storedItemSchema = z.object({ itemId: z.string(), visible: z.boolean() });
const storedGroupSchema = z.object({
  groupId: z.string(),
  visible: z.boolean(),
  items: z.array(storedItemSchema),
});
const storedHomeTileSchema = z.object({ id: z.string(), visible: z.boolean() });
// Every part optional and parsed on its own, so one broken part doesn't reset the others
const storedSettingsSchema = z.object({
  homeTiles: z.array(storedHomeTileSchema).optional().catch(undefined),
  animalsGroups: z.array(storedGroupSchema).optional().catch(undefined),
  fieldCalendarGroups: z.array(storedGroupSchema).optional().catch(undefined),
});

// Keeps the stored order and visibility, drops ids the web doesn't know (anymore) and
// appends new defaults that aren't stored yet
export function mergeHomeTiles(
  storedTiles: HomeTileConfig[],
  defaultTiles: HomeTileConfig[],
): HomeTileConfig[] {
  const defaultTileIds = new Set(defaultTiles.map((tile) => tile.id));
  const seenTileIds = new Set<string>();
  const knownStoredTiles = storedTiles.filter((tile) => {
    if (!defaultTileIds.has(tile.id) || seenTileIds.has(tile.id)) return false;
    seenTileIds.add(tile.id);
    return true;
  });
  const newTiles = defaultTiles.filter((tile) => !seenTileIds.has(tile.id));
  return [...knownStoredTiles, ...newTiles];
}

// Like the app: keeps the stored group order and visibility, inserts new default items after
// the item that precedes them in the defaults and appends entirely new groups. Unlike the app,
// unknown groups/items are dropped since the web only lists what it has.
export function mergeGroups(
  storedGroups: FeatureVisibilityGroupConfig[],
  defaultGroups: FeatureVisibilityGroupConfig[],
): FeatureVisibilityGroupConfig[] {
  const defaultGroupsById = new Map(defaultGroups.map((group) => [group.groupId, group]));
  const seenGroupIds = new Set<string>();
  const mergedGroups: FeatureVisibilityGroupConfig[] = [];

  for (const storedGroup of storedGroups) {
    const defaultGroup = defaultGroupsById.get(storedGroup.groupId);
    if (!defaultGroup || seenGroupIds.has(storedGroup.groupId)) continue;
    seenGroupIds.add(storedGroup.groupId);

    const defaultItemIds = new Set(defaultGroup.items.map((item) => item.itemId));
    const seenItemIds = new Set<string>();
    const items = storedGroup.items.filter((item) => {
      if (!defaultItemIds.has(item.itemId) || seenItemIds.has(item.itemId)) return false;
      seenItemIds.add(item.itemId);
      return true;
    });
    defaultGroup.items.forEach((defaultItem, defaultIndex) => {
      if (seenItemIds.has(defaultItem.itemId)) return;
      const precedingItemIds = defaultGroup.items
        .slice(0, defaultIndex)
        .map((item) => item.itemId);
      let insertAfterIndex = -1;
      items.forEach((item, itemIndex) => {
        if (precedingItemIds.includes(item.itemId)) insertAfterIndex = itemIndex;
      });
      items.splice(insertAfterIndex + 1, 0, { ...defaultItem });
    });
    mergedGroups.push({ groupId: storedGroup.groupId, visible: storedGroup.visible, items });
  }

  const newGroups = defaultGroups.filter((group) => !seenGroupIds.has(group.groupId));
  return [...mergedGroups, ...newGroups];
}

export function parseStoredFeatureVisibility(rawValue: string | null): FeatureVisibilitySettings {
  if (!rawValue) return DEFAULT_FEATURE_VISIBILITY;
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawValue);
  } catch {
    return DEFAULT_FEATURE_VISIBILITY;
  }
  const parseResult = storedSettingsSchema.safeParse(parsedJson);
  if (!parseResult.success) return DEFAULT_FEATURE_VISIBILITY;
  const storedSettings = parseResult.data;
  return {
    homeTiles: mergeHomeTiles(
      storedSettings.homeTiles ?? [],
      DEFAULT_FEATURE_VISIBILITY.homeTiles,
    ),
    animalsGroups: mergeGroups(
      storedSettings.animalsGroups ?? [],
      DEFAULT_FEATURE_VISIBILITY.animalsGroups,
    ),
    fieldCalendarGroups: mergeGroups(
      storedSettings.fieldCalendarGroups ?? [],
      DEFAULT_FEATURE_VISIBILITY.fieldCalendarGroups,
    ),
  };
}

/** Moves the entry at `index` one step up (-1) or down (+1); out-of-range moves are no-ops. */
export function moveEntry<T>(entries: readonly T[], index: number, direction: -1 | 1): T[] {
  const targetIndex = index + direction;
  if (index < 0 || index >= entries.length || targetIndex < 0 || targetIndex >= entries.length) {
    return [...entries];
  }
  const reordered = [...entries];
  const [movedEntry] = reordered.splice(index, 1);
  reordered.splice(targetIndex, 0, movedEntry);
  return reordered;
}

/**
 * Reorders the configurable entries of `entries` by `orderedIds`, keeping every other
 * entry in its place: the configurable ones swap among the slots they already occupy.
 * E.g. reordering animals/field in the sidebar doesn't move Dashboard or Treffpunkt.
 */
export function reorderWithinSlots<T>(
  entries: readonly T[],
  getConfigId: (entry: T) => string | undefined,
  orderedIds: readonly string[],
): T[] {
  const configurableEntries = entries.filter((entry) => {
    const configId = getConfigId(entry);
    return configId !== undefined && orderedIds.includes(configId);
  });
  const sortedConfigurableEntries = [...configurableEntries].sort((entryA, entryB) => {
    const configIdA = getConfigId(entryA) ?? "";
    const configIdB = getConfigId(entryB) ?? "";
    return orderedIds.indexOf(configIdA) - orderedIds.indexOf(configIdB);
  });
  let nextSortedIndex = 0;
  return entries.map((entry) => {
    const configId = getConfigId(entry);
    if (configId === undefined || !orderedIds.includes(configId)) return entry;
    const sortedEntry = sortedConfigurableEntries[nextSortedIndex];
    nextSortedIndex += 1;
    return sortedEntry;
  });
}
