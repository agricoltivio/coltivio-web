import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { animalQueryOptions } from "@/api/animals.queries";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiClient } from "@/api/client";
import { uploadAnimalJournalImage } from "@/api/animalJournal.queries";
import { PageContent } from "@/components/PageContent";
import {
  JournalEntryForm,
  type JournalEntryFormData,
} from "@/components/JournalEntryForm";

export const Route = createFileRoute(
  "/_authed/animals/$animalId_/journal/create",
)({
  // from: "diary" when started from the diary: back and saving return there
  validateSearch: z.object({ from: z.enum(["diary"]).optional() }),
  component: AnimalJournalCreatePage,
});

function AnimalJournalCreatePage() {
  const { t } = useTranslation();
  const { animalId } = Route.useParams();
  const { from } = Route.useSearch();
  const animalName = useQuery(animalQueryOptions(animalId)).data?.name;
  const navigate = useNavigate();

  function backToList() {
    if (from === "diary") navigate({ to: "/journal" });
    else navigate({ to: "/animals/$animalId/journal", params: { animalId } });
  }
  const queryClient = useQueryClient();

  const createMutation = useMutation({
    mutationFn: async ({
      data,
      pendingFiles,
    }: {
      data: JournalEntryFormData;
      pendingFiles: File[];
    }) => {
      const response = await apiClient.POST(
        "/v1/animals/byId/{animalId}/journal",
        {
          params: { path: { animalId } },
          body: {
            title: data.title,
            date: data.date,
            content: data.content || undefined,
          },
        },
      );
      if (response.error) throw new Error("Failed to create journal entry");
      const created = response.data.data;

      // Upload images non-fatally — entry is created even if images fail
      for (const file of pendingFiles) {
        try {
          await uploadAnimalJournalImage(created.id, file);
        } catch {
          // ignore individual upload failures
        }
      }
      return created;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["animalJournal", animalId] });
      // the diary lists every journal
      queryClient.invalidateQueries({ queryKey: ["journal"] });
      backToList();
    },
  });

  return (
    <PageContent
      title={t("journal.add")}
      description={animalName}
      showBackButton
      backTo={backToList}
    >
      <JournalEntryForm
        onSubmit={(data, pendingFiles) =>
          createMutation.mutate({ data, pendingFiles })
        }
        onCancel={backToList}
        isSubmitting={createMutation.isPending}
      />
    </PageContent>
  );
}
