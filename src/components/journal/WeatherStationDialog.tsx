import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/apiError";
import {
  nearestWeatherStationsQueryOptions,
  setWeatherStation,
  weatherStationQueryOptions,
} from "@/api/precipitation.queries";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";

/** Turn the MeteoSwiss import on or off and choose the station, the nearest one first. */
export function WeatherStationDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const stationQuery = useQuery(weatherStationQueryOptions());
  const stationsQuery = useQuery({ ...nearestWeatherStationsQueryOptions(), enabled: open });
  const setStationMutation = useMutation({
    mutationFn: setWeatherStation,
    // choosing a station imports values right away
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["precipitation"] }),
  });

  const station = stationQuery.data ?? null;
  const stations = stationsQuery.data ?? [];
  const nearest = stations[0];
  const locationMissing =
    stationsQuery.error instanceof ApiError && stationsQuery.error.code === "farm_location_missing";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("journal.precipitation.stationTitle")}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{t("journal.precipitation.stationInfo")}</p>

        {stationsQuery.isLoading || stationQuery.isLoading ? (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        ) : locationMissing ? (
          <p className="text-sm">{t("journal.precipitation.stationLocationMissing")}</p>
        ) : stationsQuery.isError ? (
          // e.g. offline: without the stations nothing can be chosen
          <p className="text-sm text-destructive">{t("common.error")}</p>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="station-import">{t("journal.precipitation.stationImport")}</Label>
              <Switch
                id="station-import"
                checked={station !== null}
                disabled={setStationMutation.isPending || (station === null && !nearest)}
                onCheckedChange={(checked) =>
                  setStationMutation.mutate(checked ? (nearest?.abbr ?? null) : null)
                }
              />
            </div>
            {/* the switch falls back to the stored state, so say why */}
            {setStationMutation.isError && (
              <p className="text-sm text-destructive">{t("common.error")}</p>
            )}
            {setStationMutation.isPending && (
              <div className="flex justify-center">
                <Spinner />
              </div>
            )}
            {station !== null && (
              <div className="space-y-2">
                <p className="text-sm font-medium">{t("journal.precipitation.stationNearest")}</p>
                <div className="max-h-72 overflow-y-auto rounded-md border">
                  {stations.map((candidate) => (
                    <button
                      key={candidate.abbr}
                      type="button"
                      disabled={setStationMutation.isPending}
                      onClick={() => setStationMutation.mutate(candidate.abbr)}
                      className="flex w-full items-center justify-between gap-3 border-b px-3 py-2 text-left last:border-b-0 hover:bg-muted"
                    >
                      <span>
                        <span className="block font-medium">{candidate.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {t("journal.precipitation.stationDetails", {
                            distance: candidate.distanceKm ?? "–",
                            altitude: candidate.altitudeM ?? "–",
                            canton: candidate.canton,
                          })}
                        </span>
                      </span>
                      {candidate.abbr === station.abbr && <CheckIcon className="size-4 text-primary" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">{t("journal.precipitation.stationSource")}</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
