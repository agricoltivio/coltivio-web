import type { components } from "./schema";

// Animal types
export type Animal =
  components["schemas"]["GetV1AnimalsPositiveResponse"]["data"]["result"][number];

export type AnimalType = Animal["type"];
export type AnimalSex = Animal["sex"];
export type DeathReason = NonNullable<Animal["deathReason"]>;

// Animals of other farms, only referenced as mother, father or sire
export type ExternalAnimal =
  components["schemas"]["GetV1AnimalsExternalPositiveResponse"]["data"]["result"][number];

export type AnimalDetail =
  components["schemas"]["GetV1AnimalsByIdAnimalIdPositiveResponse"]["data"];

export const ANIMAL_TYPES: AnimalType[] = [
  "goat",
  "sheep",
  "cow",
  "horse",
  "donkey",
  "pig",
  "deer",
];

export const ANIMAL_SEX_OPTIONS: AnimalSex[] = ["male", "female"];

export const DEATH_REASONS: DeathReason[] = ["died", "slaughtered"];

// Ear tag types
export type EarTag =
  components["schemas"]["GetV1EarTagsPositiveResponse"]["data"]["result"][number];

export type AvailableEarTag =
  components["schemas"]["GetV1EarTagsAvailablePositiveResponse"]["data"]["result"][number];

// Contact types
export type Contact =
  components["schemas"]["GetV1ContactsPositiveResponse"]["data"]["result"][number];

export type PreferredCommunication = NonNullable<
  Contact["preferredCommunication"]
>;

export const PREFERRED_COMMUNICATION_OPTIONS: PreferredCommunication[] = [
  "email",
  "phone",
  "whatsapp",
];

// Sponsorship types
export type Sponsorship =
  components["schemas"]["GetV1SponsorshipsPositiveResponse"]["data"]["result"][number];

export type SponsorshipDetail =
  components["schemas"]["GetV1SponsorshipsByIdSponsorshipIdPositiveResponse"]["data"];

export type SponsorshipProgram =
  components["schemas"]["GetV1SponsorshipProgramsPositiveResponse"]["data"]["result"][number];

// Payment types — all payments are now scoped to their parent (order or sponsorship)
export type ScopedPayment =
  components["schemas"]["GetV1OrdersByIdOrderIdPaymentsByIdPaymentIdPositiveResponse"]["data"];

export type PaymentMethod = ScopedPayment["method"];

export const PAYMENT_METHODS: PaymentMethod[] = [
  "cash",
  "bank_transfer",
  "twint",
  "card",
  "other",
];

// Product types
export type Product =
  components["schemas"]["GetV1ProductsPositiveResponse"]["data"]["result"][number];

export type ProductCategory = Product["category"];
export type ProductUnit = Product["unit"];

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  "meat",
  "vegetables",
  "dairy",
  "eggs",
  "other",
];

export const PRODUCT_UNITS: ProductUnit[] = [
  "kg",
  "g",
  "piece",
  "bunch",
  "liter",
];

// Order types
export type Order =
  components["schemas"]["GetV1OrdersPositiveResponse"]["data"]["result"][number];

export type OrderDetail =
  components["schemas"]["GetV1OrdersByIdOrderIdPositiveResponse"]["data"];

export type OrderStatus = Order["status"];

export const ORDER_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "fulfilled",
  "cancelled",
];

// Drug types
export type Drug =
  components["schemas"]["GetV1DrugsPositiveResponse"]["data"]["result"][number];

export type DrugTreatment = Drug["drugTreatment"][number];

// Treatment types
export type Treatment =
  components["schemas"]["GetV1TreatmentsPositiveResponse"]["data"]["result"][number];

export type TreatmentDetail =
  components["schemas"]["GetV1TreatmentsByIdTreatmentIdPositiveResponse"]["data"];

// Field calendar types
export type Plot =
  components["schemas"]["GetV1PlotsPositiveResponse"]["data"]["result"][number];

export type PlotDetail =
  components["schemas"]["GetV1PlotsByIdPlotIdPositiveResponse"]["data"];

export type CropRotation =
  components["schemas"]["GetV1CropRotationsPositiveResponse"]["data"]["result"][number];

export type Tillage =
  components["schemas"]["GetV1TillagesPositiveResponse"]["data"]["result"][number];

export type Harvest =
  components["schemas"]["GetV1HarvestsPositiveResponse"]["data"]["result"][number];

export type FertilizerApplication =
  components["schemas"]["GetV1FertilizerApplicationsPositiveResponse"]["data"]["result"][number];

export type CropProtectionApplication =
  components["schemas"]["GetV1CropProtectionApplicationsPositiveResponse"]["data"]["result"][number];

export type HarvestPreset =
  components["schemas"]["GetV1HarvestsPresetsPositiveResponse"]["data"]["result"][number];

export type FertilizerApplicationPreset =
  components["schemas"]["GetV1FertilizerApplicationsPresetsPositiveResponse"]["data"]["result"][number];

