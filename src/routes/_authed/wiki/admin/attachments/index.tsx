import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FileText } from "lucide-react";
import {
  approveWikiAttachment,
  rejectWikiAttachment,
  wikiPendingAttachmentsQueryOptions,
} from "@/api/wiki.queries";
import { PageContent } from "@/components/PageContent";
import { Button } from "@/components/ui/button";
import { formatFileSize } from "@/components/wiki/WikiAttachments";

export const Route = createFileRoute("/_authed/wiki/admin/attachments/")({
  loader: ({ context: { queryClient } }) => {
    queryClient.ensureQueryData(wikiPendingAttachmentsQueryOptions());
  },
  component: PendingAttachments,
});

// Attachments added to public entries wait here until a moderator approves (visible to everyone) or rejects
// (removed with the file)
function PendingAttachments() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pendingQuery = useQuery(wikiPendingAttachmentsQueryOptions());
  const items = pendingQuery.data?.result ?? [];
  const lang = i18n.language.slice(0, 2);

  const decideMutation = useMutation({
    mutationFn: ({ attachmentId, approve }: { attachmentId: string; approve: boolean }) =>
      approve ? approveWikiAttachment(attachmentId) : rejectWikiAttachment(attachmentId),
    // Refetch either way: on a failure the attachment may have been decided by another moderator meanwhile
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["wiki"] }),
  });

  return (
    <PageContent
      title={t("wiki.pendingAttachments")}
      showBackButton
      backTo={() => navigate({ to: "/wiki/admin" })}
    >
      {decideMutation.isError && (
        <p className="mb-3 text-sm text-destructive">{t("wiki.attachmentDecisionFailed")}</p>
      )}
      {items.length === 0 ? (
        <p className="text-muted-foreground">{t("wiki.noPendingAttachments")}</p>
      ) : (
        <div className="grid gap-3">
          {items.map((item) => {
            const entryTitle =
              item.entry.translations.find((tr) => tr.locale === lang)?.title ??
              item.entry.translations[0]?.title ??
              item.entry.id;
            const isImage = item.contentType.startsWith("image/");
            return (
              <div key={item.id} className="flex flex-wrap items-center gap-4 rounded-lg border p-4">
                <a href={item.url} target="_blank" rel="noopener noreferrer" className="shrink-0">
                  {isImage ? (
                    <img src={item.url} alt={item.fileName} className="size-20 rounded object-cover" />
                  ) : (
                    <FileText className="size-20 p-4 text-primary" />
                  )}
                </a>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    className="text-left font-medium hover:underline"
                    onClick={() => navigate({ to: "/wiki/$entryId", params: { entryId: item.entryId } })}
                  >
                    {entryTitle}
                  </button>
                  <p className="truncate text-sm">{item.fileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatFileSize(item.sizeBytes)} ·{" "}
                    {new Date(item.createdAt as string).toLocaleDateString(i18n.language)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={decideMutation.isPending}
                    onClick={() => decideMutation.mutate({ attachmentId: item.id, approve: false })}
                  >
                    {t("wiki.rejectAttachment")}
                  </Button>
                  <Button
                    size="sm"
                    disabled={decideMutation.isPending}
                    onClick={() => decideMutation.mutate({ attachmentId: item.id, approve: true })}
                  >
                    {t("wiki.approveAttachment")}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PageContent>
  );
}
