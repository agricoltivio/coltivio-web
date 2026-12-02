import { infiniteQueryOptions } from "@tanstack/react-query";
import { apiClient } from "./client";
import type { components, operations } from "./schema";

export type JournalListResponse = components["schemas"]["GetV1JournalPositiveResponse"]["data"];
export type CombinedJournalEntry = JournalListResponse["entries"][number];
export type JournalEntryType = CombinedJournalEntry["type"];
export type JournalFilter = Omit<
  NonNullable<operations["GetV1Journal"]["parameters"]["query"]>,
  "limit" | "offset"
>;

const PAGE_SIZE = 50;

/** Farm, plot and animal journal entries in one list, newest first, loaded page by page. */
export const journalEntriesQueryOptions = (filter: JournalFilter) =>
  infiniteQueryOptions({
    queryKey: ["journal", filter],
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.GET("/v1/journal", {
        params: { query: { ...filter, limit: PAGE_SIZE, offset: pageParam } },
      });
      if (response.error) throw new Error("Failed to fetch journal");
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, _allPages, lastOffset) =>
      lastPage.hasMore ? lastOffset + PAGE_SIZE : undefined,
  });

/** The diary of a period as PDF, downloaded right away. */
export async function downloadJournalReport(input: {
  fromDate: string;
  toDate: string;
  includeImages: boolean;
  includePrecipitation: boolean;
}) {
  const response = await apiClient.POST("/v1/reports/journal/download", { body: input });
  if (response.error || !response.data) throw new Error("Export failed");
  const { base64, fileName } = response.data.data;
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  // revoked right away, some browsers cancel the download
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
