import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { animalQueryOptions } from "@/api/animals.queries";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiClient } from "@/api/client";
import { animalJournalEntryQueryOptions } from "@/api/animalJournal.queries";
import { PageContent } from "@/components/PageContent";
import { useFeatureAccess } from "@/lib/useFeatureAccess";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute(
  "/_authed/animals/$animalId_/journal/$entryId",
)({
  // from: "diary" when opened from the diary: back returns there, the animal name links to the animal
  validateSearch: z.object({ from: z.enum(["diary"]).optional() }),
  loader: ({ context: { queryClient }, params: { entryId } }) => {
    queryClient.ensureQueryData(animalJournalEntryQueryOptions(entryId));
  },
  component: AnimalJournalEntryPage,
});

function AnimalJournalEntryPage() {
  const { t } = useTranslation();
  // like the plot entry page: edit and delete only with write access
  const { canWrite: canWriteAnimals } = useFeatureAccess("animals");
  const { animalId, entryId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { from } = Route.useSearch();
  const fromDiary = from === "diary";
  const animalName = useQuery(animalQueryOptions(animalId)).data?.name;
  const entryQuery = useQuery(animalJournalEntryQueryOptions(entryId));
  const entry = entryQuery.data;

  function backToList() {
    if (fromDiary) navigate({ to: "/journal" });
    else navigate({ to: "/animals/$animalId/journal", params: { animalId } });
  }

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const response = await apiClient.DELETE(
        "/v1/animals/journal/byId/{entryId}",
        { params: { path: { entryId } } },
      );
      if (response.error) throw new Error("Failed to delete journal entry");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["animalJournal", animalId] });
      // the diary lists every journal
      queryClient.invalidateQueries({ queryKey: ["journal"] });
      backToList();
    },
  });

  if (entryQuery.isLoading || !entry) {
    return (
      <PageContent title={t("common.loading")} showBackButton backTo={backToList}>
        <div className="py-8 text-center text-muted-foreground">{t("common.loading")}</div>
      </PageContent>
    );
  }

  return (
    <PageContent
      title={entry.title}
      description={
        <>
          {new Date(entry.date).toLocaleDateString()}
          {animalName && (
            <>
              {" · "}
              {fromDiary ? (
                <Link to="/animals/$animalId" params={{ animalId }} className="text-primary hover:underline">
                  {animalName}
                </Link>
              ) : (
                animalName
              )}
            </>
          )}
        </>
      }
      showBackButton
      backTo={backToList}
      actions={
        canWriteAnimals && <>
          <Button
            variant="outline"
            onClick={() =>
              navigate({
                to: "/animals/$animalId/journal/$entryId/edit",
                params: { animalId, entryId },
                search: { from },
              })
            }
          >
            {t("common.edit")}
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive">{t("common.delete")}</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("common.confirm")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t("journal.deleteConfirm")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => deleteMutation.mutate()}
                  disabled={deleteMutation.isPending}
                  className="bg-destructive text-white hover:bg-destructive/90"
                >
                  {t("common.delete")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      }
    >
      <div className="max-w-2xl space-y-8">
        {entry.content && (
          <p className="whitespace-pre-wrap leading-relaxed">
            {entry.content}
          </p>
        )}

        {entry.images.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-medium text-muted-foreground">
              {t("journal.images")}
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {entry.images.map((image) => (
                <img
                  key={image.id}
                  src={image.signedUrl}
                  alt=""
                  className="rounded-md object-cover aspect-square w-full"
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </PageContent>
  );
}
