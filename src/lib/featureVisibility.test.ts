import { describe, expect, test } from "vitest";
import {
  DEFAULT_FEATURE_VISIBILITY,
  mergeGroups,
  mergeHomeTiles,
  moveEntry,
  parseStoredFeatureVisibility,
  reorderWithinSlots,
  type FeatureVisibilitySettings,
} from "./featureVisibility";
import {
  SECTIONS,
  applyFeatureVisibility,
  applySectionVisibility,
} from "@/components/navigation/navConfig";

describe("mergeHomeTiles", () => {
  test("keeps stored order and visibility, drops unknown and duplicate ids, appends new defaults", () => {
    const merged = mergeHomeTiles(
      [
        { id: "wiki", visible: false },
        { id: "plots", visible: true },
        { id: "tasks", visible: true },
        { id: "wiki", visible: true },
      ],
      [
        { id: "tasks", visible: true },
        { id: "journal", visible: true },
        { id: "wiki", visible: true },
      ],
    );
    expect(merged).toEqual([
      { id: "wiki", visible: false },
      { id: "tasks", visible: true },
      { id: "journal", visible: true },
    ]);
  });
});

describe("mergeGroups", () => {
  test("keeps stored group order, inserts new items after their default predecessor and appends new groups", () => {
    const merged = mergeGroups(
      [
        {
          groupId: "health",
          visible: false,
          items: [
            { itemId: "parasiteChecks", visible: false },
            { itemId: "treatments", visible: true },
          ],
        },
        { groupId: "removedGroup", visible: true, items: [] },
        {
          groupId: "animals",
          visible: true,
          items: [
            { itemId: "animals", visible: true },
            { itemId: "removedItem", visible: true },
          ],
        },
      ],
      [
        {
          groupId: "animals",
          visible: true,
          items: [
            { itemId: "animals", visible: true },
            { itemId: "earTags", visible: true },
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
        { groupId: "tools", visible: true, items: [{ itemId: "export", visible: true }] },
      ],
    );
    expect(merged).toEqual([
      {
        groupId: "health",
        visible: false,
        items: [
          { itemId: "parasiteChecks", visible: false },
          { itemId: "treatments", visible: true },
          { itemId: "drugs", visible: true },
        ],
      },
      {
        groupId: "animals",
        visible: true,
        items: [
          { itemId: "animals", visible: true },
          { itemId: "earTags", visible: true },
        ],
      },
      { groupId: "tools", visible: true, items: [{ itemId: "export", visible: true }] },
    ]);
  });
});

describe("parseStoredFeatureVisibility", () => {
  test("falls back to defaults for missing or broken values", () => {
    expect(parseStoredFeatureVisibility(null)).toEqual(DEFAULT_FEATURE_VISIBILITY);
    expect(parseStoredFeatureVisibility("not json")).toEqual(DEFAULT_FEATURE_VISIBILITY);
    expect(parseStoredFeatureVisibility("42")).toEqual(DEFAULT_FEATURE_VISIBILITY);
  });

  test("a broken part only resets that part", () => {
    const parsed = parseStoredFeatureVisibility(
      JSON.stringify({ homeTiles: [{ id: "wiki", visible: false }], animalsGroups: "broken" }),
    );
    expect(parsed.homeTiles[0]).toEqual({ id: "wiki", visible: false });
    expect(parsed.homeTiles).toHaveLength(DEFAULT_FEATURE_VISIBILITY.homeTiles.length);
    expect(parsed.animalsGroups).toEqual(DEFAULT_FEATURE_VISIBILITY.animalsGroups);
  });
});

describe("moveEntry", () => {
  test("moves up and down, ignores moves past the ends", () => {
    expect(moveEntry(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveEntry(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveEntry(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveEntry(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });
});

describe("reorderWithinSlots", () => {
  test("only swaps configurable entries among their own slots", () => {
    const entries = [
      { name: "fixed1" },
      { name: "a", configId: "a" },
      { name: "fixed2" },
      { name: "b", configId: "b" },
    ];
    const reordered = reorderWithinSlots(entries, (entry) => entry.configId, ["b", "a"]);
    expect(reordered.map((entry) => entry.name)).toEqual(["fixed1", "b", "fixed2", "a"]);
  });
});

describe("applyFeatureVisibility", () => {
  test("defaults leave the navigation unchanged", () => {
    expect(applyFeatureVisibility(SECTIONS, DEFAULT_FEATURE_VISIBILITY)).toEqual(SECTIONS);
  });

  test("hides areas, groups and items and reorders areas and groups", () => {
    const settings: FeatureVisibilitySettings = {
      homeTiles: [
        { id: "wiki", visible: true },
        { id: "tasks", visible: false },
        { id: "animalHusbandry", visible: true },
        { id: "fieldCalendar", visible: true },
        { id: "journal", visible: true },
      ],
      animalsGroups: DEFAULT_FEATURE_VISIBILITY.animalsGroups.map((group) =>
        group.groupId === "animals"
          ? {
              ...group,
              items: group.items.map((item) =>
                item.itemId === "animals" ? { ...item, visible: false } : item,
              ),
            }
          : group.groupId === "health"
            ? {
                ...group,
                items: group.items.map((item) =>
                  item.itemId === "treatments" ? { ...item, visible: false } : item,
                ),
              }
            : group,
      ),
      fieldCalendarGroups: [
        ...DEFAULT_FEATURE_VISIBILITY.fieldCalendarGroups
          .filter((group) => group.groupId === "tools")
          .map((group) => ({ ...group, visible: false })),
        ...DEFAULT_FEATURE_VISIBILITY.fieldCalendarGroups.filter(
          (group) => group.groupId !== "tools",
        ),
      ],
    };
    const sections = applyFeatureVisibility(SECTIONS, settings);
    const sectionIds = sections.map((section) => section.id);

    expect(sectionIds).not.toContain("tasks");
    // wiki takes the first configurable slot (where tasks was), fixed sections stay put
    expect(sectionIds.slice(0, 4)).toEqual(["overview", "treffpunkt", "wiki", "animals"]);
    expect(sectionIds.at(-1)).toBe("verein");

    const animalsSection = sections.find((section) => section.id === "animals");
    const animalItemIds = animalsSection?.items.map((item) => item.visibilityItemId);
    expect(animalItemIds).not.toContain("animals");
    expect(animalItemIds).not.toContain("treatments");
    expect(animalItemIds).toContain("drugs");
    // the rail link moves to the first visible page when the default one is hidden
    expect(animalsSection?.to).toBe("/animals/ear-tags");

    const fieldSection = sections.find((section) => section.id === "field");
    // the unconfigured map group keeps its slot, the hidden tools group is gone
    expect(fieldSection?.groups?.map((group) => group.key)).toEqual([
      "areas",
      "crops",
      "measures",
      "resources",
    ]);
    expect(fieldSection?.items.map((item) => item.to)).not.toContain("/field-calendar/export");
    expect(fieldSection?.to).toBe("/field-calendar/plots");
  });
});

describe("applySectionVisibility", () => {
  test("filters groups and items of a section whose area is hidden (direct links)", () => {
    const settings: FeatureVisibilitySettings = {
      ...DEFAULT_FEATURE_VISIBILITY,
      homeTiles: DEFAULT_FEATURE_VISIBILITY.homeTiles.map((tile) =>
        tile.id === "animalHusbandry" ? { ...tile, visible: false } : tile,
      ),
      animalsGroups: DEFAULT_FEATURE_VISIBILITY.animalsGroups.map((group) =>
        group.groupId === "health" ? { ...group, visible: false } : group,
      ),
    };
    const animalsSection = SECTIONS.find((section) => section.id === "animals");
    expect(animalsSection).toBeDefined();
    if (!animalsSection) return;

    const section = applySectionVisibility(animalsSection, settings);
    expect(section.groups?.map((group) => group.key)).not.toContain("health");
    expect(section.items.map((item) => item.visibilityItemId)).not.toContain("treatments");
  });
});
