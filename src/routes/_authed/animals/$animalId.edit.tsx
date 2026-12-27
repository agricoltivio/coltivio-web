import { toLocalDateString } from "@/lib/utils";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiClient } from "@/api/client";
import { animalsQueryOptions, animalQueryOptions } from "@/api/animals.queries";
import { availableEarTagsQueryOptions } from "@/api/earTags.queries";
import { type Animal, type AnimalDetail, type AvailableEarTag } from "@/api/types";
import { PageContent } from "@/components/PageContent";
import { AnimalForm, type AnimalFormData } from "@/components/AnimalForm";

export const Route = createFileRoute("/_authed/animals/$animalId/edit")({
  loader: ({ params, context: { queryClient } }) => {
    return Promise.all([
      queryClient.ensureQueryData(animalQueryOptions(params.animalId)),
      queryClient.ensureQueryData(animalsQueryOptions(undefined, true)),
      queryClient.ensureQueryData(availableEarTagsQueryOptions()),
    ]);
  },
  component: EditAnimal,
});

// Build ear tag options, including current animal's ear tag if editing
function buildEarTagOptions(
  available: AvailableEarTag[],
  currentAnimal?: AnimalDetail,
): { value: string; label: string }[] {
  const options = available.map((earTag) => ({
    value: earTag.id,
    label: earTag.number,
  }));
  // Add current ear tag if editing and not in available list
  if (
    currentAnimal?.earTag &&
    !options.find((o) => o.value === currentAnimal.earTag!.id)
  ) {
    options.unshift({
      value: currentAnimal.earTag.id,
      label: currentAnimal.earTag.number,
    });
  }
  return options;
}

// Build parent options filtered by sex, excluding current animal
function buildParentOptions(
  animals: Animal[],
  excludeId: string | undefined,
  sex: "male" | "female",
  externalLabel: string,
): { value: string; label: string; description?: string }[] {
  return animals
    .filter((animal) => animal.id !== excludeId && animal.sex === sex)
    .map((animal) => ({
      value: animal.id,
      label: animal.name,
      // animals of other farms are marked
      description: animal.external
        ? [animal.earTag?.number, externalLabel].filter(Boolean).join(" · ")
        : animal.earTag?.number,
    }));
}

// Convert form data to API body
function formDataToApiBody(data: AnimalFormData, currentHerdId: string | null) {
  return {
    name: data.name,
    type: data.type,
    sex: data.sex,
    dateOfBirth: data.dateOfBirth || toLocalDateString(new Date()),
    // null removes the ear tag; undefined would leave it unchanged
    earTagId: data.earTagId || null,
    // null clears the parent; undefined would leave it unchanged
    motherId: data.motherId || null,
    fatherId: data.fatherId || null,
    dateOfDeath: data.dateOfDeath
      ? data.dateOfDeath
      : null,
    deathReason: data.deathReason || null,
    registered: data.registered,
    usage: data.usage,
    // An emptied field clears the value
    color: data.color.trim() || null,
    notes: data.notes.trim() || null,
    external: data.external,
    originFarm: data.external ? data.originFarm.trim() || null : null,
    // An animal switched to external leaves its herd (today), external animals aren't in herds
    ...(data.external && currentHerdId ? { herdId: null } : {}),
  };
}

function EditAnimal() {
  const { t } = useTranslation();
  const { animalId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Data already loaded by loader
  const animal = useQuery(animalQueryOptions(animalId)).data!;
  // animals of other farms too, they can be parents
  const allAnimals = useQuery(animalsQueryOptions(undefined, true)).data!;
  const availableEarTags = useQuery(availableEarTagsQueryOptions()).data!;

  // Build combobox options
  const earTagOptions = buildEarTagOptions(availableEarTags.result, animal);
  const motherOptions = buildParentOptions(allAnimals.result, animalId, "female", t("animals.externalAnimal"));
  const fatherOptions = buildParentOptions(allAnimals.result, animalId, "male", t("animals.externalAnimal"));

  const updateMutation = useMutation({
    mutationFn: async (data: AnimalFormData) => {
      const response = await apiClient.PATCH("/v1/animals/byId/{animalId}", {
        params: { path: { animalId } },
        body: formDataToApiBody(data, animal.herdId),
      });
      if (response.error) {
        throw new Error("Failed to update animal");
      }
      return response.data.data;
    },
    onSuccess: () => {
      navigate({ to: "/animals/$animalId", params: { animalId } });
      queryClient.invalidateQueries({ queryKey: ["animals"] });
      queryClient.invalidateQueries({ queryKey: ["earTags"] });
      // switching to external can take the animal out of its herd
      queryClient.invalidateQueries({ queryKey: ["herds"] });
    },
  });

  return (
    <PageContent title={t("animals.editAnimal")} showBackButton backTo={() => navigate({ to: "/animals/$animalId", params: { animalId } })}>
      <AnimalForm
        animal={animal}
        earTagOptions={earTagOptions}
        motherOptions={motherOptions}
        fatherOptions={fatherOptions}
        onSubmit={(data) => updateMutation.mutate(data)}
        isSubmitting={updateMutation.isPending}
      />
    </PageContent>
  );
}
