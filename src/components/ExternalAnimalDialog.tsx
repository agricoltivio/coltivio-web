import { useForm, Controller } from "react-hook-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiClient } from "@/api/client";
import {
  ANIMAL_TYPES,
  ANIMAL_SEX_OPTIONS,
  type AnimalSex,
  type AnimalType,
  type ExternalAnimal,
} from "@/api/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type ExternalAnimalFormData = {
  name: string;
  type: AnimalType;
  sex: AnimalSex;
  dateOfBirth: string;
  registrationNumber: string;
  originFarm: string;
  notes: string;
};

type SavedExternalAnimal = { id: string; sex: AnimalSex };

export interface ExternalAnimalDialogProps {
  // Edits this animal; without it a new one is created
  animal?: ExternalAnimal;
  // Presets for a new animal, e.g. from the mother / father selection
  initialType?: AnimalType;
  initialSex?: AnimalSex;
  // Opened from a mother / father selection: type and sex are given by it, another type wouldn't
  // fit the child and the sex decides mother or father
  lockTypeAndSex?: boolean;
  onSaved?: (animal: SavedExternalAnimal) => void;
  onClose: () => void;
}

// Creates or edits an animal of another farm, e.g. an insemination bull or the mother of a bought
// animal. It's only referenced as mother, father or sire, not part of the herd.
export function ExternalAnimalDialog({
  animal,
  initialType,
  initialSex,
  lockTypeAndSex = false,
  onSaved,
  onClose,
}: ExternalAnimalDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<ExternalAnimalFormData>({
    defaultValues: {
      name: animal?.name ?? "",
      type: animal?.type ?? initialType ?? "goat",
      sex: animal?.sex ?? initialSex ?? "male",
      dateOfBirth: animal?.dateOfBirth.split("T")[0] ?? "",
      registrationNumber: animal?.registrationNumber ?? "",
      originFarm: animal?.originFarm ?? "",
      notes: animal?.notes ?? "",
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (data: ExternalAnimalFormData): Promise<SavedExternalAnimal> => {
      const fields = {
        name: data.name.trim(),
        type: data.type,
        sex: data.sex,
        dateOfBirth: data.dateOfBirth,
        // An emptied field clears the value
        registrationNumber: data.registrationNumber.trim() || null,
        originFarm: data.originFarm.trim() || null,
        notes: data.notes.trim() || null,
      };
      if (animal) {
        const response = await apiClient.PATCH("/v1/animals/byId/{animalId}", {
          params: { path: { animalId: animal.id } },
          body: fields,
        });
        if (response.error) throw new Error("Failed to update animal");
        return response.data.data;
      }
      // Usage and registration don't matter for an animal of another farm
      const response = await apiClient.POST("/v1/animals", {
        body: { ...fields, usage: "other", registered: false, external: true },
      });
      if (response.error) throw new Error("Failed to create animal");
      return response.data.data;
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["animals"] });
      onSaved?.(saved);
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {animal ? animal.name : t("animals.newExternalAnimal")}
          </DialogTitle>
          <DialogDescription>{t("animals.externalAnimalsInfo")}</DialogDescription>
        </DialogHeader>
        <form
          id="external-animal-form"
          // Inside another form (the animal form), so the submit must not bubble up to it
          onSubmit={(event) => {
            event.stopPropagation();
            handleSubmit((data) => saveMutation.mutate(data))(event);
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="externalName">{t("animals.name")}</FieldLabel>
              <Input
                id="externalName"
                type="text"
                aria-invalid={!!errors.name}
                {...register("name", {
                  validate: (value) => value.trim().length > 0,
                })}
              />
            </Field>
            <div className="flex gap-4">
              <Field>
                <FieldLabel htmlFor="externalType">{t("animals.type")}</FieldLabel>
                <Controller
                  name="type"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange} disabled={lockTypeAndSex}>
                      <SelectTrigger id="externalType" className="w-full">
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
              <Field>
                <FieldLabel htmlFor="externalSex">{t("animals.sex")}</FieldLabel>
                <Controller
                  name="sex"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange} disabled={lockTypeAndSex}>
                      <SelectTrigger id="externalSex" className="w-full">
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
            </div>
            <Field>
              <FieldLabel htmlFor="externalDateOfBirth">
                {t("animals.dateOfBirth")}
              </FieldLabel>
              {/* Required without a default: an unknown date must not silently become today */}
              <Input
                id="externalDateOfBirth"
                type="date"
                aria-invalid={!!errors.dateOfBirth}
                {...register("dateOfBirth", { required: true })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="externalRegistrationNumber">
                {t("animals.registrationNumberOptional")}
              </FieldLabel>
              <Input
                id="externalRegistrationNumber"
                type="text"
                {...register("registrationNumber")}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="externalOriginFarm">
                {t("animals.originFarmOptional")}
              </FieldLabel>
              <Input id="externalOriginFarm" type="text" {...register("originFarm")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="externalNotes">{t("animals.notesOptional")}</FieldLabel>
              <Textarea id="externalNotes" rows={3} {...register("notes")} />
            </Field>
          </FieldGroup>
        </form>
        {saveMutation.isError && (
          <p className="text-sm text-destructive">{t("common.error")}</p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form="external-animal-form"
            disabled={saveMutation.isPending}
          >
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
