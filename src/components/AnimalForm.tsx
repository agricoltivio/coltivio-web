import { useEffect } from "react";
import { useForm, Controller } from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  ANIMAL_TYPES,
  ANIMAL_SEX_OPTIONS,
  DEATH_REASONS,
  type AnimalDetail,
  type AnimalType,
  type AnimalSex,
  type AnimalUsage,
  type DeathReason,
} from "@/api/types";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Info } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxEmpty,
} from "@/components/ui/combobox";
import { DiscardChangesPrompt } from "@/components/DiscardChangesPrompt";

export interface AnimalFormData {
  name: string;
  type: AnimalType;
  sex: AnimalSex;
  dateOfBirth: string | null;
  earTagId: string | null;
  motherId: string | null;
  fatherId: string | null;
  dateOfDeath: string | null;
  deathReason: DeathReason | null;
  registered: boolean;
  usage: AnimalUsage;
  color: string;
  notes: string;
  // an animal of another farm, mainly for the family tree
  external: boolean;
  originFarm: string;
}

// description is an optional secondary line (e.g. the ear tag number)
type ComboboxOption = { value: string; label: string; description?: string };

// Parent search matches both the name and the ear tag number
function matchesParentOption(option: ComboboxOption, query: string) {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return true;
  return (
    option.label.toLowerCase().includes(normalizedQuery) ||
    (option.description?.toLowerCase().includes(normalizedQuery) ?? false)
  );
}

export interface AnimalFormProps {
  animal?: AnimalDetail;
  earTagOptions: ComboboxOption[];
  motherOptions: ComboboxOption[];
  fatherOptions: ComboboxOption[];
  // Presets for a new animal, e.g. the parent when creating offspring
  initialValues?: Partial<AnimalFormData>;
  onSubmit: (data: AnimalFormData) => void;
  isSubmitting?: boolean;
}

