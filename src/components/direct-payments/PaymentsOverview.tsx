import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ChevronRight } from "lucide-react";
import type { CalculationResult } from "@/lib/direct-payments/model/calculate";
import type { FarmDataSheet } from "@/lib/direct-payments/parse/gr/farm-data-sheet";
import type {
  DetailBlock,
  PaymentStatement,
} from "@/lib/direct-payments/parse/gr/statement";
import {
  formatAmount,
  formatFrancs,
  formatNumber,
  formatWholeFrancs,
} from "@/lib/direct-payments/format";

interface SourceBar {
  title: string;
  onAreas: number;
  onFarm: number;
}

function SourceChart({ bars }: { bars: SourceBar[] }) {
  const { t } = useTranslation();
  const maximum = Math.max(
    ...bars.map((bar) => Math.max(0, bar.onAreas) + Math.max(0, bar.onFarm)),
    1,
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-primary" />{" "}
          {t("directPayments.payments.onAreas")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-amber-600" />{" "}
          {t("directPayments.payments.onFarm")}
        </span>
      </div>
      <ul className="flex flex-col gap-2">
        {bars.map((bar) => (
          <li
            key={bar.title}
            className="grid grid-cols-[minmax(0,14rem)_1fr_6.5rem] items-center gap-3 text-sm"
            title={`${bar.title}\n${t("directPayments.payments.onAreas")}: ${formatFrancs(bar.onAreas)}\n${t("directPayments.payments.onFarm")}: ${formatFrancs(bar.onFarm)}`}
          >
            <span className="truncate">{bar.title}</span>
            <span className="flex h-3 overflow-hidden rounded-sm bg-muted">
              {bar.onAreas > 0 && (
                <span
                  className="bg-primary"
                  style={{ width: `${(bar.onAreas / maximum) * 100}%` }}
                />
              )}
              {bar.onFarm > 0 && (
                <span
                  className="bg-amber-600"
                  style={{ width: `${(bar.onFarm / maximum) * 100}%` }}
                />
              )}
            </span>
            <span className="text-right tabular-nums">
              {formatWholeFrancs(bar.onAreas + bar.onFarm)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DetailBlockTable({ block }: { block: DetailBlock }) {
  const { t } = useTranslation();
  const valueColumnCount = Math.max(
    ...block.rows.map((row) => row.cells.length),
    0,
  );
  // the header holds the block title or "Zone" first, then one label per value column
  const headerLabels =
    block.columnLabels.length > valueColumnCount
      ? block.columnLabels.slice(1)
      : block.columnLabels;
  return (
    <Table>
      {headerLabels.length > 0 && (
        <TableHeader>
          <TableRow>
            <TableHead />
            {headerLabels.map((label, index) => (
              <TableHead key={`${label}-${index}`} className="text-right">
                {label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
      )}
      <TableBody>
        {block.rows.map((row, index) => (
          <TableRow key={`${row.label}-${index}`}>
            <TableCell className="whitespace-normal">{row.label}</TableCell>
            {row.cells.map((cell, cellIndex) => (
              <TableCell key={cellIndex} className="text-right tabular-nums">
                {typeof cell === "number" ? formatNumber(cell) : cell}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
      {block.total !== null && (
        <TableFooter>
          <TableRow>
            <TableCell className="font-medium">
              {t("directPayments.total")}
            </TableCell>
            <TableCell
              colSpan={Math.max(valueColumnCount, 1)}
              className="text-right font-medium tabular-nums"
            >
              {formatAmount(block.total)}
            </TableCell>
          </TableRow>
        </TableFooter>
      )}
    </Table>
  );
}

export function PaymentsOverview({
  result,
  statement,
  farmDataSheet,
}: {
  result: CalculationResult;
  statement: PaymentStatement;
  farmDataSheet: FarmDataSheet | null;
}) {
  const { t } = useTranslation();
  const total =
    result.totalPayments ?? result.allocatedTotal + result.farmLevelTotal;
  const bars: SourceBar[] = statement.sections
    .filter((section) => (section.total ?? 0) > 0)
    .map((section) => {
      const onFarm = result.farmLevelPayments
        .filter((payment) => payment.category === section.title)
        .reduce((sum, payment) => sum + payment.amount, 0);
      return {
        title: section.title,
        onFarm,
        onAreas: (section.total ?? 0) - onFarm,
      };
    })
    .sort(
      (first, second) =>
        second.onAreas + second.onFarm - (first.onAreas + first.onFarm),
    );
  const deductions = statement.sections.flatMap((section) =>
    section.items.filter((item) => item.amount < 0),
  );
  const timelineMaximum = Math.max(
    ...result.timeline.map((entry) => entry.amount),
    1,
  );

  // per-parcel blocks are on the map and in the table; all other blocks are listed here by category
  const otherBlocks = statement.detailBlocks.filter(
    (block) => !block.rows.some((row) => row.unitNumber !== null),
  );
  const categories = [...new Set(otherBlocks.map((block) => block.category))];

  const tiles: Array<[string, string, string]> = [
    [
      t("directPayments.payments.totalTitle", { year: statement.year ?? "" }),
      formatFrancs(total),
      statement.kind === "final"
        ? t("directPayments.payments.fromFinalStatement")
        : t("directPayments.payments.fromMainStatement"),
    ],
    [
      t("directPayments.payments.onAreas"),
      formatFrancs(result.allocatedTotal),
      total !== 0
        ? t("directPayments.payments.shareOfTotal", {
            percent: Math.round((result.allocatedTotal / total) * 100),
          })
        : "",
    ],
    [
      t("directPayments.payments.onFarm"),
      formatFrancs(result.farmLevelTotal),
      t("directPayments.payments.onFarmExamples"),
    ],
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-3">
        {tiles.map(([label, value, hint]) => (
          <Card key={label}>
            <CardContent className="flex flex-col gap-1">
              <span className="text-sm text-muted-foreground">{label}</span>
              <span className="text-2xl font-semibold tabular-nums">
                {value}
              </span>
              <span className="text-xs text-muted-foreground">{hint}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* two independent stacks, so a short card doesn't leave a gap next to a long one */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>{t("directPayments.payments.sourcesTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <SourceChart bars={bars} />
              {deductions.length > 0 && (
                <div>
                  <h3 className="mb-1 text-sm font-medium">
                    {t("directPayments.payments.deductions")}
                  </h3>
                  <ul className="flex flex-col text-sm">
                    {deductions.map((item) => (
                      <li
                        key={item.label}
                        className="flex justify-between gap-2 py-0.5"
                      >
                        <span>{item.label}</span>
                        <span className="tabular-nums">
                          {formatFrancs(item.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                {t("directPayments.payments.farmLevelTitle")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col text-sm">
                {result.farmLevelPayments.map((payment) => (
                  <li
                    key={`${payment.category}-${payment.label}`}
                    className="flex justify-between gap-2 py-1"
                  >
                    <span>
                      {payment.label}
                      {payment.unallocated && (
                        <Badge variant="outline" className="ml-2">
                          {t("directPayments.payments.notAllocated")}
                        </Badge>
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {payment.category}
                      </span>
                    </span>
                    <span className="tabular-nums">
                      {formatFrancs(payment.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>
                {t("directPayments.payments.timelineTitle")}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <ul className="flex flex-col gap-2">
                {result.timeline.map((entry) => (
                  <li
                    key={entry.kind}
                    className="grid grid-cols-[minmax(0,14rem)_1fr_6.5rem] items-center gap-3 text-sm"
                  >
                    <span>
                      {t(`directPayments.payments.timeline.${entry.kind}`)}
                    </span>
                    <span className="flex h-3 overflow-hidden rounded-sm bg-muted">
                      <span
                        className="bg-primary"
                        style={{
                          width: `${(Math.max(entry.amount, 0) / timelineMaximum) * 100}%`,
                        }}
                      />
                    </span>
                    <span className="text-right tabular-nums">
                      {formatFrancs(entry.amount)}
                    </span>
                  </li>
                ))}
              </ul>
              {result.timeline.length < 3 && (
                <p className="text-xs text-muted-foreground">
                  {t("directPayments.payments.timelineHint")}
                </p>
              )}
            </CardContent>
          </Card>
          {statement.facts.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>
                  {t("directPayments.payments.farmFactsTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {farmDataSheet && (
                  <div className="flex flex-wrap gap-1">
                    {farmDataSheet.applications
                      .filter((application) => application.requested)
                      .map((application) => (
                        <Badge key={application.label} variant="secondary">
                          {application.label}
                        </Badge>
                      ))}
                  </div>
                )}
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  {statement.facts.map((fact) => (
                    <div key={fact.label} className="contents">
                      <dt className="text-muted-foreground">{fact.label}</dt>
                      <dd>{fact.value}</dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("directPayments.payments.detailsTitle")}</CardTitle>
          <CardDescription>
            {t("directPayments.payments.detailsDescription")}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {categories.map((category) => (
            <div key={category} className="flex flex-col gap-1">
              <h3 className="text-sm font-medium">
                {category || t("directPayments.payments.otherDetails")}
              </h3>
              {otherBlocks
                .filter((block) => block.category === category)
                .map((block, index) => (
                  <Collapsible
                    key={`${block.title}-${index}`}
                    className="rounded-md border"
                  >
                    <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm">
                      <span className="flex items-center gap-2">
                        <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" />
                        {block.title ||
                          block.category ||
                          t("directPayments.payments.otherDetails")}
                      </span>
                      {block.total !== null && (
                        <span className="tabular-nums">
                          {formatFrancs(block.total)}
                        </span>
                      )}
                    </CollapsibleTrigger>
                    <CollapsibleContent className="overflow-x-auto border-t px-3 py-2">
                      <DetailBlockTable block={block} />
                    </CollapsibleContent>
                  </Collapsible>
                ))}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
