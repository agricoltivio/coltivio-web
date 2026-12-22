import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { groupIntoLines, type RawTextItem, type TextLine } from "./text-lines";

let workerConfigured = false;
function ensureWorker() {
  if (workerConfigured) return;
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  workerConfigured = true;
}

export async function loadPdfLines(data: Uint8Array): Promise<TextLine[]> {
  ensureWorker();
  const loadingTask = getDocument({ data, verbosity: 0 });
  const document = await loadingTask.promise;
  const rawItems: RawTextItem[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    for (const item of content.items) {
      if (!("str" in item)) continue;
      rawItems.push({
        page: pageNumber,
        text: item.str,
        x: item.transform[4],
        y: item.transform[5],
        width: item.width,
      });
    }
  }
  await loadingTask.destroy();
  return groupIntoLines(rawItems);
}
