import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { plotQueryOptions } from "@/api/plots.queries";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiClient } from "@/api/client";
import { uploadPlotJournalImage } from "@/api/plotJournal.queries";
import { PageContent } from "@/components/PageContent";
import {
  JournalEntryForm,
  type JournalEntryFormData,
} from "@/components/JournalEntryForm";

export const Route = createFileRoute(
  "/_authed/field-calendar/plots_/$plotId_/journal/create",
)({
  // from: "diary" when started from the diary: back and saving return there
  validateSearch: z.object({ returnTo: z.string().optional(), from: z.enum(["diary"]).optional() }),
  component: PlotJournalCreatePage,
});

function PlotJournalCreatePage() {
  const { t } = useTranslation();
  const { plotId } = Route.useParams();
  const { returnTo, from } = Route.useSearch();
  const plotName = useQuery(plotQueryOptions(plotId)).data?.name;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  function backToList() {
    if (from === "diary") {
      navigate({ to: "/journal" });
      return;
    }
    navigate({
      to: "/field-calendar/plots/$plotId/journal",
      params: { plotId },
      search: returnTo ? { returnTo } : {},
    });
  }

  const createMutation = useMutation({
    mutationFn: async ({
      data,
      pendingFiles,
    }: {
      data: JournalEntryFormData;
      pendingFiles: File[];
    }) => {
      const response = await apiClient.POST("/v1/plots/byId/{plotId}/journal", {
        params: { path: { plotId } },
        body: {
          title: data.title,
          date: data.date,
          content: data.content || undefined,
        },
      });
      if (response.error) throw new Error("Failed to create journal entry");
      const created = response.data.data;

      // Upload images non-fatally — entry is created even if images fail
      for (const file of pendingFiles) {
        try {
          await uploadPlotJournalImage(created.id, file);
        } catch {
          // ignore individual upload failures
        }
      }
      return created;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["plotJournal", plotId] });
      // the diary lists every journal
      queryClient.invalidateQueries({ queryKey: ["journal"] });
      backToList();
    },
  });

  return (
    <PageContent
      title={t("journal.add")}
      description={plotName}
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
