import { createFileRoute } from "@tanstack/react-router";
import { ControlOverview } from "@/components/direct-payments/ControlOverview";
import { useDirectPayments } from "@/components/direct-payments/DirectPaymentsContext";

export const Route = createFileRoute("/_authed/direct-payments/check")({
  component: DirectPaymentsCheckPage,
});

function DirectPaymentsCheckPage() {
  const { result, problems, documents, resetAll } = useDirectPayments();
  return (
    <ControlOverview
      result={result}
      problems={problems}
      documents={documents}
      onReset={resetAll}
    />
  );
}
