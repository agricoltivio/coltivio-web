import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AreaTable } from "@/components/direct-payments/AreaTable";
import { useDirectPayments } from "@/components/direct-payments/DirectPaymentsContext";

export const Route = createFileRoute("/_authed/direct-payments/parcels/")({
  component: DirectPaymentsParcelsPage,
});

function DirectPaymentsParcelsPage() {
  const navigate = useNavigate();
  const {
    result,
    includeFarmLevel,
    selectedUnitNumber,
    fileNamePrefix,
    select,
    setLevel,
    requestFocus,
  } = useDirectPayments();
  return (
    <AreaTable
      result={result}
      includeFarmLevel={includeFarmLevel}
      selectedUnitNumber={selectedUnitNumber}
      fileNamePrefix={fileNamePrefix}
      onOpenUnit={(unitNumber) => {
        select({ unitNumber, usageId: null });
        void navigate({
          to: "/direct-payments/parcels/$unitNumber",
          params: { unitNumber },
        });
      }}
      onShowOnMap={(unitNumber) => {
        setLevel("unit");
        requestFocus();
        select({ unitNumber, usageId: null });
        void navigate({ to: "/direct-payments" });
      }}
    />
  );
}