export function AnimalForm({
  animal,
  earTagOptions,
  motherOptions,
  fatherOptions,
  initialValues,
  onSubmit,
  isSubmitting = false,
}: AnimalFormProps) {
  const { t } = useTranslation();

  const { register, handleSubmit, control, watch, setValue, formState: { isDirty } } =
    useForm<AnimalFormData>({
      defaultValues: animal
        ? {
            name: animal.name,
            type: animal.type,
            sex: animal.sex,
            dateOfBirth: animal.dateOfBirth
              ? animal.dateOfBirth.split("T")[0]
              : null,
            earTagId: animal.earTagId,
            motherId: animal.motherId,
            fatherId: animal.fatherId,
            dateOfDeath: animal.dateOfDeath
              ? animal.dateOfDeath.split("T")[0]
              : null,
            deathReason: animal.deathReason,
            registered: animal.registered,
            usage: animal.usage,
            color: animal.color ?? "",
            notes: animal.notes ?? "",
            external: animal.external,
            originFarm: animal.originFarm ?? "",
          }
        : {
            name: "",
            type: "goat",
            sex: "female",
            dateOfBirth: "",
            earTagId: null,
            motherId: null,
            fatherId: null,
            dateOfDeath: null,
            deathReason: null,
            registered: false,
            usage: "other" as AnimalUsage,
            color: "",
            notes: "",
            external: false,
            originFarm: "",
            ...initialValues,
          },
    });

  const dateOfDeath = watch("dateOfDeath");
  // An animal of another farm: no TVD registration or usage, but where it comes from
  const external = watch("external");

  // Clear death reason when date of death is cleared
  useEffect(() => {
    if (!dateOfDeath) {
      setValue("deathReason", null);
    }
  }, [dateOfDeath, setValue]);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="max-w-lg">
      <FieldGroup className="flex-row">
        {/* Name */}
        <Field>
          <FieldLabel htmlFor="name">{t("animals.name")}</FieldLabel>
          <Input
            id="name"
            type="text"
            {...register("name", { required: true })}
          />
        </Field>

        {/* Type */}
        <Field className="max-w-40">
          <FieldLabel htmlFor="type">{t("animals.type")}</FieldLabel>
          <Controller
            name="type"
            control={control}
            rules={{ required: true }}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ANIMAL_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {t(`animals.types.${type}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
      </FieldGroup>
      <FieldGroup className="mt-7">
        <Field orientation="horizontal" className="gap-2">
          <Controller
            name="external"
            control={control}
            render={({ field }) => (
              <Switch id="external" checked={field.value} onCheckedChange={field.onChange} />
            )}
          />
          <Label htmlFor="external">{t("animals.externalAnimal")}</Label>
        </Field>
        {external && (
          <>
            <div className="flex gap-2 rounded-md bg-primary/10 p-3 text-sm text-primary">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{t("animals.externalAnimalInfo")}</span>
            </div>
            <Field>
              <FieldLabel htmlFor="originFarm" optional>{t("animals.originFarm")}</FieldLabel>
              <Input id="originFarm" type="text" {...register("originFarm")} />
            </Field>
          </>
        )}
      </FieldGroup>
      <FieldGroup className="flex-row mt-7">
        <Field className="max-w-40">
          <FieldLabel htmlFor="sex">{t("animals.sex")}</FieldLabel>
          <Controller
            name="sex"
            control={control}
            rules={{ required: true }}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="sex" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ANIMAL_SEX_OPTIONS.map((sex) => (
                    <SelectItem key={sex} value={sex}>
                      {t(`animals.sexOptions.${sex}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="earTagId" optional>{t("animals.earTag")}</FieldLabel>
          <Controller
            name="earTagId"
            control={control}
            render={({ field }) => (
              <Combobox
                items={earTagOptions}
                itemToStringValue={(item: ComboboxOption) => item.label}
                value={
                  earTagOptions.find((o) => o.value === field.value) || null
                }
                onValueChange={(item: ComboboxOption | null) =>
                  field.onChange(item?.value || null)
                }
              >
                <ComboboxInput
                  id="earTagId"
                  placeholder={t("animals.noEarTag")}
                  showClear={!!field.value}
                />
                <ComboboxContent>
                  <ComboboxEmpty>{t("common.noResults")}</ComboboxEmpty>
                  <ComboboxList>
                    {(option) => (
                      <ComboboxItem key={option.value} value={option}>
                        <div className="flex flex-col">
                          <span>{option.label}</span>
                          {option.description && (
                            <span className="text-xs text-muted-foreground">
                              {option.description}
                            </span>
                          )}
                        </div>
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            )}
          />
        </Field>

        {/* Usage, not for an animal of another farm */}
        {!external && (
        <Field className="max-w-40">
          <FieldLabel htmlFor="usage">{t("animals.usage")}</FieldLabel>
          <Controller
            name="usage"
            control={control}
            rules={{ required: true }}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="usage" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="milk">{t("animals.usageOptions.milk")}</SelectItem>
                  <SelectItem value="other">{t("animals.usageOptions.other")}</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        )}
      </FieldGroup>
      <FieldGroup className="flex-row mt-7">
        {/* TVD registration doesn't apply to an animal of another farm */}
        {!external && (
        <Field className="flex flex-row items-center gap-2 pt-6">
          <Controller
            name="registered"
            control={control}
            render={({ field }) => (
              <Checkbox
                id="registered"
                checked={field.value}
                onCheckedChange={(checked) => field.onChange(checked === true)}
              />
            )}
          />
          <Label htmlFor="registered">{t("animals.registered")}</Label>
        </Field>
        )}
        <Field>
          <FieldLabel htmlFor="color" optional>{t("animals.color")}</FieldLabel>
          <Input id="color" type="text" {...register("color")} />
        </Field>
      </FieldGroup>
      <FieldGroup className="flex-row mt-7">
        <Field>
          <FieldLabel htmlFor="dateOfBirth">
            {t("animals.dateOfBirth")}
          </FieldLabel>
          <Input id="dateOfBirth" type="date" {...register("dateOfBirth")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="dateOfDeath" optional>
            {t("animals.dateOfDeath")}
          </FieldLabel>
          <Input id="dateOfDeath" type="date" {...register("dateOfDeath")} />
        </Field>

        {/* Death Reason (only show if date of death is set) */}
        {dateOfDeath && (
          <Field>
            <FieldLabel htmlFor="deathReason" optional>
              {t("animals.deathReason")}
            </FieldLabel>
            <Controller
              name="deathReason"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value || ""}
                  onValueChange={(value) => field.onChange(value || null)}
                >
                  <SelectTrigger id="deathReason" className="w-full">
                    <SelectValue placeholder="-" />
                  </SelectTrigger>
                  <SelectContent>
                    {DEATH_REASONS.map((reason) => (
                      <SelectItem key={reason} value={reason}>
                        {t(`animals.deathReasons.${reason}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
        )}
      </FieldGroup>
      <FieldGroup className="flex-row mt-7">
        <Field>
          <FieldLabel htmlFor="motherId" optional>{t("animals.mother")}</FieldLabel>
          <Controller
            name="motherId"
            control={control}
            render={({ field }) => (
              <Combobox
                items={motherOptions}
                itemToStringValue={(item: ComboboxOption) => item.label}
                filter={matchesParentOption}
                value={
                  motherOptions.find((o) => o.value === field.value) || null
                }
                onValueChange={(item: ComboboxOption | null) =>
                  field.onChange(item?.value || null)
                }
              >
                <ComboboxInput
                  id="motherId"
                  placeholder={t("animals.noMother")}
                  showClear={!!field.value}
                />
                <ComboboxContent>
                  <ComboboxEmpty>{t("common.noResults")}</ComboboxEmpty>
                  <ComboboxList>
                    {(option) => (
                      <ComboboxItem key={option.value} value={option}>
                        <div className="flex flex-col">
                          <span>{option.label}</span>
                          {option.description && (
                            <span className="text-xs text-muted-foreground">
                              {option.description}
                            </span>
                          )}
                        </div>
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            )}
          />
        </Field>

        {/* Father */}
        <Field>
          <FieldLabel htmlFor="fatherId" optional>{t("animals.father")}</FieldLabel>
          <Controller
            name="fatherId"
            control={control}
            render={({ field }) => (
              <Combobox
                items={fatherOptions}
                itemToStringValue={(item: ComboboxOption) => item.label}
                filter={matchesParentOption}
                value={
                  fatherOptions.find((o) => o.value === field.value) || null
                }
                onValueChange={(item: ComboboxOption | null) =>
                  field.onChange(item?.value || null)
                }
              >
                <ComboboxInput
                  id="fatherId"
                  placeholder={t("animals.noFather")}
                  showClear={!!field.value}
                />
                <ComboboxContent>
                  <ComboboxEmpty>{t("common.noResults")}</ComboboxEmpty>
                  <ComboboxList>
                    {(option) => (
                      <ComboboxItem key={option.value} value={option}>
                        <div className="flex flex-col">
                          <span>{option.label}</span>
                          {option.description && (
                            <span className="text-xs text-muted-foreground">
                              {option.description}
                            </span>
                          )}
                        </div>
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            )}
          />
        </Field>

      </FieldGroup>
      <FieldGroup className="mt-7">
        <Field>
          <FieldLabel htmlFor="notes" optional>{t("animals.notes")}</FieldLabel>
          <Textarea id="notes" rows={4} {...register("notes")} />
        </Field>
      </FieldGroup>
      <div className="flex justify-end gap-3 pt-6">
        <Button type="submit" disabled={isSubmitting}>
          {t("common.save")}
        </Button>
      </div>
      <DiscardChangesPrompt when={isDirty} />
    </form>
  );
}
