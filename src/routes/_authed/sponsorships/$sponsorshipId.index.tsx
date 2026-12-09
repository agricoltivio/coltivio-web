import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { useFeatureAccess } from "@/lib/useFeatureAccess";
import { inlineLink } from "@/lib/ui";
import { formatPeriod, periodContaining } from "@/lib/sponsorshipPeriods";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { sponsorshipQueryOptions } from "@/api/sponsorships.queries";
import { apiClient } from "@/api/client";
import { PageContent } from "@/components/PageContent";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authed/sponsorships/$sponsorshipId/")({
  validateSearch: z.object({ returnTo: z.string().optional() }),
  loader: ({ params, context: { queryClient } }) => {
    return queryClient.ensureQueryData(
      sponsorshipQueryOptions(params.sponsorshipId),
    );
  },
  component: SponsorshipDetailPage,
});

function SponsorshipDetailPage() {
  const { t } = useTranslation();
  const { canWrite: canWriteSponsorships } = useFeatureAccess("commerce");
  const { canRead: canReadAnimals } = useFeatureAccess("animals");
  const { sponsorshipId } = Route.useParams();
  const { returnTo } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const sponsorshipQuery = useQuery(sponsorshipQueryOptions(sponsorshipId));

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const response = await apiClient.DELETE(
        "/v1/sponsorships/byId/{sponsorshipId}",
        {
          params: { path: { sponsorshipId } },
        },
      );
      if (response.error) {
        throw new Error("Failed to delete sponsorship");
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sponsorships"] });
      navigate({ to: "/sponsorships" });
    },
  });

  const markPaidMutation = useMutation({
    mutationFn: async (periodStart: string) => {
      const response = await apiClient.POST(
        "/v1/sponsorships/byId/{sponsorshipId}/paidPeriods",
        { params: { path: { sponsorshipId } }, body: { periodStart } },
      );
      if (response.error) throw new Error("Failed to mark period as paid");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sponsorships"] }),
  });

  const unmarkPaidMutation = useMutation({
    mutationFn: async (paidPeriodId: string) => {
      const response = await apiClient.DELETE(
        "/v1/sponsorships/byId/{sponsorshipId}/paidPeriods/byId/{paidPeriodId}",
        { params: { path: { sponsorshipId, paidPeriodId } } },
      );
      if (response.error) throw new Error("Failed to unmark period");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sponsorships"] }),
  });

  function formatDate(dateString: string) {
    return new Date(dateString).toLocaleDateString();
  }

  function isActive(sponsorship: { endDate: string | null }) {
    if (!sponsorship.endDate) return true;
    return new Date(sponsorship.endDate) > new Date();
  }

  if (sponsorshipQuery.isLoading) {
    return (
      <PageContent title={t("common.loading")}>
        <div className="py-8 text-center text-muted-foreground">
          {t("common.loading")}
        </div>
      </PageContent>
    );
  }

  if (sponsorshipQuery.error || !sponsorshipQuery.data) {
    return (
      <PageContent title={t("common.error")}>
        <div className="py-8 text-center text-destructive">
          {t("common.error")}
        </div>
      </PageContent>
    );
  }

  const sponsorship = sponsorshipQuery.data;
  const contactName = `${sponsorship.contact.firstName} ${sponsorship.contact.lastName}`;

  const yearlyCost = sponsorship.sponsorshipProgram.yearlyCost;
  const currentPeriod =
    sponsorship.currentPeriodStart && sponsorship.currentPeriodEnd
      ? { start: sponsorship.currentPeriodStart.slice(0, 10), end: sponsorship.currentPeriodEnd.slice(0, 10) }
      : null;
  const currentPeriodMark = currentPeriod
    ? sponsorship.paidPeriods.find((paidPeriod) => paidPeriod.periodStart.slice(0, 10) === currentPeriod.start)
    : undefined;

  // Period a payment counts for: its stored period, otherwise the one its date falls in
  function paymentPeriodLabel(payment: { date: string; periodStart: string | null }) {
    const period = periodContaining(sponsorship, payment.periodStart ?? payment.date);
    return period ? formatPeriod(period) : "-";
  }

  return (
    <PageContent title={t("sponsorships.sponsorshipDetails")} showBackButton backTo={() => navigate({ to: returnTo ?? "/sponsorships" })}>
      {/* Header actions */}
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {isActive(sponsorship) ? (
            <Badge variant="default">{t("sponsorships.active")}</Badge>
          ) : (
            <Badge variant="secondary">{t("sponsorships.ended")}</Badge>
          )}
        </div>
        {canWriteSponsorships && <div className="flex items-center gap-2">
          <Button variant="outline" asChild>
            <Link
              to="/sponsorships/$sponsorshipId/edit"
              params={{ sponsorshipId }}
            >
              {t("common.edit")}
            </Link>
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive">{t("common.delete")}</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("common.confirm")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t("sponsorships.deleteConfirm")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => deleteMutation.mutate()}
                  disabled={deleteMutation.isPending}
                  className="bg-destructive text-white hover:bg-destructive/90"
                >
                  {t("common.delete")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>}
      </div>

      <div className="space-y-6">
        {/* Sponsorship Details Card */}
        <Card>
          <CardHeader>
            <CardTitle>{t("sponsorships.sponsorshipDetails")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <DetailItem
                label={t("sponsorships.contact")}
                value={
                  <Link
                    className={inlineLink}
                    to="/contacts/$contactId"
                    params={{ contactId: sponsorship.contact.id }}
                  >
                    {contactName}
                  </Link>
                }
              />
              <DetailItem
                label={t("sponsorships.animal")}
                value={
                  canReadAnimals ? (
                    <Link
                      className={inlineLink}
                      to="/animals/$animalId"
                      params={{ animalId: sponsorship.animal.id }}
                    >
                      {sponsorship.animal.name}
                    </Link>
                  ) : (
                    sponsorship.animal.name
                  )
                }
              />
              <DetailItem
                label={t("sponsorships.program")}
                value={`${sponsorship.sponsorshipProgram.name} (${yearlyCost} CHF / ${t("sponsorships.year")})`}
              />
              <DetailItem
                label={
                  currentPeriod
                    ? `${t("sponsorships.paidCurrentPeriod")} ${formatPeriod(currentPeriod)}`
                    : t("sponsorships.paidCurrentPeriod")
                }
                value={
                  currentPeriod ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge variant={sponsorship.paidCurrentPeriod ? "default" : "destructive"}>
                        {sponsorship.paidCurrentPeriod ? t("common.yes") : t("common.no")}
                      </Badge>
                      <span className="text-muted-foreground">
                        {sponsorship.currentPeriodPaidAmount} / {yearlyCost} CHF
                      </span>
                      {currentPeriodMark && (
                        <span className="text-muted-foreground">
                          ({t("sponsorships.markedPaidManually")})
                        </span>
                      )}
                      {canWriteSponsorships &&
                        (currentPeriodMark ? (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={unmarkPaidMutation.isPending}
                            onClick={() => unmarkPaidMutation.mutate(currentPeriodMark.id)}
                          >
                            {t("sponsorships.unmarkPeriodPaid")}
                          </Button>
                        ) : (
                          !sponsorship.paidCurrentPeriod && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={markPaidMutation.isPending}
                              onClick={() => markPaidMutation.mutate(currentPeriod.start)}
                            >
                              {t("sponsorships.markPeriodPaid")}
                            </Button>
                          )
                        ))}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{t("sponsorships.noCurrentPeriod")}</span>
                  )
                }
              />
              <DetailItem
                label={t("sponsorships.startDate")}
                value={formatDate(sponsorship.startDate)}
              />
              <DetailItem
                label={t("sponsorships.endDate")}
                value={
                  sponsorship.endDate ? formatDate(sponsorship.endDate) : "-"
                }
              />
              <DetailItem
                label={t("sponsorships.preferredCommunication")}
                value={
                  sponsorship.preferredCommunication
                    ? t(
                        `contacts.preferredCommunicationOptions.${sponsorship.preferredCommunication}`,
                      )
                    : "-"
                }
              />
              <DetailItem
                label={t("sponsorships.notes")}
                value={sponsorship.notes || "-"}
              />
            </div>
          </CardContent>
        </Card>

        {/* Payments Card */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{t("payments.title")}</CardTitle>
            {canWriteSponsorships && <Button variant="outline" size="sm" asChild>
              <Link
                to="/sponsorships/$sponsorshipId/payments/create"
                params={{ sponsorshipId }}
              >
                {t("payments.addPayment")}
              </Link>
            </Button>}
          </CardHeader>
          <CardContent>
            {sponsorship.payments && sponsorship.payments.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("payments.date")}</TableHead>
                    <TableHead>{t("payments.amount")}</TableHead>
                    <TableHead>{t("payments.period")}</TableHead>
                    <TableHead>{t("payments.method")}</TableHead>
                    <TableHead>{t("payments.notes")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sponsorship.payments.map((payment) => (
                    <TableRow
                      key={payment.id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() =>
                        navigate({
                          to: "/sponsorships/$sponsorshipId/payments/$paymentId",
                          params: { sponsorshipId, paymentId: payment.id },
                        })
                      }
                    >
                      <TableCell>{formatDate(payment.date)}</TableCell>
                      <TableCell>
                        {payment.amount} {payment.currency}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {paymentPeriodLabel(payment)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {t(`payments.methods.${payment.method}`)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {payment.notes || "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <div className="py-6 text-center text-muted-foreground">
                {t("payments.noPayments")}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContent>
  );
}

function DetailItem({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm">{value}</dd>
    </div>
  );
}
