import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useFeatureAccess } from "@/lib/useFeatureAccess";
import { apiClient } from "@/api/client";
import { sponsorshipQueryOptions } from "@/api/sponsorships.queries";
import { periodSelectOptions, selectablePeriods } from "@/lib/sponsorshipPeriods";
import { toLocalDateString } from "@/lib/utils";
import { PageContent } from "@/components/PageContent";
import {
  ScopedPaymentForm,
  type ScopedPaymentFormData,
} from "@/components/ScopedPaymentForm";

export const Route = createFileRoute(
  "/_authed/sponsorships/$sponsorshipId_/payments/create",
)({
  loader: ({ params, context: { queryClient } }) => {
    return queryClient.ensureQueryData(sponsorshipQueryOptions(params.sponsorshipId));
  },
  component: CreateSponsorshipPayment,
});

function CreateSponsorshipPayment() {
  const { t } = useTranslation();
  const { canWrite } = useFeatureAccess("commerce");
  const { sponsorshipId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sponsorship = useQuery(sponsorshipQueryOptions(sponsorshipId)).data;
  const today = toLocalDateString(new Date());
  const periodOptions = sponsorship
    ? periodSelectOptions(sponsorship, today, {
        previous: t("sponsorships.previousPeriod"),
        current: t("sponsorships.currentPeriod"),
        next: t("sponsorships.nextPeriod"),
      })
    : undefined;
  const defaultPeriodStart = sponsorship ? selectablePeriods(sponsorship, today).current.start : undefined;

  const createMutation = useMutation({
    mutationFn: async (data: ScopedPaymentFormData) => {
      const response = await apiClient.POST(
        "/v1/sponsorships/byId/{sponsorshipId}/payments",
        {
          params: { path: { sponsorshipId } },
          body: {
            date: data.date,
            amount: data.amount,
            currency: data.currency,
            method: data.method,
            notes: data.notes || undefined,
            periodStart: data.periodStart ?? undefined,
          },
        },
      );
      if (response.error) throw new Error("Failed to create payment");
      return response.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sponsorships"] });
      navigate({
        to: "/sponsorships/$sponsorshipId",
        params: { sponsorshipId },
      });
    },
  });

  if (!canWrite) {
    navigate({ to: "/sponsorships/$sponsorshipId", params: { sponsorshipId } });
    return null;
  }

  return (
    <PageContent
      title={t("payments.addPayment")}
      showBackButton
      backTo={() =>
        navigate({
          to: "/sponsorships/$sponsorshipId",
          params: { sponsorshipId },
        })
      }
    >
      <ScopedPaymentForm
        periodOptions={periodOptions}
        defaultPeriodStart={defaultPeriodStart}
        onSubmit={(data) => createMutation.mutate(data)}
        isSubmitting={createMutation.isPending}
      />
    </PageContent>
  );
}
