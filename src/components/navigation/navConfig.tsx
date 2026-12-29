import type { ComponentType } from "react";
import {
  BookOpen,
  Contact,
  HeartHandshake,
  Landmark,
  LayoutDashboard,
  ListTodo,
  MessagesSquare,
  NotebookPen,
  ShoppingCart,
  Sprout,
  UsersRound,
} from "lucide-react";
import type { FileRouteTypes } from "@/routeTree.gen";
import type { FarmPermissionFeature } from "@/api/types";
import {
  reorderWithinSlots,
  type FeatureVisibilityGroupsKey,
  type FeatureVisibilitySettings,
} from "@/lib/featureVisibility";

/** A route path that <Link to> accepts. */
export type NavPath = FileRouteTypes["to"];

type NavIcon = ComponentType<{ className?: string }>;

export interface NavSubItem {
  labelKey: string;
  to: NavPath;
  /** which section group this item belongs to (only used when the section has `groups`) */
  groupKey?: string;
  /** only render for wiki moderators */
  moderatorOnly?: boolean;
  /** item id in the section's feature visibility groups (same ids as the app); omit = always shown */
  visibilityItemId?: string;
}

export interface NavSection {
  id: string;
  labelKey: string;
  icon: NavIcon;
  /** where the primary rail item links to */
  to: NavPath;
  /** pathname prefixes that mean "the user is inside this section" */
  match: readonly string[];
  /** feature permission required to see this section */
  feature?: FarmPermissionFeature;
  /** section is only relevant once the user has a farm */
  requiresFarm?: boolean;
  /** only visible to farm owners */
  ownerOnly?: boolean;
  /** shows a "Beta" badge next to the label */
  beta?: boolean;
  /** home tile id in the feature visibility settings (same ids as the app); omit = always shown */
  homeTileId?: string;
  /** which feature visibility groups configure this section's groups and items */
  visibilityGroupsKey?: FeatureVisibilityGroupsKey;
  /** ordered subnav groups; omit for a flat list */
  groups?: readonly { key: string; labelKey: string }[];
  items: readonly NavSubItem[];
}

/** The livestock section icon — a cow, which lucide doesn't have. */
export function CowIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 640 640"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M96 288L96 480C96 497.7 110.3 512 128 512L160 512C177.7 512 192 497.7 192 480L192 391.8C201.9 398.4 212.6 403.8 224 407.9L224 432.1C224 440.9 231.2 448.1 240 448.1C248.8 448.1 256 440.9 256 432.1L256 415.2C261.3 415.8 266.6 416.1 272 416.1C277.4 416.1 282.7 415.8 288 415.2L288 432.1C288 440.9 295.2 448.1 304 448.1C312.8 448.1 320 440.9 320 432.1L320 407.9C331.4 403.9 342.1 398.5 352 391.8L352 480C352 497.7 366.3 512 384 512L416 512C433.7 512 448 497.7 448 480L448 320L480 352L480 401.5C480 411 482.8 420.2 488.1 428.1L530 491C538.8 504.1 553.5 512 569.3 512C591.8 512 611.2 496.1 615.6 474L635.9 372.4C638.5 359.4 635.6 345.9 627.9 335.1L624 329.6L624 248C624 234.7 613.3 224 600 224C586.7 224 576 234.7 576 248L576 262.4L523.1 188.3C496 150.5 452.4 128 405.9 128L144 128C77.7 128 24 181.7 24 248L24 302C9.4 313.8 0 331.8 0 352L0 369.6C0 377.6 6.4 384 14.4 384C46.2 384 72 358.2 72 326.4L72 248C72 223.7 84.1 202.2 102.5 189.1C98.3 199.9 96 211.7 96 224L96 288zM560 400C560 391.2 567.2 384 576 384C584.8 384 592 391.2 592 400C592 408.8 584.8 416 576 416C567.2 416 560 408.8 560 400zM166.6 230.6C162.4 226.4 160 220.6 160 214.6C160 202.1 170.1 192 182.6 192L361.3 192C373.8 192 383.9 202.1 383.9 214.6C383.9 220.6 381.5 226.4 377.3 230.6L353.9 254C332.2 275.8 302.7 288 272 288C241.3 288 211.8 275.8 190.1 254.1L166.7 230.7z" />
    </svg>
  );
}

