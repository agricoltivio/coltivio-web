import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FileText, ExternalLink } from "lucide-react";
import type { paths } from "@/api/schema";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export type WikiAttachment =
  paths["/v1/wiki/byId/{entryId}"]["get"]["responses"]["200"]["content"]["application/json"]["data"]["attachments"][number];

export function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1024 * 1024) return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isImageAttachment(attachment: WikiAttachment): boolean {
  return attachment.contentType.startsWith("image/");
}

// Attachments below a wiki entry's text: images as thumbnails with a larger view on click, PDFs as a list opened
// in a new tab. Pending ones (added to a public entry, only the owner farm sees them) are marked.
export function WikiAttachments({ attachments }: { attachments: WikiAttachment[] }) {
  const { t } = useTranslation();
  const [openImage, setOpenImage] = useState<WikiAttachment | null>(null);
  if (attachments.length === 0) return null;
  const images = attachments.filter(isImageAttachment);
  const documents = attachments.filter((attachment) => !isImageAttachment(attachment));

  return (
    <section className="mt-8 space-y-3">
      <h2 className="text-sm font-medium text-muted-foreground">{t("wiki.attachments")}</h2>
      {images.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {images.map((attachment) => (
            <button
              key={attachment.id}
              type="button"
              onClick={() => setOpenImage(attachment)}
              className="group relative aspect-square overflow-hidden rounded-md border"
            >
              <img
                src={attachment.url}
                alt={attachment.fileName}
                className={`h-full w-full object-cover transition-transform group-hover:scale-105 ${attachment.status === "pending" ? "opacity-60" : ""}`}
                loading="lazy"
              />
              {attachment.status === "pending" && (
                <span className="absolute inset-x-1 bottom-1 truncate rounded bg-black/60 px-1.5 py-0.5 text-xs text-white">
                  {t("wiki.attachmentPending")}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {documents.length > 0 && (
        <ul className="space-y-2">
          {documents.map((attachment) => (
            <li key={attachment.id}>
              <a
                href={attachment.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 rounded-md border p-3 hover:bg-muted/50"
              >
                <FileText className="size-5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{attachment.fileName}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatFileSize(attachment.sizeBytes)}
                    {attachment.status === "pending" && ` · ${t("wiki.attachmentPending")}`}
                  </span>
                </span>
                <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={openImage !== null} onOpenChange={(open) => !open && setOpenImage(null)}>
        <DialogContent className="max-w-5xl p-2 sm:max-w-5xl">
          <DialogTitle className="sr-only">{openImage?.fileName}</DialogTitle>
          {openImage && (
            <img src={openImage.url} alt={openImage.fileName} className="max-h-[85vh] w-full object-contain" />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
