import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { type ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { apiClient } from "@/api/client";
import { externalAnimalsQueryOptions } from "@/api/animals.queries";
import type { ExternalAnimal } from "@/api/types";
import { PageContent } from "@/components/PageContent";
import { DataTable } from "@/components/DataTable";
import { ExternalAnimalDialog } from "@/components/ExternalAnimalDialog";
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
} from "@/components/ui/alert-dialog";
import { useFeatureAccess } from "@/lib/useFeatureAccess";

export const Route = createFileRoute("/_authed/animals/external-animals")({
  // animalId: opens that animal's dialog, e.g. from a parent on an animal's page
  validateSearch: z.object({ animalId: z.string().optional() }),
  loader: ({ context: { queryClient } }) =>
    queryClient.ensureQueryData(externalAnimalsQueryOptions()),
  component: ExternalAnimals,
});

// Animals of other farms (insemination bulls, mothers of bought animals), only referenced as
// mother, father or sire
function ExternalAnimals() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { canWrite } = useFeatureAccess("animals");
  const { animalId } = Route.useSearch();
  const externalAnimals = useQuery(externalAnimalsQueryOptions()).data!;
  const [creating, setCreating] = useState(false);
  const [animalToDelete, setAnimalToDelete] = useState<ExternalAnimal | null>(null);
  const editedAnimal = externalAnimals.result.find((animal) => animal.id === animalId);

  function openAnimal(id: string | undefined) {
    navigate({ to: "/animals/external-animals", search: { animalId: id } });
  }

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiClient.DELETE("/v1/animals/byId/{animalId}", {
        params: { path: { animalId: id } },
      });
      if (response.error) throw new Error("Failed to delete animal");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["animals"] });
      setAnimalToDelete(null);
    },
  });

  const columns: ColumnDef<ExternalAnimal>[] = [
    { accessorKey: "name", header: t("animals.name") },
    {
      accessorKey: "type",
      header: t("animals.type"),
      cell: ({ row }) => t(`animals.types.${row.original.type}`),
    },
    {
      accessorKey: "sex",
      header: t("animals.sex"),
      cell: ({ row }) => t(`animals.sexOptions.${row.original.sex}`),
    },
    { accessorKey: "registrationNumber", header: t("animals.registrationNumber") },
    { accessorKey: "originFarm", header: t("animals.originFarm") },
    {
      id: "actions",
      header: "",
      cell: ({ row }) =>
        canWrite && (
          <div className="flex justify-end gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("common.edit")}
              onClick={(event) => {
                event.stopPropagation();
                openAnimal(row.original.id);
              }}
            >
              <Pencil className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("common.delete")}
              onClick={(event) => {
                event.stopPropagation();
                setAnimalToDelete(row.original);
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ),
    },
  ];

  return (
    <PageContent
      title={t("animals.externalAnimals")}
      description={t("animals.externalAnimalsInfo")}
      actions={
        canWrite && (
          <Button onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" />
            {t("animals.newExternalAnimal")}
          </Button>
        )
      }
    >
      <DataTable
        data={externalAnimals.result}
        columns={columns}
        onRowClick={canWrite ? (animal) => openAnimal(animal.id) : undefined}
        defaultSorting={[{ id: "name", desc: false }]}
      />

      {creating && <ExternalAnimalDialog onClose={() => setCreating(false)} />}
      {editedAnimal && canWrite && (
        <ExternalAnimalDialog
          key={editedAnimal.id}
          animal={editedAnimal}
          onClose={() => openAnimal(undefined)}
        />
      )}

      <AlertDialog
        open={!!animalToDelete}
        onOpenChange={(open) => !open && setAnimalToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("common.confirm")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("animals.deleteExternalAnimalConfirm")}
              {animalToDelete && (
                <span className="font-medium block mt-2">{animalToDelete.name}</span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => animalToDelete && deleteMutation.mutate(animalToDelete.id)}
              className="bg-destructive hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? t("common.loading") : t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContent>
  );
}
