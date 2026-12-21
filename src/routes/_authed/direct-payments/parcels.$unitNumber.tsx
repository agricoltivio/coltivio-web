import { useMemo } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useDirectPayments } from "@/components/direct-payments/DirectPaymentsContext";
import { UnitDetailPage } from "@/components/direct-payments/UnitDetailPage";
import { niceClasses } from "@/lib/direct-payments/color-scale";

export const Route = createFileRoute(
  "/_authed/direct-payments/parcels/$unitNumber",
)({
  component: DirectPaymentsParcelPage,
});

function DirectPaymentsParcelPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { unitNumber } = Route.useParams();
  const {
    result,
    includeFarmLevel,
    basemap,
    setBasemap,
    select,
    setLevel,
    requestFocus,
  } = useDirectPayments();
  const unit =
    result.units.find((candidate) => candidate.unitNumber === unitNumber) ??
    null;

  // colors over all usage areas of the farm, so parcels compare with each other
  const colorClasses = useMemo(() => {
    const values = result.usages
      .filter((usage) => usage.geometry && usage.areaManaged > 0)
      .map(
        (usage) =>
          (usage.total + (includeFarmLevel ? usage.farmLevelShare : 0)) /
          usage.areaManaged,
      );
    return niceClasses(values);
  }, [result, includeFarmLevel]);

  if (!unit)
    return (
      <p className="text-sm text-muted-foreground">
        {t("directPayments.unitNotFound")}
      </p>
    );

  return (
    <UnitDetailPage
      unit={unit}
      includeFarmLevel={includeFarmLevel}
      colorClasses={colorClasses}
      basemap={basemap}
      onBasemapChange={setBasemap}
      onBack={() => void navigate({ to: "/direct-payments/parcels" })}
      onShowOnMap={() => {
        setLevel("unit");
        requestFocus();
        select({ unitNumber: unit.unitNumber, usageId: null });
        void navigate({ to: "/direct-payments" });
      }}
    />
  );
}
