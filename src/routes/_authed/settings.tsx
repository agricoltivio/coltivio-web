import { PageContent } from "@/components/PageContent";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SECTIONS } from "@/components/navigation/navConfig";
import { useFeatureVisibility } from "@/context/FeatureVisibilityContext";
import {
  moveEntry,
  type FeatureVisibilityGroupConfig,
  type FeatureVisibilityGroupsKey,
} from "@/lib/featureVisibility";
import { cn } from "@/lib/utils";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, ChevronUp, Info } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

export const Route = createFileRoute("/_authed/settings")({
  component: Settings,
});

// At module scope so React keeps the same buttons (and their focus) when an entry moves
function MoveButtons({
  index,
  count,
  onMove,
}: {
  index: number;
  count: number;
  onMove: (direction: -1 | 1) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center">
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={index === 0}
        onClick={() => onMove(-1)}
        aria-label={t("settings.featureVisibility.moveUp")}
      >
        <ChevronUp />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={index === count - 1}
        onClick={() => onMove(1)}
        aria-label={t("settings.featureVisibility.moveDown")}
      >
        <ChevronDown />
      </Button>
    </div>
  );
}

function Settings() {
  const { t, i18n } = useTranslation();
  const [language, setLanguage] = useState(i18n.language);
  const { featureVisibility, updateFeatureVisibility, resetFeatureVisibility } =
    useFeatureVisibility();

  function changeLanguage(lang: string) {
    setLanguage(lang);
    i18n.changeLanguage(lang);
    localStorage.setItem("language", lang);
  }

  // Group cards of one area (animals or field calendar): group switch + reorder, item switches.
  // Labels come from the navigation config so they match the sub-navigation.
  function renderAreaGroups(groupsKey: FeatureVisibilityGroupsKey) {
    const section = SECTIONS.find((navSection) => navSection.visibilityGroupsKey === groupsKey);
    if (!section) return null;
    const groupConfigs = featureVisibility[groupsKey];

    function setGroups(nextGroups: FeatureVisibilityGroupConfig[]) {
      updateFeatureVisibility(groupsKey, nextGroups);
    }

    return (
      <div className="space-y-3">
        <h3 className="font-medium">{t(section.labelKey)}</h3>
        {groupConfigs.map((groupConfig, groupIndex) => {
          const navGroup = section.groups?.find((group) => group.key === groupConfig.groupId);
          if (!navGroup) return null;
          return (
            <div key={groupConfig.groupId} className="bg-card rounded-xl border">
              <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
                <label className="flex items-center gap-3 text-sm font-semibold">
                  <Switch
                    checked={groupConfig.visible}
                    onCheckedChange={(checked) =>
                      setGroups(
                        groupConfigs.map((group) =>
                          group.groupId === groupConfig.groupId
                            ? { ...group, visible: checked }
                            : group,
                        ),
                      )
                    }
                  />
                  {t(navGroup.labelKey)}
                </label>
                <MoveButtons
                  index={groupIndex}
                  count={groupConfigs.length}
                  onMove={(direction) => setGroups(moveEntry(groupConfigs, groupIndex, direction))}
                />
              </div>
              <div className="divide-y">
                {groupConfig.items.map((itemConfig) => {
                  const navItem = section.items.find(
                    (item) => item.visibilityItemId === itemConfig.itemId,
                  );
                  if (!navItem) return null;
                  return (
                    <label
                      key={itemConfig.itemId}
                      className={cn(
                        "flex items-center gap-3 px-4 py-2 text-sm",
                        !groupConfig.visible && "opacity-50",
                      )}
                    >
                      <Switch
                        checked={itemConfig.visible}
                        disabled={!groupConfig.visible}
                        onCheckedChange={(checked) =>
                          setGroups(
                            groupConfigs.map((group) =>
                              group.groupId === groupConfig.groupId
                                ? {
                                    ...group,
                                    items: group.items.map((item) =>
                                      item.itemId === itemConfig.itemId
                                        ? { ...item, visible: checked }
                                        : item,
                                    ),
                                  }
                                : group,
                            ),
                          )
                        }
                      />
                      {t(navItem.labelKey)}
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  const homeTiles = featureVisibility.homeTiles;

  return (
    <PageContent title={t("settings.title")}>
      {/* Language settings */}
      <div className="mt-6">
        <h2 className="text-lg font-semibold mb-4">{t("settings.language")}</h2>
        <FieldGroup>
          <Field className="w-60">
            <FieldLabel>{t("settings.language")}</FieldLabel>
            <Select value={language} onValueChange={changeLanguage}>
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="de">Deutsch</SelectItem>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="fr">Français</SelectItem>
                <SelectItem value="it">Italiano</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </FieldGroup>
      </div>

      {/* Which areas and pages show up in the navigation, stored in this browser only */}
      <div className="mt-10 max-w-2xl space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">{t("settings.featureVisibility.title")}</h2>
            <p className="text-sm text-muted-foreground mt-1">
              {t("settings.featureVisibility.description")}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={resetFeatureVisibility}>
            {t("settings.featureVisibility.reset")}
          </Button>
        </div>

        <Alert>
          <Info />
          <AlertDescription>{t("settings.featureVisibility.browserOnlyNote")}</AlertDescription>
        </Alert>

        <div className="space-y-3">
          <h3 className="font-medium">{t("settings.featureVisibility.mainAreas")}</h3>
          <div className="bg-card rounded-xl border divide-y">
            {homeTiles.map((tileConfig, tileIndex) => {
              const navSection = SECTIONS.find((section) => section.homeTileId === tileConfig.id);
              if (!navSection) return null;
              const Icon = navSection.icon;
              return (
                <div
                  key={tileConfig.id}
                  className="flex items-center justify-between gap-2 px-4 py-2"
                >
                  <label className="flex items-center gap-3 text-sm">
                    <Switch
                      checked={tileConfig.visible}
                      onCheckedChange={(checked) =>
                        updateFeatureVisibility(
                          "homeTiles",
                          homeTiles.map((tile) =>
                            tile.id === tileConfig.id ? { ...tile, visible: checked } : tile,
                          ),
                        )
                      }
                    />
                    <Icon className="size-4" />
                    {t(navSection.labelKey)}
                  </label>
                  <MoveButtons
                    index={tileIndex}
                    count={homeTiles.length}
                    onMove={(direction) =>
                      updateFeatureVisibility(
                        "homeTiles",
                        moveEntry(homeTiles, tileIndex, direction),
                      )
                    }
                  />
                </div>
              );
            })}
          </div>
        </div>

        {renderAreaGroups("animalsGroups")}
        {renderAreaGroups("fieldCalendarGroups")}
      </div>
    </PageContent>
  );
}