export type CropProtectionApplicationPreset =
  components["schemas"]["GetV1CropProtectionApplicationsPresetsPositiveResponse"]["data"]["result"][number];

export type Crop =
  components["schemas"]["GetV1CropsPositiveResponse"]["data"]["result"][number];

export type CropCategory = Crop["category"];

export const CROP_CATEGORIES: CropCategory[] = [
  "grass",
  "grain",
  "vegetable",
  "fruit",
  "other",
];

export type CropFamily =
  components["schemas"]["GetV1CropsFamiliesPositiveResponse"]["data"]["result"][number];

export type Fertilizer =
  components["schemas"]["GetV1FertilizersPositiveResponse"]["data"]["result"][number];

export type FertilizerType = Fertilizer["type"];
export type FertilizerUnit = Fertilizer["unit"];

export const FERTILIZER_TYPES: FertilizerType[] = ["mineral", "organic"];
export const FERTILIZER_UNITS: FertilizerUnit[] = ["l", "kg", "dt", "t", "m3"];

// Fertilizer units are shown as stored, except cubic metres
export function formatFertilizerUnit(unit: string): string {
  return unit === "m3" ? "m³" : unit;
}

export type CropProtectionProduct =
  components["schemas"]["GetV1CropProtectionProductsPositiveResponse"]["data"]["result"][number];

export type CropProtectionProductUnit = CropProtectionProduct["unit"];

export const CROP_PROTECTION_PRODUCT_UNITS: CropProtectionProductUnit[] = [
  "ml",
  "l",
  "g",
  "kg",
];

export type TillageAction = Tillage["action"];

export const TILLAGE_ACTIONS: TillageAction[] = [
  "plowing",
  "tilling",
  "harrowing",
  "rolling",
  "rotavating",
  "weed_harrowing",
  "hoeing",
  "flame_weeding",
  "custom",
];

// Herd types
export type Herd =
  components["schemas"]["GetV1AnimalsHerdsPositiveResponse"]["data"]["result"][number];

// Outdoor Journal types
export type OutdoorJournalData =
  components["schemas"]["GetV1AnimalsOutdoorJournalPositiveResponse"]["data"];
export type OutdoorJournalMeadowEntry = NonNullable<
  OutdoorJournalData["meadowEntries"]
>[number];
export type OutdoorSchedule = Herd["outdoorSchedules"][number];
export type OutdoorScheduleInput =
  components["schemas"]["PostV1AnimalsHerdsByIdHerdIdOutdoorSchedulesRequestBody"];
// A date range in which the herd did something else than its schedules say; takes precedence
// over the schedules on those days (e.g. stable for two days)
export type OutdoorScheduleOverride = NonNullable<
  Herd["outdoorScheduleOverrides"]
>[number];
export type OutdoorScheduleOverrideInput =
  components["schemas"]["PostV1AnimalsHerdsByIdHerdIdOutdoorScheduleOverridesRequestBody"];

// Meadow types
export type Meadow =
  components["schemas"]["GetV1MeadowsPositiveResponse"]["data"]["result"][number];
export type MeadowUsageEntry =
  components["schemas"]["GetV1MeadowsByIdMeadowIdUsagePositiveResponse"]["data"]["result"][number];

// Animal Journal types
export type AnimalJournalEntry =
  components["schemas"]["GetV1AnimalsByIdAnimalIdJournalPositiveResponse"]["data"]["entries"][number];

// Plot Journal types
export type PlotJournalEntry =
  components["schemas"]["GetV1PlotsByIdPlotIdJournalPositiveResponse"]["data"]["entries"][number];

export type AnimalUsage = Animal["usage"];

// Wiki types
export type WikiEntry =
  components["schemas"]["GetV1WikiPositiveResponse"]["data"]["result"][number];
export type WikiTranslation = WikiEntry["translations"][number];
export type WikiCategory = WikiEntry["category"];
export type WikiCategoryTranslation = WikiCategory["translations"][number];
export type WikiImage = WikiEntry["images"][number];
export type WikiEntryTag = WikiEntry["tags"][number];
export type WikiTag = WikiEntryTag["tag"];
export type WikiEntryStatus = WikiEntry["status"];
export type WikiEntryVisibility = WikiEntry["visibility"];

export type MyWikiEntry =
  components["schemas"]["GetV1WikiMyEntriesPositiveResponse"]["data"]["result"][number];
export type MyWikiEntryActiveChangeRequest = NonNullable<
  MyWikiEntry["activeChangeRequest"]
>;

export type WikiChangeRequest =
  components["schemas"]["GetV1WikiMyChangeRequestsPositiveResponse"]["data"]["result"][number];
export type WikiChangeRequestTranslation =
  WikiChangeRequest["translations"][number];
export type WikiChangeRequestStatus = WikiChangeRequest["status"];
export type WikiChangeRequestType = WikiChangeRequest["type"];

export type WikiReviewItem =
  components["schemas"]["GetV1WikiReviewQueuePositiveResponse"]["data"]["result"][number];

