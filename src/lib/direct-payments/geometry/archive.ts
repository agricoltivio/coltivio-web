import { unzipSync } from "fflate";

// Expands zip archives and keeps loose files, so users can drop the LAWIS zips as they come or the unpacked files
export function expandArchives(
  files: Array<{ name: string; bytes: Uint8Array }>,
): Map<string, Uint8Array> {
  const expanded = new Map<string, Uint8Array>();
  for (const file of files) {
    if (/\.zip$/i.test(file.name)) {
      const entries = unzipSync(file.bytes);
      for (const [path, bytes] of Object.entries(entries)) {
        if (path.endsWith("/") || path.startsWith("__MACOSX")) continue;
        expanded.set(`${file.name}/${path}`, bytes);
      }
    } else {
      expanded.set(file.name, file.bytes);
    }
  }
  return expanded;
}