export const SECTIONS: readonly NavSection[] = [
  {
    id: "overview",
    labelKey: "nav.dashboard",
    icon: LayoutDashboard,
    to: "/dashboard",
    match: ["/dashboard"],
    items: [],
  },
  {
    id: "treffpunkt",
    labelKey: "nav.treffpunkt",
    icon: MessagesSquare,
    to: "/treffpunkt",
    match: ["/treffpunkt"],
    items: [],
  },
  {
    id: "tasks",
    labelKey: "nav.tasks",
    icon: ListTodo,
    to: "/tasks",
    match: ["/tasks"],
    feature: "tasks",
    homeTileId: "tasks",
    requiresFarm: true,
    items: [],
  },
  {
    id: "animals",
    labelKey: "nav.groups.livestock",
    icon: CowIcon,
    to: "/animals",
    match: ["/animals", "/drugs", "/treatments", "/parasite-checks"],
    feature: "animals",
    homeTileId: "animalHusbandry",
    visibilityGroupsKey: "animalsGroups",
    requiresFarm: true,
    groups: [
      { key: "animals", labelKey: "nav.animalGroups.registry" },
      { key: "health", labelKey: "nav.animalGroups.health" },
      { key: "tools", labelKey: "nav.animalsExport" },
    ],
    items: [
      { labelKey: "nav.animals", to: "/animals", groupKey: "animals", visibilityItemId: "animals" },
      { labelKey: "nav.earTags", to: "/animals/ear-tags", groupKey: "animals", visibilityItemId: "earTags" },
      { labelKey: "nav.herds", to: "/animals/herds", groupKey: "animals", visibilityItemId: "herds" },
      { labelKey: "nav.turnoutJournal", to: "/animals/turnout-journal", groupKey: "animals", visibilityItemId: "outdoorJournal" },
      { labelKey: "breeding.calendarTitle", to: "/animals/breeding-calendar", groupKey: "animals", visibilityItemId: "breedingCalendar" },
      { labelKey: "nav.tvdImport", to: "/animals/import", groupKey: "animals", visibilityItemId: "tvdImport" },
      { labelKey: "treatments.title", to: "/animals/treatments-journal", groupKey: "health", visibilityItemId: "treatments" },
      { labelKey: "nav.drugs", to: "/drugs", groupKey: "health", visibilityItemId: "drugs" },
      { labelKey: "parasiteChecks.title", to: "/animals/parasite-checks", groupKey: "health", visibilityItemId: "parasiteChecks" },
      { labelKey: "nav.animalsExport", to: "/animals/export", groupKey: "tools", visibilityItemId: "export" },
    ],
  },
  {
    id: "field",
    labelKey: "nav.groups.fieldCalendar",
    icon: Sprout,
    to: "/field-calendar/plots",
    match: ["/field-calendar"],
    feature: "field_calendar",
    homeTileId: "fieldCalendar",
    visibilityGroupsKey: "fieldCalendarGroups",
    requiresFarm: true,
    groups: [
      { key: "areas", labelKey: "nav.fieldGroups.areas" },
      { key: "crops", labelKey: "nav.fieldGroups.crops" },
      { key: "measures", labelKey: "nav.fieldGroups.measures" },
      { key: "resources", labelKey: "nav.fieldGroups.inputs" },
      { key: "tools", labelKey: "nav.fieldGroups.analysis" },
    ],
    items: [
      { labelKey: "nav.map", to: "/field-calendar/plots", groupKey: "areas" },
      { labelKey: "nav.crops", to: "/field-calendar/crops", groupKey: "crops", visibilityItemId: "crops" },
      { labelKey: "nav.cropFamilies", to: "/field-calendar/crop-families", groupKey: "crops", visibilityItemId: "cropFamilies" },
      { labelKey: "nav.cropRotations", to: "/field-calendar/crop-rotations", groupKey: "crops", visibilityItemId: "cropRotations" },
      { labelKey: "nav.sowings", to: "/field-calendar/sowings", groupKey: "measures", visibilityItemId: "sowings" },
      { labelKey: "nav.tillages", to: "/field-calendar/tillages", groupKey: "measures", visibilityItemId: "tillages" },
      { labelKey: "nav.fertilizerApplications", to: "/field-calendar/fertilizer-applications", groupKey: "measures", visibilityItemId: "fertilizerApplications" },
      { labelKey: "nav.cropProtectionApplications", to: "/field-calendar/crop-protection-applications", groupKey: "measures", visibilityItemId: "cropProtectionApplications" },
      { labelKey: "nav.harvests", to: "/field-calendar/harvests", groupKey: "measures", visibilityItemId: "harvests" },
      { labelKey: "nav.seeds", to: "/field-calendar/seeds", groupKey: "resources", visibilityItemId: "seeds" },
      { labelKey: "nav.fertilizers", to: "/field-calendar/fertilizers", groupKey: "resources", visibilityItemId: "fertilizers" },
      { labelKey: "nav.cropProtectionProducts", to: "/field-calendar/crop-protection-products", groupKey: "resources", visibilityItemId: "cropProtectionProducts" },
      { labelKey: "nav.fieldCalendarExport", to: "/field-calendar/export", groupKey: "tools", visibilityItemId: "export" },
    ],
  },
  {
    id: "directPayments",
    labelKey: "nav.directPayments",
    icon: Landmark,
    to: "/direct-payments",
    match: ["/direct-payments"],
    beta: true,
    items: [
      { labelKey: "directPayments.tabs.map", to: "/direct-payments" },
      { labelKey: "directPayments.tabs.table", to: "/direct-payments/parcels" },
      { labelKey: "directPayments.tabs.animals", to: "/direct-payments/animals" },
      { labelKey: "directPayments.tabs.payments", to: "/direct-payments/payments" },
      { labelKey: "directPayments.tabs.control", to: "/direct-payments/check" },
    ],
  },
  {
    id: "contacts",
    labelKey: "nav.contacts",
    icon: Contact,
    to: "/contacts",
    match: ["/contacts"],
    feature: "commerce",
    requiresFarm: true,
    items: [],
  },
  {
    id: "sales",
    labelKey: "nav.groups.sales",
    icon: ShoppingCart,
    to: "/orders",
    match: ["/orders", "/products"],
    feature: "commerce",
    requiresFarm: true,
    items: [
      { labelKey: "nav.orders", to: "/orders" },
      { labelKey: "nav.products", to: "/products" },
      { labelKey: "nav.invoiceSettings", to: "/orders/invoice-settings" },
    ],
  },
  {
    id: "sponsor",
    labelKey: "nav.groups.sponsorships",
    icon: HeartHandshake,
    to: "/sponsorships",
    match: ["/sponsorships"],
    feature: "commerce",
    requiresFarm: true,
    items: [
      { labelKey: "nav.sponsorships", to: "/sponsorships" },
      { labelKey: "nav.sponsorshipPrograms", to: "/sponsorships/programs" },
    ],
  },
  {
    id: "journal",
    labelKey: "nav.journal",
    icon: NotebookPen,
    to: "/journal",
    match: ["/journal"],
    homeTileId: "journal",
    requiresFarm: true,
    items: [],
  },
  {
    id: "wiki",
    labelKey: "nav.groups.wiki",
    icon: BookOpen,
    to: "/wiki",
    match: ["/wiki"],
    homeTileId: "wiki",
    requiresFarm: true,
    items: [
      { labelKey: "nav.wiki", to: "/wiki" },
      { labelKey: "nav.wikiMySubmissions", to: "/wiki/my-submissions" },
      { labelKey: "nav.wikiAdmin", to: "/wiki/admin", moderatorOnly: true },
    ],
  },
  {
    id: "verein",
    labelKey: "nav.groups.verein",
    icon: UsersRound,
    to: "/membership",
    match: ["/membership"],
    items: [
      { labelKey: "nav.membership", to: "/membership" },
      // also a top-level section; kept here for users used to finding it under Verein
      { labelKey: "nav.treffpunkt", to: "/treffpunkt" },
    ],
  },
];

