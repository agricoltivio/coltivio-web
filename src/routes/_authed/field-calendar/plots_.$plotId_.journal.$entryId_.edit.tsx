import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { plotQueryOptions } from "@/api/plots.queries";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiClient } from "@/api/client";
import {
  plotJournalEntryQueryOptions,
  uploadPlotJournalImage,
} from "@/api/plotJournal.queries";
import { PageContent } from "@/components/PageContent";
import {
  JournalEntryForm,
  type JournalEntryFormData,
} from "@/components/JournalEntryForm";

export const Route = createFileRoute(
  "/_authed/field-calendar/plots_/$plotId_/journal/$entryId_/edit",
)({
  // from: "diary" when the entry was opened from the diary, passed back to the entry page
  validateSearch: z.object({ from: z.enum(["diary"]).optional() }),
  loader: ({ context: { queryClient }, params: { entryId } }) => {
    queryClient.ensureQueryData(plotJournalEntryQueryOptions(entryId));
  },
  component: PlotJournalEditPage,
});

function PlotJournalEditPage() {
  const { t } = useTranslation();
  const { plotId, entryId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { from } = Route.useSearch();
  const plotName = useQuery(plotQueryOptions(plotId)).data?.name;
  const entryQuery = useQuery(plotJournalEntryQueryOptions(entryId));
  const entry = entryQuery.data;

  const updateMutation = useMutation({
    mutationFn: async (data: JournalEntryFormData) => {
      const response = await apiClient.PATCH(
        "/v1/plots/journal/byId/{entryId}",
        {
          params: { path: { entryId } },
          body: {
            title: data.title,
            date: data.date,
            content: data.content || undefined,
          },
        },
      );
      if (response.error) throw new Error("Failed to update journal entry");
      return response.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["plotJournal", plotId] });
      // the diary lists every journal
      queryClient.invalidateQueries({ queryKey: ["journal"] });
      queryClient.invalidateQueries({
        queryKey: ["plotJournal", "entry", entryId],
      });
      navigate({
        to: "/field-calendar/plots/$plotId/journal/$entryId",
        params: { plotId, entryId },
        search: { from },
      });
    },
  });

  async function handleUploadImage(file: File) {
    await uploadPlotJournalImage(entryId, file);
    queryClient.invalidateQueries({
      queryKey: ["plotJournal", "entry", entryId],
    });
  }

  async function handleDeleteImage(imageId: string) {
    const response = await apiClient.DELETE(
      "/v1/plots/journal/images/byId/{imageId}",
      { params: { path: { imageId } } },
    );
    if (response.error) throw new Error("Failed to delete image");
    queryClient.invalidateQueries({
      queryKey: ["plotJournal", "entry", entryId],
    });
  }

  if (!entry) {
    return (
      <PageContent
        title={t("common.loading")}
        showBackButton
        backTo={() =>
          navigate({
            to: "/field-calendar/plots/$plotId/journal/$entryId",
            params: { plotId, entryId },
            search: { from },
          })
        }
      >
        <div className="py-8 text-center text-muted-foreground">
          {t("common.loading")}
        </div>
      </PageContent>
    );
  }

  return (
    <PageContent
      title={t("common.edit")}
      description={plotName}
      showBackButton
      backTo={() =>
        navigate({
          to: "/field-calendar/plots/$plotId/journal/$entryId",
          params: { plotId, entryId },
          search: { from },
        })
      }
    >
      <JournalEntryForm
        entry={entry}
        existingImages={entry.images}
        onUploadImage={handleUploadImage}
        onDeleteImage={handleDeleteImage}
        onSubmit={(data) => updateMutation.mutate(data)}
        onCancel={() =>
          navigate({
            to: "/field-calendar/plots/$plotId/journal/$entryId",
            params: { plotId, entryId },
            search: { from },
          })
        }
        isSubmitting={updateMutation.isPending}
      />
    </PageContent>
  );
}