// Full change request detail (byId) — includes nullable embedded entry
export type WikiChangeRequestDetail =
  components["schemas"]["GetV1WikiChangeRequestsByIdChangeRequestIdPositiveResponse"]["data"];

export type WikiChangeRequestNote =
  components["schemas"]["GetV1WikiChangeRequestsByIdChangeRequestIdNotesPositiveResponse"]["data"]["result"][number];

// Task types
export type Task =
  components["schemas"]["GetV1TasksPositiveResponse"]["data"]["result"][number];
export type TaskDetail =
  components["schemas"]["GetV1TasksByIdTaskIdPositiveResponse"]["data"];
export type TaskStatus = Task["status"];
export type TaskChecklistItem = TaskDetail["checklistItems"][number];
export type TaskRecurrence = NonNullable<Task["recurrence"]>;

export type FarmUser =
  components["schemas"]["GetV1UsersPositiveResponse"]["data"]["result"][number];

// One entry from GET /v1/farms — a farm the current user belongs to.
export type Farm =
  components["schemas"]["GetV1FarmsPositiveResponse"]["data"]["result"][number];

export type FarmInvite =
  components["schemas"]["GetV1FarmInvitesPositiveResponse"]["data"]["result"][number];

export type FarmPermission =
  components["schemas"]["GetV1FarmMembersByIdUserIdPermissionsPositiveResponse"]["data"]["result"][number];

export type FarmPermissionFeature = FarmPermission["feature"];
export type FarmPermissionAccess = FarmPermission["access"];

// Forum types
export type ForumThread =
  components["schemas"]["GetV1ForumThreadsPositiveResponse"]["data"]["result"][number];
export type ForumThreadDetail =
  components["schemas"]["GetV1ForumThreadsByIdThreadIdPositiveResponse"]["data"];
export type ForumReply =
  components["schemas"]["GetV1ForumThreadsByIdThreadIdRepliesPositiveResponse"]["data"]["result"][number];
export type ForumThreadType = ForumThread["type"];
export type ForumThreadStatus = ForumThread["status"];

// Invoice types
export type InvoiceSettings = NonNullable<
  components["schemas"]["GetV1OrdersInvoiceSettingsPositiveResponse"]["data"]["result"]
>;

// Membership types
export type MembershipStatus =
  components["schemas"]["GetV1MembershipStatusPositiveResponse"]["data"];

export type MembershipPayment =
  components["schemas"]["GetV1MembershipPaymentsPositiveResponse"]["data"]["result"][number];

// Parasite control types
export type ParasiteCheck =
  components["schemas"]["GetV1ParasiteChecksPositiveResponse"]["data"]["result"][number];

export type ParasiteCheckMethod = ParasiteCheck["method"];

export type ParasiteType =
  ParasiteCheck["fecSamples"][number]["results"][number]["parasiteType"];

export type ParasiteResult =
  ParasiteCheck["fecSamples"][number]["results"][number];

export type ParasiteResultGrade = NonNullable<ParasiteResult["grade"]>;

export const PARASITE_RESULT_GRADES: ParasiteResultGrade[] = [
  "negative",
  "low",
  "medium",
  "high",
];

export type ParasiteCheckCreateInput =
  components["schemas"]["PostV1ParasiteChecksRequestBody"];

export type AnimalParasiteHistory =
  components["schemas"]["GetV1AnimalsByIdAnimalIdParasiteHistoryPositiveResponse"]["data"];

export const PARASITE_TYPES: ParasiteType[] = [
  "strongyles",
  "haemonchus",
  "nematodirus",
  "trichuris",
  "capillaria",
  "strongyloides",
  "moniezia",
  "coccidia",
  "liver_fluke",
  "small_liver_fluke",
  "lungworm",
  "other",
];

export type Seed =
  components["schemas"]["GetV1SeedsPositiveResponse"]["data"]["result"][number];

export type SeedQuantityKind = Seed["quantityKind"];

export const SEED_QUANTITY_KINDS: SeedQuantityKind[] = ["weight", "count"];

export type Sowing =
  components["schemas"]["GetV1SowingsPositiveResponse"]["data"]["result"][number];

export type SowingUnit = Sowing["unit"];

export type SowingUnitInfo =
  components["schemas"]["GetV1SowingsUnitsPositiveResponse"]["data"]["result"][number];

export type SowingPreset =
  components["schemas"]["GetV1SowingsPresetsPositiveResponse"]["data"]["result"][number];

// Weights and breeding
export type AnimalWeight =
  components["schemas"]["GetV1AnimalsByIdAnimalIdWeightsPositiveResponse"]["data"]["result"][number];
export type AnimalHeat =
  components["schemas"]["GetV1AnimalsByIdAnimalIdHeatsPositiveResponse"]["data"]["result"][number];
export type BreedingCalendarEntry =
  components["schemas"]["GetV1AnimalsBreedingCalendarPositiveResponse"]["data"]["result"][number];
export type GestationSetting =
  components["schemas"]["GetV1AnimalsBreedingCalendarGestationSettingsPositiveResponse"]["data"]["result"][number];
