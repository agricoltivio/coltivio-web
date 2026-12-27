import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "./client";
import { ApiError } from "./apiError";
import type { components } from "./schema";

export type PrecipitationList = components["schemas"]["GetV1PrecipitationPositiveResponse"]["data"];
export type PrecipitationMeasurement = PrecipitationList["measurements"][number];
export type WeatherStation =
  components["schemas"]["GetV1PrecipitationStationsPositiveResponse"]["data"]["stations"][number];

/** Daily values of a period ("YYYY-MM-DD") and their monthly totals. */
export const precipitationQueryOptions = (fromDate: string, toDate: string) =>
  queryOptions({
    queryKey: ["precipitation", "measurements", fromDate, toDate],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/precipitation", {
        params: { query: { fromDate, toDate } },
      });
      if (response.error) throw new Error("Failed to fetch precipitation");
      return response.data.data;
    },
  });

/** The MeteoSwiss station values are imported from, null without import. */
export const weatherStationQueryOptions = () =>
  queryOptions({
    queryKey: ["precipitation", "station"],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/precipitation/station");
      if (response.error) throw new Error("Failed to fetch station");
      return response.data.data.station;
    },
  });

/** The stations nearest to the farm; ApiError farm_location_missing without a farm location. */
export const nearestWeatherStationsQueryOptions = () =>
  queryOptions({
    queryKey: ["precipitation", "nearestStations"],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/precipitation/stations");
      if (response.error) throw new ApiError("Failed to fetch stations", response.error.code);
      return response.data.data.stations;
    },
    retry: false,
  });

export async function setPrecipitation(date: string, body: { amountMm: number; note: string | null }) {
  const response = await apiClient.PUT("/v1/precipitation/byDate/{date}", {
    params: { path: { date } },
    body,
  });
  if (response.error) throw new Error("Failed to save precipitation");
  return response.data.data;
}

export async function deletePrecipitation(date: string) {
  const response = await apiClient.DELETE("/v1/precipitation/byDate/{date}", {
    params: { path: { date } },
  });
  if (response.error) throw new Error("Failed to delete precipitation");
}

export async function setWeatherStation(stationAbbr: string | null) {
  const response = await apiClient.PUT("/v1/precipitation/station", { body: { stationAbbr } });
  if (response.error) throw new Error("Failed to set station");
  return response.data.data.station;
}