/** The section whose `match` prefixes contain the given pathname, if any. */
export function findActiveSection(pathname: string): NavSection | undefined {
  return SECTIONS.find((section) =>
    section.match.some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/")),
  );
}

/**
 * Applies the browser's feature visibility settings: hides sections/groups/items that are
 * switched off and reorders the configurable sections and groups. Sections and groups without
 * a config id keep their place. Routes stay reachable, this only affects navigation.
 */
export function applyFeatureVisibility(
  sections: readonly NavSection[],
  settings: FeatureVisibilitySettings,
): NavSection[] {
  const hiddenHomeTileIds = new Set(
    settings.homeTiles.filter((tile) => !tile.visible).map((tile) => tile.id),
  );
  const orderedSections = reorderWithinSlots(
    sections,
    (section) => section.homeTileId,
    settings.homeTiles.map((tile) => tile.id),
  );

  return orderedSections
    .filter((section) => !section.homeTileId || !hiddenHomeTileIds.has(section.homeTileId))
    .map((section) => applySectionVisibility(section, settings));
}

/** Hides and reorders the groups and items of one section; keeps the section itself even if its area is hidden. */
export function applySectionVisibility(
  section: NavSection,
  settings: FeatureVisibilitySettings,
): NavSection {
  if (!section.visibilityGroupsKey) return section;
  const groupConfigs = settings[section.visibilityGroupsKey];
  const hiddenGroupIds = new Set(
    groupConfigs.filter((group) => !group.visible).map((group) => group.groupId),
  );
  // Items of a hidden group count as hidden too
  const hiddenItemIds = new Set(
    groupConfigs.flatMap((group) =>
      group.items
        .filter((item) => !group.visible || !item.visible)
        .map((item) => item.itemId),
    ),
  );
  // Groups without a config (e.g. the field map) stay where they are
  const configuredGroupIds = groupConfigs.map((group) => group.groupId);
  const groups = reorderWithinSlots(
    section.groups ?? [],
    (group) => (configuredGroupIds.includes(group.key) ? group.key : undefined),
    configuredGroupIds,
  ).filter((group) => !hiddenGroupIds.has(group.key));
  const items = section.items.filter(
    (item) => !item.visibilityItemId || !hiddenItemIds.has(item.visibilityItemId),
  );
  // The rail link points at the first visible page when its default page is hidden
  const firstVisibleItem = groups
    .flatMap((group) => items.filter((item) => item.groupKey === group.key))
    .at(0);
  const sectionTargetVisible = items.some((item) => item.to === section.to);
  const to = sectionTargetVisible || !firstVisibleItem ? section.to : firstVisibleItem.to;
  return { ...section, groups, items, to };
}
