import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

// Larger view of an image (wiki attachments and images in the entry text)
export function ImageLightbox({
  image,
  onClose,
}: {
  image: { src: string; alt: string } | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={image !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl p-2 sm:max-w-5xl">
        <DialogTitle className="sr-only">{image?.alt}</DialogTitle>
        {image && (
          <img
            src={image.src}
            alt={image.alt}
            className="max-h-[85vh] w-full object-contain"
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
