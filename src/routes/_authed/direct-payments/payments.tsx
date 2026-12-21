import { createFileRoute } from "@tanstack/react-router";
import { useDirectPayments } from "@/components/direct-payments/DirectPaymentsContext";
import { PaymentsOverview } from "@/components/direct-payments/PaymentsOverview";

export const Route = createFileRoute("/_authed/direct-payments/payments")({
  component: DirectPaymentsPaymentsPage,
});

function DirectPaymentsPaymentsPage() {
  const { input, result, farmDataSheet } = useDirectPayments();
  return (
    <PaymentsOverview
      result={result}
      statement={input.statement}
      farmDataSheet={farmDataSheet}
    />
  );
}
