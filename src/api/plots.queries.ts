import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "./apiError";
import { apiClient } from "./client";

// The openapi-ts code-gen for these two endpoints produces a broken discriminated union
// where the `strategy` field is typed as the schema name literal (e.g. "PostV1PlotsMergeRequestBody")
// instead of the actual API values ("keep_reference" | "delete_and_migrate").
// We define local types matching the real API contract and suppress at the apiClient call.

type SubPlotGeometry = { type: "MultiPolygon"; coordinates: number[][][][]; };
type SubPlot = { geometry: SubPlotGeometry; name: string; size: number };

export type SplitPlotBody =
  | { strategy: "keep_reference"; originalPlotName?: string; archiveReference?: boolean; subPlots: SubPlot[] }
  | { strategy: "delete_and_migrate"; migrateToIndex: number; subPlots: SubPlot[] };

export type MergePlotsBody =
  | { strategy: "keep_reference"; archiveReference?: boolean; plotIds: string[]; name: string; localId?: string; usage?: number; cuttingDate?: string | null; additionalNotes?: string }
  | { strategy: "delete_and_migrate"; plotIds: string[]; name: string; localId?: string; usage?: number; cuttingDate?: string | null; additionalNotes?: string };

// Archived plots are left out unless includeArchived is set
export const plotsQueryOptions = (includeArchived: boolean = false) => {
  return queryOptions({
    queryKey: includeArchived ? ["plots", "includingArchived"] : ["plots"],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/plots", {
        params: { query: { includeArchived: includeArchived ? "true" : "false" } },
      });
      if (response.error) {
        throw new Error("Failed to fetch plots");
      }
      return response.data.data;
    },
  });
};

export const plotQueryOptions = (plotId: string) => {
  return queryOptions({
    queryKey: ["plots", "byId", plotId],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/plots/byId/{plotId}", {
        params: { path: { plotId } },
      });
      if (response.error) {
        throw new Error("Failed to fetch plot");
      }
      return response.data.data;
    },
  });
};

export function useSplitPlotMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ plotId, body }: { plotId: string; body: SplitPlotBody }) => {
      const response = await apiClient.POST("/v1/plots/byId/{plotId}/split", {
        params: { path: { plotId } },
        // @ts-expect-error — generated discriminated union type is broken (Record<string, never> intersection)
        body,
      });
      if (response.error) throw new ApiError("Failed to split plot", response.error.code);
      return response.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["plots"] });
    },
  });
}

export function useCreatePlotMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      name: string;
      geometry: { type: "MultiPolygon"; coordinates: number[][][][]; };
      size: number;
      localId?: string;
      usage?: number;
      cuttingDate?: string | null;
      additionalNotes?: string;
      // created in the same request; usage null = no code, omitted = the crop's default
      cropRotation?: {
        cropId: string;
        fromDate: string;
        toDate: string;
        usage?: number | null;
        recurrence?: { interval: number };
      };
    }) => {
      const response = await apiClient.POST("/v1/plots", { body });
      if (response.error) throw new ApiError("Failed to create plot", response.error.code);
      return response.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["plots"] });
      void queryClient.invalidateQueries({ queryKey: ["cropRotations"] });
    },
  });
}

export function useUpdatePlotMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ plotId, body }: {
      plotId: string;
      body: {
        name?: string;
        geometry?: { type: "MultiPolygon"; coordinates: number[][][][]; };
        size?: number;
        localId?: string;
        usage?: number;
        cuttingDate?: string | null;
        additionalNotes?: string;
        archived?: boolean;
      };
    }) => {
      const response = await apiClient.PATCH("/v1/plots/byId/{plotId}", {
        params: { path: { plotId } },
        body,
      });
      if (response.error) throw new ApiError("Failed to update plot", response.error.code);
      return response.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["plots"] });
    },
  });
}

export function useMergePlotsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: MergePlotsBody) => {
      const response = await apiClient.POST("/v1/plots/merge", {
        // @ts-expect-error — generated discriminated union type is broken (Record<string, never> intersection)
        body,
      });
      if (response.error) throw new ApiError("Failed to merge plots", response.error.code);
      return response.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["plots"] });
    },
  });
}

export function useDeletePlotMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (plotId: string) => {
      const response = await apiClient.DELETE("/v1/plots/byId/{plotId}", {
        params: { path: { plotId } },
      });
      if (response.error) throw new Error("Failed to delete plot");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["plots"] });
    },
  });
}
