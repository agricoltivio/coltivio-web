import { Check, AlertTriangle, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { CalculationResult } from "@/lib/direct-payments/model/calculate";
import type {
  ImportedDocument,
  ImportProblem,
} from "@/lib/direct-payments/import-documents";
import { GEOMETRY_FORMATS } from "@/lib/direct-payments/geometry/formats";
import { formatFrancs } from "@/lib/direct-payments/format";
import {
  contributionLabel,
  documentSummary,
  documentTitle,
  problemText,
  warningText,
} from "./labels";

function Status({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span
      className={
        ok
          ? "inline-flex items-center gap-1 text-green-700 dark:text-green-400"
          : "inline-flex items-center gap-1 text-destructive"
      }
    >
      {ok ? (
        <Check className="size-3.5" />
      ) : (
        <AlertTriangle className="size-3.5" />
      )}
      {children}
    </span>
  );
}

export function ControlOverview({
  result,
  problems,
  documents,
  onReset,
}: {
  result: CalculationResult;
  problems: ImportProblem[];
  documents: ImportedDocument[];
  onReset: () => void;
}) {
  const { t } = useTranslation();
  const sumCheck = result.allocatedTotal + result.farmLevelTotal;
  const totalMatches =
    result.totalPayments !== null &&
    Math.abs(sumCheck - result.totalPayments) < 0.05;
  return (
    <div className="flex flex-col gap-4">
      {(result.warnings.length > 0 || problems.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle>{t("directPayments.control.noticesTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {problems.map((problem) => (
              <Alert
                key={`${problem.fileName}-${problem.code}`}
                variant="destructive"
              >
                <AlertDescription>
                  <span>
                    <strong>{problem.fileName}:</strong>{" "}
                    {problemText(t, problem)}
                  </span>
                </AlertDescription>
              </Alert>
            ))}
            {result.warnings.map((warning, index) => (
              <Alert key={`${warning.code}-${index}`}>
                <AlertTriangle className="size-4" />
                <AlertDescription>{warningText(t, warning)}</AlertDescription>
              </Alert>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            {t("directPayments.control.reconciliationTitle")}
          </CardTitle>
          <CardDescription>
            {t("directPayments.control.reconciliationDescription")}
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  {t("directPayments.control.contribution")}
                </TableHead>
                <TableHead className="text-right">
                  {t("directPayments.control.computed")}
                </TableHead>
                <TableHead className="text-right">
                  {t("directPayments.control.statement")}
                </TableHead>
                <TableHead className="text-right">
                  {t("directPayments.control.difference")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.reconciliation.map((line) => {
                const difference = line.computed - line.official;
                return (
                  <TableRow key={line.key}>
                    <TableCell>{contributionLabel(t, line.key)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatFrancs(line.computed)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatFrancs(line.official)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Status ok={Math.abs(difference) < 0.5}>
                        {formatFrancs(difference)}
                      </Status>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>{t("directPayments.payments.onAreas")}</TableCell>
                <TableCell />
                <TableCell className="text-right tabular-nums">
                  {formatFrancs(result.allocatedTotal)}
                </TableCell>
                <TableCell />
              </TableRow>
              <TableRow>
                <TableCell>+ {t("directPayments.payments.onFarm")}</TableCell>
                <TableCell />
                <TableCell className="text-right tabular-nums">
                  {formatFrancs(result.farmLevelTotal)}
                </TableCell>
                <TableCell />
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">
                  = {t("directPayments.control.statementTotal")}
                </TableCell>
                <TableCell />
                <TableCell className="text-right font-medium tabular-nums">
                  {formatFrancs(sumCheck)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {result.totalPayments !== null && (
                    <Status ok={totalMatches}>
                      {totalMatches
                        ? t("directPayments.control.matches")
                        : formatFrancs(result.totalPayments)}
                    </Status>
                  )}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("directPayments.control.filesTitle")}</CardTitle>
          <CardDescription>
            {t("directPayments.control.filesDescription")}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <ul className="flex flex-col text-sm">
            {documents.map((document) => (
              <li
                key={document.slot}
                className="flex flex-wrap justify-between gap-2 border-b py-1.5 last:border-b-0"
              >
                <span>
                  <span className="font-medium">
                    {documentTitle(t, document)}
                  </span>{" "}
                  <span className="text-xs text-muted-foreground">
                    {document.fileName}
                  </span>
                </span>
                <span className="text-muted-foreground">
                  {documentSummary(t, document)}
                </span>
              </li>
            ))}
          </ul>
          <Button variant="outline" className="self-start" onClick={onReset}>
            <RotateCcw className="size-4" />
            {t("directPayments.control.reset")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("directPayments.control.formatsTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col text-sm">
            {GEOMETRY_FORMATS.map((format) => (
              <li
                key={format.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b py-1.5 last:border-b-0"
              >
                <span>
                  <span className="font-medium">
                    {t(`directPayments.formats.${format.id}.label`)}
                  </span>{" "}
                  <span className="text-xs text-muted-foreground">
                    {t(`directPayments.formats.${format.id}.description`)}
                  </span>
                </span>
                <Badge
                  variant={
                    format.status === "supported" ? "secondary" : "outline"
                  }
                >
                  {t(`directPayments.formats.status.${format.status}`)}
                </Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
