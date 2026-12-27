import { createFileRoute } from "@tanstack/react-router";
import { AnimalsOverview } from "@/components/direct-payments/AnimalsOverview";
import { useDirectPayments } from "@/components/direct-payments/DirectPaymentsContext";

export const Route = createFileRoute("/_authed/direct-payments/animals")({
  component: DirectPaymentsAnimalsPage,
});

function DirectPaymentsAnimalsPage() {
  const { input, farmDataSheet } = useDirectPayments();
  return (
    <AnimalsOverview
      statement={input.statement}
      farmDataSheet={farmDataSheet}
    />
  );
}
