import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { FarmDataSheet } from "@/lib/direct-payments/parse/gr/farm-data-sheet";
import type {
  DetailBlock,
  PaymentStatement,
} from "@/lib/direct-payments/parse/gr/statement";
import {
  formatFrancs,
  formatLivestockUnits,
} from "@/lib/direct-payments/format";

// Animal related payment blocks of the statement (DE / IT titles); labels in directPayments.animals.blocks.<key>
const ANIMAL_BLOCKS: Array<{
  key: "summering" | "bts" | "raus" | "pasture";
  pattern: RegExp;
}> = [
  { key: "summering", pattern: /^Alpungsbeitrag$|^Contributo di alpeggio$/i },
  { key: "bts", pattern: /^BTS Beitrag$|SSRA/i },
  { key: "raus", pattern: /^RAUS Beitrag$|URA\b/i },
  { key: "pasture", pattern: /^Weidebeitrag$|contributo per il pascolo/i },
];

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-zäöü0-9]+/g, " ")
    .trim();
}

function lastValue(values: number[]): number {
  return values[values.length - 1] ?? 0;
}

export function AnimalsOverview({
  statement,
  farmDataSheet,
}: {
  statement: PaymentStatement;
  farmDataSheet: FarmDataSheet | null;
}) {
  const { t } = useTranslation();
  const blocks = ANIMAL_BLOCKS.flatMap((definition) => {
    const block = statement.detailBlocks.find((candidate) =>
      definition.pattern.test(candidate.title),
    );
    return block ? [{ key: definition.key, block }] : [];
  });
  const animalPaymentsTotal = blocks.reduce(
    (sum, entry) => sum + (entry.block.total ?? 0),
    0,
  );

  // summering payment per animal category, joined by name ("Milchziegen" in both documents)
  const summeringBlock: DetailBlock | undefined = blocks.find(
    (entry) => entry.key === "summering",
  )?.block;
  const summeringByName = new Map(
    (summeringBlock?.rows ?? []).map((row) => [
      normalizeName(row.label),
      lastValue(row.values),
    ]),
  );

  const figure = (label: string) =>
    farmDataSheet?.keyFigures.find((keyFigure) => keyFigure.label === label)
      ?.value ?? null;
  const speciesTotals =
    farmDataSheet?.keyFigures.filter(
      (keyFigure) =>
        keyFigure.section.startsWith("Total GVE") && keyFigure.value > 0,
    ) ?? [];
  const keyFigures: Array<[string, number | null]> = [
    [t("directPayments.animals.livestockUnitsTotal"), figure("Ist GVE total")],
    [
      t("directPayments.animals.roughageLivestockUnits"),
      figure("Ist Raufutter verz. Tiere (RGVE)"),
    ],
    [t("directPayments.animals.minimumStocking"), figure("MTB VSB (RGVE)")],
    [
      t("directPayments.animals.livestockUnitsPerHectare"),
      figure("GVE / ha düngbare Fläche"),
    ],
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("directPayments.tabs.animals")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-6">
          <div>
            <div className="text-xs text-muted-foreground">
              {t("directPayments.animals.payments")}
            </div>
            <div className="text-xl font-semibold tabular-nums">
              {formatFrancs(animalPaymentsTotal)}
            </div>
          </div>
          {keyFigures
            .filter((entry): entry is [string, number] => entry[1] !== null)
            .map(([label, value]) => (
              <div key={label}>
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="text-xl font-semibold tabular-nums">
                  {formatLivestockUnits(value)}
                </div>
              </div>
            ))}
        </div>

        {speciesTotals.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {speciesTotals.map((keyFigure) => (
              <Badge key={keyFigure.label} variant="secondary">
                {keyFigure.label} {formatLivestockUnits(keyFigure.value)}{" "}
                {keyFigure.label === "Alpung NST" ? "NST" : "GVE"}
              </Badge>
            ))}
          </div>
        )}

        {farmDataSheet ? (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("directPayments.animals.species")}</TableHead>
                  <TableHead className="text-right">
                    {t("directPayments.animals.countJanuary")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("directPayments.animals.livestockUnitsPreviousYear")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("directPayments.animals.livestockUnitsSummering")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("directPayments.animals.blocks.summering")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {farmDataSheet.animals.map((animal) => {
                  const summeringPayment = summeringByName.get(
                    normalizeName(animal.name),
                  );
                  return (
                    <TableRow key={`${animal.source}-${animal.code}`}>
                      <TableCell className="min-w-64 whitespace-normal">
                        {animal.name}
                        {animal.source === "selfDeclared" && (
                          <span className="text-xs text-muted-foreground">
                            {" "}
                            {t("directPayments.animals.selfDeclared")}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {animal.count ?? "–"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {animal.livestockUnits === null
                          ? "–"
                          : formatLivestockUnits(animal.livestockUnits)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {animal.summeringLivestockUnits === null
                          ? "–"
                          : formatLivestockUnits(
                              animal.summeringLivestockUnits,
                            )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {summeringPayment === undefined
                          ? "–"
                          : formatFrancs(summeringPayment)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("directPayments.animals.farmDataSheetHint")}
          </p>
        )}

        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">
            {t("directPayments.animals.byCategory")}
          </h3>
          {blocks.map(({ key, block }) => (
            <Collapsible key={key} className="rounded-md border">
              <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm">
                <span className="flex items-center gap-2">
                  <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" />
                  {t(`directPayments.animals.blocks.${key}`)}
                </span>
                <span className="tabular-nums">
                  {formatFrancs(block.total ?? 0)}
                </span>
              </CollapsibleTrigger>
              <CollapsibleContent className="border-t px-3 py-2">
                <ul className="flex flex-col text-sm">
                  {block.rows.map((row) => (
                    <li
                      key={row.label}
                      className="flex justify-between gap-2 py-0.5"
                    >
                      <span>
                        {row.label}{" "}
                        <span className="text-xs text-muted-foreground">
                          {formatLivestockUnits(row.values[0] ?? 0)} GVE
                        </span>
                      </span>
                      <span className="tabular-nums">
                        {formatFrancs(lastValue(row.values))}
                      </span>
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
