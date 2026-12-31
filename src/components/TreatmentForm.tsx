import { formatDateOnly, toLocalDateString } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { animalWeightsQueryOptions } from "@/api/breeding.queries";
import { useForm, Controller } from "react-hook-form";
import { useTranslation } from "react-i18next";
import type { Treatment, Drug, Animal, DrugTreatment } from "@/api/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { SelectAnimalsField } from "@/components/SelectAnimalsDialog";
import { CreateDrugDialog } from "@/components/CreateDrugDialog";
import { useFeatureAccess } from "@/lib/useFeatureAccess";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Plus, TriangleAlert } from "lucide-react";
import {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxEmpty,
} from "@/components/ui/combobox";
import { DiscardChangesPrompt } from "@/components/DiscardChangesPrompt";

export interface TreatmentFormData {
  animalIds: string[];
  drugId: string | null;
  startDate: string;
  endDate: string;
  name: string;
  notes: string | null;
  milkUsableDate: string | null;
  meatUsableDate: string | null;
  organsUsableDate: string | null;
  isAntibiotic: boolean;
  criticalAntibiotic: boolean;
  antibiogramAvailable: boolean;
  drugDoseValue: string | null;
  drugDoseUnit: DrugTreatment["doseUnit"] | null;
  drugDosePerUnit: DrugTreatment["dosePerUnit"] | null;
  drugReceivedFrom: string | null;
  // Weight and amount of every animal for doses per kg, 10 kg or 100 kg (empty otherwise), stored by the server as sent
  animalWeights?: { animalId: string; weightKg: number | null }[];
  effectiveDoseOverrides?: { animalId: string; effectiveDoseValue: number | null }[];
}

type ComboboxOption = { value: string; label: string };

export interface TreatmentFormProps {
  treatment?: Treatment;
  herds: { id: string; name: string }[];
  drugOptions: ComboboxOption[];
  drugs: Drug[];
  animals: Animal[];
  onSubmit: (data: TreatmentFormData) => void;
  isSubmitting?: boolean;
  defaultValues?: {
    animalIds?: string[];
  };
}

type WeightDosePerUnit = "kg" | "ten_kg" | "hundred_kg";

const WEIGHT_DIVISOR: Record<WeightDosePerUnit, number> = { kg: 1, ten_kg: 10, hundred_kg: 100 };

function isWeightDosePerUnit(dosePerUnit: string | null | undefined): dosePerUnit is WeightDosePerUnit {
  return dosePerUnit === "kg" || dosePerUnit === "ten_kg" || dosePerUnit === "hundred_kg";
}

