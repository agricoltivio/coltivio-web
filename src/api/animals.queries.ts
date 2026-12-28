import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "./client";

// includeExternal: animals of other farms too (e.g. as parents); the API leaves them out by default
export const animalsQueryOptions = (
  onlyLiving?: boolean,
  includeExternal: boolean = false,
) => {
  return queryOptions({
    queryKey: includeExternal
      ? ["animals", onlyLiving, "withExternal"]
      : ["animals", onlyLiving],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/animals", {
        params: {
          query: {
            onlyLiving: String(onlyLiving),
            includeExternal: includeExternal ? "true" : undefined,
          },
        },
      });
      if (response.error) {
        throw new Error("Failed to fetch animals");
      }
      return response.data.data;
    },
  });
};

export const animalFamilyTreeQueryOptions = (type: string) => {
  return queryOptions({
    queryKey: ["animals", "familyTree", type],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/animals/familyTree", {
        params: {
          query: {
            type: type as
              | "goat"
              | "sheep"
              | "cow"
              | "horse"
              | "donkey"
              | "pig"
              | "deer"
              | "chicken",
          },
        },
      });
      if (response.error) {
        throw new Error("Failed to fetch family tree");
      }
      return response.data.data;
    },
  });
};

export const animalQueryOptions = (animalId: string) => {
  return queryOptions({
    queryKey: ["animals", "byid", animalId],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/animals/byId/{animalId}", {
        params: { path: { animalId } },
      });
      if (response.error) {
        throw new Error("Failed to fetch animal");
      }
      return response.data.data;
    },
  });
};