export function TreatmentForm({
  treatment,
  herds,
  drugOptions,
  drugs,
  animals,
  onSubmit,
  isSubmitting = false,
  defaultValues: initialDefaults,
}: TreatmentFormProps) {
  const { t, i18n } = useTranslation();
  const { canWrite: canWriteAnimals } = useFeatureAccess("animals");
  const [createDrugOpen, setCreateDrugOpen] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    getValues,
    formState: { isDirty, dirtyFields },
  } = useForm<TreatmentFormData>({
    defaultValues: treatment
      ? {
          animalIds: treatment.animals.map((a) => a.id),
          drugId: treatment.drugId,
          startDate: treatment.startDate.split("T")[0],
          endDate: treatment.endDate.split("T")[0],
          name: treatment.name,
          notes: treatment.notes,
          milkUsableDate: treatment.milkUsableDate?.split("T")[0] || null,
          meatUsableDate: treatment.meatUsableDate?.split("T")[0] || null,
          organsUsableDate: treatment.organsUsableDate?.split("T")[0] || null,
          isAntibiotic: treatment.isAntibiotic,
          criticalAntibiotic: treatment.criticalAntibiotic,
          antibiogramAvailable: treatment.antibiogramAvailable,
          drugDoseValue: treatment.drugDoseValue != null ? String(treatment.drugDoseValue) : null,
          drugDoseUnit: treatment.drugDoseUnit,
          drugDosePerUnit: treatment.drugDosePerUnit,
          drugReceivedFrom: treatment.drugReceivedFrom,
        }
      : {
          animalIds: initialDefaults?.animalIds || [],
          drugId: null,
          startDate: toLocalDateString(new Date()),
          endDate: toLocalDateString(new Date()),
          name: "",
          notes: null,
          milkUsableDate: null,
          meatUsableDate: null,
          organsUsableDate: null,
          isAntibiotic: false,
          criticalAntibiotic: false,
          antibiogramAvailable: false,
          drugDoseValue: null,
          drugDoseUnit: null,
          drugDosePerUnit: null,
          drugReceivedFrom: null,
        },
  });

  const watchedAnimalIds = watch("animalIds");
  const watchedDoseValue = watch("drugDoseValue");
  const watchedDoseUnit = watch("drugDoseUnit");
  const watchedDosePerUnit = watch("drugDosePerUnit");
  // Effective amounts the user typed, keyed by animal id
  const [effectiveDoseInputs, setEffectiveDoseInputs] = useState<Record<string, string>>({});

  function computeEffectiveDoseValue(
    weightKg: number | null,
    doseValue: number | string | null | undefined,
    dosePerUnit: WeightDosePerUnit,
  ) {
    const parsedDoseValue = typeof doseValue === "number" ? doseValue : parseFloat(doseValue ?? "");
    if (weightKg == null || !Number.isFinite(parsedDoseValue)) return null;
    // Per kg, 10 kg or 100 kg body weight (common for cattle)
    return Math.round(((weightKg * parsedDoseValue) / WEIGHT_DIVISOR[dosePerUnit]) * 1000) / 1000;
  }

  // Same weight the server uses (resolveAnimalDoses): the weight stored at treatment time as long as the
  // start date is unchanged, else the latest weight entry on or before the start date (not the newest
  // overall). Not editable here. An amount that differs from stored dose × weight was entered by hand and
  // stays until it is changed.
  function doseInfo(animalId: string) {
    const animal = animals.find((candidate) => candidate.id === animalId);
    const storedDose = treatment?.animalDoses?.find((animalDose) => animalDose.animalId === animalId);
    const startDateChanged = !treatment || watchedStartDate !== treatment.startDate.split("T")[0];
    const storedWeightKg = startDateChanged ? null : (storedDose?.animalWeightKg ?? null);
    const weightOnDay = weightOnStartDateByAnimalId.get(animalId) ?? null;
    const weightKg = storedWeightKg ?? weightOnDay?.weightKg ?? null;
    // Date of the weight entry, none for a weight stored on the treatment
    const weightDate = storedWeightKg != null ? null : (weightOnDay?.date ?? null);
    // A stored weight needs no lookup
    const weightStatus =
      storedWeightKg != null || weightOnStartDateByAnimalId.has(animalId)
        ? "ready"
        : weightsFailed
          ? "error"
          : "loading";
    const storedEffectiveDoseValue = storedDose?.effectiveDoseValue ?? null;
    const isManual =
      storedEffectiveDoseValue != null &&
      storedEffectiveDoseValue !==
        (isWeightDosePerUnit(treatment?.drugDosePerUnit)
          ? computeEffectiveDoseValue(
              storedDose?.animalWeightKg ?? null,
              treatment?.drugDoseValue,
              treatment.drugDosePerUnit,
            )
          : null);
    return {
      animal,
      weightKg,
      weightDate,
      weightStatus,
      // Amounts entered by hand belong to the saved drug and per-kg dose, after a change they no longer apply
      manualEffectiveDoseValue:
        isManual &&
        (watchedDrugId || null) === (treatment?.drugId || null) &&
        watchedDosePerUnit === treatment?.drugDosePerUnit
          ? storedEffectiveDoseValue
          : null,
    };
  }

  // Typed amounts that aren't a number of at least 0 block saving, they'd otherwise clear the amount
  const invalidAmountAnimalIds = new Set(
    Object.entries(effectiveDoseInputs)
      .filter(([, typedInput]) => {
        if (typedInput.trim() === "") return false;
        const typedValue = parseFloat(typedInput);
        return !Number.isFinite(typedValue) || typedValue < 0;
      })
      .map(([animalId]) => animalId),
  );
  const [showAmountErrors, setShowAmountErrors] = useState(false);

  function submitWithDoses(data: TreatmentFormData) {
    if (
      isWeightDosePerUnit(data.drugDosePerUnit) &&
      data.animalIds.some((animalId) => invalidAmountAnimalIds.has(animalId))
    ) {
      setShowAmountErrors(true);
      return;
    }
    // Weight and amount of every animal for doses per kg, 10 kg or 100 kg, the API stores them as sent and derives nothing.
    // The amount is the typed one, else one entered by hand earlier, else dose × weight (also for a cleared input).
    const weightDosePerUnit = isWeightDosePerUnit(data.drugDosePerUnit) ? data.drugDosePerUnit : null;
    onSubmit({
      ...data,
      animalWeights: weightDosePerUnit
        ? data.animalIds.map((animalId) => ({ animalId, weightKg: doseInfo(animalId).weightKg }))
        : [],
      effectiveDoseOverrides: weightDosePerUnit
        ? data.animalIds.map((animalId) => {
            const typedInput = effectiveDoseInputs[animalId];
            if (typedInput !== undefined && typedInput.trim() !== "") {
              // Validated above
              return { animalId, effectiveDoseValue: parseFloat(typedInput) };
            }
            const { weightKg, manualEffectiveDoseValue } = doseInfo(animalId);
            if (typedInput === undefined && manualEffectiveDoseValue != null) {
              return { animalId, effectiveDoseValue: manualEffectiveDoseValue };
            }
            return { animalId, effectiveDoseValue: computeEffectiveDoseValue(weightKg, data.drugDoseValue, weightDosePerUnit) };
          })
        : [],
    });
  }
  const watchedDrugId = watch("drugId");
  const watchedStartDate = watch("startDate");

  // Typed amounts belong to the drug and per-kg dose they were entered for. Without this they'd come back
  // and be sent after switching to "per animal" and back, or to another drug
  useEffect(() => {
    setEffectiveDoseInputs({});
  }, [watchedDosePerUnit, watchedDrugId]);

  // Weight history of the selected animals, for the weight on the start date (cached per animal)
  // One request per animal, so only for per-kg doses
  const weightQueries = useQueries({
    queries: watchedAnimalIds.map((animalId) => ({
      ...animalWeightsQueryOptions(animalId),
      enabled: isWeightDosePerUnit(watchedDosePerUnit),
    })),
  });
  const weightsFailed = weightQueries.some((query) => query.isError);
  const weightOnStartDateByAnimalId = new Map<string, { weightKg: number; date: string } | null>();
  watchedAnimalIds.forEach((animalId, index) => {
    const weights = weightQueries[index]?.data;
    if (!weights) return;
    // Sorted oldest first by date and creation, so the last one on or before the start date wins
    const weightsOnOrBefore = weights.filter((weight) => weight.date.slice(0, 10) <= watchedStartDate);
    weightOnStartDateByAnimalId.set(animalId, weightsOnOrBefore[weightsOnOrBefore.length - 1] ?? null);
  });
  const watchedEndDate = watch("endDate");

  // One treatment covers one animal type (older ones may mix types, then the first animal's type counts)
  const selectedDrug = drugs.find((drug) => drug.id === watchedDrugId);
  // The animal list only has living animals, a saved treatment also knows its animals that died since
  const animalTypeById = new Map(
    [...(treatment?.animals ?? []), ...animals].map((animal) => [animal.id, animal.type]),
  );
  const animalType = animalTypeById.get(watchedAnimalIds[0]);
  const drugTreatmentForType =
    selectedDrug && animalType
      ? selectedDrug.drugTreatment.find((drugTreatment) => drugTreatment.animalType === animalType)
      : undefined;
  // The drug has no dose and waiting times for the animal type, the user enters them by hand
  const drugNotDefinedForType = selectedDrug && animalType && !drugTreatmentForType ? animalType : null;

  // Proposes the drug's values when the user picks a drug or animals of another type, and shifts the
  // proposed dates when the end date changes. Runs only on these changes, so values entered by hand
  // (e.g. for a drug without values for the animal type) survive other edits, and a saved treatment
  // opens with its saved values.
  const previousProposalInputs = useRef<{
    drugId: string | null;
    animalType: string | undefined;
    endDate: string;
  } | null>(null);
  useEffect(() => {
    const drugId = watchedDrugId || null;
    // Drug list still loading, propose once it's there
    if (drugId && !selectedDrug) return;
    const previous = previousProposalInputs.current;
    previousProposalInputs.current = { drugId, animalType, endDate: watchedEndDate };
    if (!previous) return;
    const drugChanged = previous.drugId !== drugId;
    // Animals finishing loading is no change, picking animals after the drug is
    // An older treatment may mix types: removing animals there switches between types it already had, which
    // keeps its saved values instead of replacing them with the drug's values for the remaining type
    const savedAnimalTypes = new Set<string>(treatment?.animals.map((animal) => animal.type) ?? []);
    const switchedWithinSavedTypes =
      previous.animalType !== undefined &&
      animalType !== undefined &&
      savedAnimalTypes.has(previous.animalType) &&
      savedAnimalTypes.has(animalType);
    const animalTypeChanged =
      previous.animalType !== animalType &&
      (previous.animalType !== undefined || !!dirtyFields.drugId) &&
      !switchedWithinSavedTypes;
    const endDateChanged = previous.endDate !== watchedEndDate;
    if (!drugChanged && !animalTypeChanged && !endDateChanged) return;

    if (!selectedDrug) {
      if (!drugChanged) return;
      // Drug removed: no antibiotic flags, dose or withdrawal period
      setValue("isAntibiotic", false);
      setValue("criticalAntibiotic", false);
      setValue("drugReceivedFrom", null);
      setValue("drugDoseValue", null);
      setValue("drugDoseUnit", null);
      setValue("drugDosePerUnit", null);
      setValue("milkUsableDate", null);
      setValue("meatUsableDate", null);
      setValue("organsUsableDate", null);
      return;
    }
    if (drugChanged) {
      setValue("isAntibiotic", selectedDrug.isAntibiotic);
      setValue("criticalAntibiotic", selectedDrug.criticalAntibiotic);
      setValue("drugReceivedFrom", selectedDrug.receivedFrom ?? null);
    }
    if (drugTreatmentForType) {
      // The dose only on a new drug or animal type, an end date change keeps a dose changed by hand
      if (drugChanged || animalTypeChanged) {
        setValue("drugDoseValue", String(drugTreatmentForType.doseValue));
        setValue("drugDoseUnit", drugTreatmentForType.doseUnit);
        setValue("drugDosePerUnit", drugTreatmentForType.dosePerUnit);
      }
      // Usable from end date + waiting days, so the end date itself without waiting time (same as the app)
      const usableDate = (endDate: string, waitingDays: number) => {
        const date = new Date(endDate);
        date.setDate(date.getDate() + waitingDays);
        return toLocalDateString(date);
      };
      const waitingDaysByField = [
        ["milkUsableDate", drugTreatmentForType.milkWaitingDays],
        ["meatUsableDate", drugTreatmentForType.meatWaitingDays],
        ["organsUsableDate", drugTreatmentForType.organsWaitingDays],
      ] as const;
      for (const [field, waitingDays] of waitingDaysByField) {
        // On an end date change only the dates still at their proposal move along. A date changed by hand
        // (e.g. a longer withdrawal on vet instruction) or cleared stays.
        if (drugChanged || animalTypeChanged || getValues(field) === usableDate(previous.endDate, waitingDays)) {
          setValue(field, usableDate(watchedEndDate, waitingDays));
        }
      }
    } else if (animalType && (drugChanged || animalTypeChanged)) {
      // Nothing to propose, don't keep the values of a previously selected drug or animal type
      setValue("drugDoseValue", null);
      setValue("drugDoseUnit", null);
      setValue("drugDosePerUnit", null);
      setValue("milkUsableDate", null);
      setValue("meatUsableDate", null);
      setValue("organsUsableDate", null);
    }
  }, [watchedDrugId, selectedDrug, drugTreatmentForType, animalType, watchedEndDate, dirtyFields.drugId, treatment, getValues, setValue]);

  const showWaitingDates = !!watchedDrugId;


  // One treatment covers one animal type. Older treatments with mixed types stay editable as long as
  // their animals are unchanged, so the journal entry isn't altered
  const initialAnimalIds = treatment?.animals.map((animal) => animal.id) ?? [];
  const animalsChanged =
    !treatment ||
    watchedAnimalIds.length !== initialAnimalIds.length ||
    watchedAnimalIds.some((animalId) => !initialAnimalIds.includes(animalId));
  const mixedAnimalTypes =
    animalsChanged &&
    new Set(
      watchedAnimalIds.map((animalId) => animalTypeById.get(animalId)).filter(Boolean),
    ).size > 1;

  return (
    <>
    <form onSubmit={handleSubmit(submitWithDoses)} className="max-w-2xl">
      {/* Animals multi-select */}
      <FieldGroup>
        <Field>
          <FieldLabel>{t("treatments.animals")}</FieldLabel>
          <Controller
            name="animalIds"
            control={control}
            render={({ field }) => (
              <SelectAnimalsField
                animals={animals}
                herds={herds}
                value={field.value}
                onValueChange={field.onChange}
                placeholder={t("treatments.selectAnimals")}
                // One treatment covers one animal type, so the drug's dose and waiting times apply to all of them
                singleAnimalType
              />
            )}
          />
          {mixedAnimalTypes && <p className="text-sm text-destructive">{t("treatments.mixedAnimalTypes")}</p>}
        </Field>
      </FieldGroup>

      {/* Date range */}
      <FieldGroup className="flex-row items-end mt-7">
        <Field className="max-w-48">
          <FieldLabel htmlFor="startDate">{t("treatments.startDate")}</FieldLabel>
          <Input
            id="startDate"
            type="date"
            {...register("startDate", { required: true })}
          />
        </Field>
        <Field className="max-w-48">
          <FieldLabel htmlFor="endDate">{t("treatments.endDate")}</FieldLabel>
          <Input
            id="endDate"
            type="date"
            {...register("endDate", { required: true })}
          />
        </Field>
      </FieldGroup>

      {/* Name */}
      <FieldGroup className="mt-7">
        <Field>
          <FieldLabel htmlFor="name">{t("treatments.name")}</FieldLabel>
          <Input
            id="name"
            type="text"
            {...register("name", { required: true })}
          />
        </Field>
      </FieldGroup>

      {/* Drug */}
      <FieldGroup className="mt-7 flex-row items-end gap-2">
        <Field className="flex-1">
          <FieldLabel htmlFor="drugId" optional>{t("treatments.drug")}</FieldLabel>
          <Controller
            name="drugId"
            control={control}
            render={({ field }) => (
              <Combobox
                items={drugOptions}
                itemToStringValue={(item: ComboboxOption) => item.label}
                value={drugOptions.find((o) => o.value === field.value) || null}
                onValueChange={(item: ComboboxOption | null) =>
                  field.onChange(item?.value || null)
                }
              >
                <ComboboxInput
                  id="drugId"
                  placeholder="-"
                  showClear={!!field.value}
                />
                <ComboboxContent>
                  <ComboboxEmpty>{t("common.noResults")}</ComboboxEmpty>
                  <ComboboxList>
                    {(option) => (
                      <ComboboxItem key={option.value} value={option}>
                        {option.label}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            )}
          />
        </Field>
        {canWriteAnimals && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t("drugs.createDrug")}
            title={t("drugs.createDrug")}
            onClick={() => setCreateDrugOpen(true)}
          >
            <Plus />
          </Button>
        )}
      </FieldGroup>
      {drugNotDefinedForType && (
        <Alert className="mt-4">
          <TriangleAlert />
          <AlertDescription>
            {t("treatments.drugNotDefinedForType", {
              // Plural names are capitalized labels; only German keeps that mid-sentence
              type: i18n.language.startsWith("de")
                ? t(`animals.typesPlural.${drugNotDefinedForType}`)
                : t(`animals.typesPlural.${drugNotDefinedForType}`).toLocaleLowerCase(i18n.language),
            })}
          </AlertDescription>
        </Alert>
      )}

      {/* Dose fields and waiting dates (shown when drug is selected) */}
      {showWaitingDates && (
        <>
          <FieldGroup className="flex-row items-end mt-7">
            <Field>
              <FieldLabel htmlFor="drugDoseValue" optional>{t("treatments.drugDoseValue")}</FieldLabel>
              <Input id="drugDoseValue" type="number" step="any" {...register("drugDoseValue")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="drugDoseUnit" optional>{t("treatments.drugDoseUnit")}</FieldLabel>
              <select id="drugDoseUnit" className="w-full border rounded px-3 py-2 text-sm" {...register("drugDoseUnit")}>
                <option value="">-</option>
                {(["tablet", "capsule", "patch", "dose", "mg", "mcg", "g", "ml", "drop"] as const).map((u) => (
                  <option key={u} value={u}>{t(`drugs.doseUnits.${u}`)}</option>
                ))}
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor="drugDosePerUnit" optional>{t("treatments.drugDosePerUnit")}</FieldLabel>
              <select id="drugDosePerUnit" className="w-full border rounded px-3 py-2 text-sm" {...register("drugDosePerUnit")}>
                <option value="">-</option>
                {(["kg", "ten_kg", "hundred_kg", "animal", "day", "total_amount"] as const).map((u) => (
                  <option key={u} value={u}>{t(`drugs.dosePerUnits.${u}`)}</option>
                ))}
              </select>
            </Field>
          </FieldGroup>
          {isWeightDosePerUnit(watchedDosePerUnit) && watchedAnimalIds.length > 0 && (
            <div className="mt-7 rounded-md border p-4">
              <div className="mb-3 text-sm font-medium">{t("breeding.weightPerAnimal")}</div>
              <div className="space-y-3">
                {watchedAnimalIds.map((animalId) => {
                  const { animal, weightKg, weightDate, weightStatus, manualEffectiveDoseValue } = doseInfo(animalId);
                  if (!animal) return null;
                  const computedEffectiveDoseValue = computeEffectiveDoseValue(weightKg, watchedDoseValue, watchedDosePerUnit);
                  const shownEffectiveDoseValue = manualEffectiveDoseValue ?? computedEffectiveDoseValue;
                  const effectiveDoseInput =
                    effectiveDoseInputs[animalId] ??
                    (shownEffectiveDoseValue != null ? String(shownEffectiveDoseValue) : "");
                  return (
                    <div key={animalId} className="space-y-1">
                      {/* Own line so long ear tags and names stay readable */}
                      <div className="text-sm font-medium">
                        {animal.earTag?.number ? `${animal.earTag.number} - ${animal.name}` : animal.name}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="flex-1 text-sm text-muted-foreground">
                          {weightStatus === "loading"
                            ? "…"
                            : weightStatus === "error"
                              ? t("breeding.weightLoadFailed")
                              : weightKg == null
                            ? t("breeding.noWeight")
                            : weightDate
                              ? `${weightKg} kg · ${formatDateOnly(weightDate, i18n.language)}`
                              : `${weightKg} kg`}
                        </span>
                        <div className="flex w-44 items-center gap-1">
                          <Input
                            type="number"
                            step="any"
                            min="0"
                            aria-label={t("breeding.amount")}
                            aria-invalid={showAmountErrors && invalidAmountAnimalIds.has(animalId)}
                            // A cleared input falls back to dose × weight
                            placeholder={
                              computedEffectiveDoseValue != null
                                ? String(computedEffectiveDoseValue)
                                : t("breeding.amount")
                            }
                            value={effectiveDoseInput}
                            onChange={(event) =>
                              setEffectiveDoseInputs((inputs) => ({ ...inputs, [animalId]: event.target.value }))
                            }
                          />
                          <span className="text-sm text-muted-foreground">
                            {watchedDoseUnit ? t(`drugs.doseUnits.${watchedDoseUnit}`) : ""}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {showAmountErrors && watchedAnimalIds.some((animalId) => invalidAmountAnimalIds.has(animalId)) && (
                <p className="mt-3 text-sm text-destructive">{t("breeding.amountInvalid")}</p>
              )}
            </div>
          )}
          <FieldGroup className="mt-7">
            <Field>
              <FieldLabel htmlFor="drugReceivedFrom" optional>{t("treatments.drugReceivedFrom")}</FieldLabel>
              <Input id="drugReceivedFrom" type="text" {...register("drugReceivedFrom")} />
            </Field>
          </FieldGroup>
          <FieldGroup className="flex-row items-end mt-7">
            <Field>
              <FieldLabel htmlFor="milkUsableDate" optional>
                {t("treatments.milkUsableDate")}
              </FieldLabel>
              <Input
                id="milkUsableDate"
                type="date"
                {...register("milkUsableDate")}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="meatUsableDate" optional>
                {t("treatments.meatUsableDate")}
              </FieldLabel>
              <Input
                id="meatUsableDate"
                type="date"
                {...register("meatUsableDate")}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="organsUsableDate" optional>
                {t("treatments.organsUsableDate")}
              </FieldLabel>
              <Input
                id="organsUsableDate"
                type="date"
                {...register("organsUsableDate")}
              />
            </Field>
          </FieldGroup>
        </>
      )}

      {/* Antibiotic flags */}
      <FieldGroup className="flex-row mt-7 gap-4">
        <Field className="flex flex-row items-center gap-2">
          <Controller
            name="isAntibiotic"
            control={control}
            render={({ field }) => (
              <Checkbox
                id="isAntibiotic"
                checked={field.value}
                onCheckedChange={(checked) => field.onChange(checked === true)}
              />
            )}
          />
          <Label htmlFor="isAntibiotic">{t("treatments.isAntibiotic")}</Label>
        </Field>
        <Field className="flex flex-row items-center gap-2">
          <Controller
            name="criticalAntibiotic"
            control={control}
            render={({ field }) => (
              <Checkbox
                id="criticalAntibiotic"
                checked={field.value}
                onCheckedChange={(checked) => field.onChange(checked === true)}
              />
            )}
          />
          <Label htmlFor="criticalAntibiotic">{t("treatments.criticalAntibiotic")}</Label>
        </Field>
        <Field className="flex flex-row items-center gap-2">
          <Controller
            name="antibiogramAvailable"
            control={control}
            render={({ field }) => (
              <Checkbox
                id="antibiogramAvailable"
                checked={field.value}
                onCheckedChange={(checked) => field.onChange(checked === true)}
              />
            )}
          />
          <Label htmlFor="antibiogramAvailable">{t("treatments.antibiogramAvailable")}</Label>
        </Field>
      </FieldGroup>

      {/* Notes */}
      <FieldGroup className="mt-7">
        <Field>
          <FieldLabel htmlFor="notes" optional>{t("treatments.notes")}</FieldLabel>
          <Textarea id="notes" rows={3} {...register("notes")} />
        </Field>
      </FieldGroup>

      {/* Actions */}
      <div className="flex justify-end gap-3 pt-6">
        <Button
          type="submit"
          // Weights still loading or failed to load would be stored as missing, the server no longer looks them up
          disabled={
            isSubmitting ||
            mixedAnimalTypes ||
            (isWeightDosePerUnit(watchedDosePerUnit) &&
              watchedAnimalIds.some((animalId) => doseInfo(animalId).weightStatus !== "ready"))
          }
        >
          {t("common.save")}
        </Button>
      </div>
    </form>
    {/* Outside the form: the drug form's submit would otherwise also submit the treatment */}
    <CreateDrugDialog
      open={createDrugOpen}
      onOpenChange={setCreateDrugOpen}
      // Selected like a pick in the list, its values are proposed once it's in the drug list
      onCreated={(drugId) => setValue("drugId", drugId, { shouldDirty: true })}
    />
      <DiscardChangesPrompt when={isDirty} />
    </>
  );
}
