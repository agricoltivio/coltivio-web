import { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import {
  headingsPlugin,
  listsPlugin,
  quotePlugin,
  thematicBreakPlugin,
  markdownShortcutPlugin,
  toolbarPlugin,
  UndoRedo,
  BoldItalicUnderlineToggles,
  BlockTypeSelect,
  CreateLink,
  linkPlugin,
  linkDialogPlugin,
  tablePlugin,
  InsertTable,
  codeBlockPlugin,
  codeMirrorPlugin,
  InsertCodeBlock,
  imagePlugin,
} from "@mdxeditor/editor";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { MarkdownImageUploadButton } from "@/components/MarkdownImageUploadButton";
import "@mdxeditor/editor/style.css";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  wikiCategoriesQueryOptions,
  wikiTagsQueryOptions,
} from "@/api/wiki.queries";
import { apiClient } from "@/api/client";
import type { WikiEntry, WikiCategory, WikiTag } from "@/api/types";
import { DiscardChangesPrompt } from "@/components/DiscardChangesPrompt";
import { WikiAttachmentsEditor } from "./WikiAttachmentsEditor";
import type { WikiAttachment } from "./WikiAttachments";

const LOCALES = ["de", "en", "it", "fr"] as const;
type Locale = (typeof LOCALES)[number];

export interface WikiEntryFormData {
  // Pre-generated UUID so images can be uploaded before the entry is saved
  entryId: string;
  categoryId: string;
  tagIds: string[];
  translations: {
    locale: Locale;
    title: string;
    body: string;
  }[];
}

export interface WikiEntryFormProps {
  entry?: WikiEntry;
  onSubmit: (data: WikiEntryFormData) => void;
  isSubmitting?: boolean;
}

export function WikiEntryForm({
  entry,
  onSubmit,
  isSubmitting = false,
}: WikiEntryFormProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.slice(0, 2);
  const queryClient = useQueryClient();
  const [newTagName, setNewTagName] = useState("");

  const categoriesQuery = useQuery(wikiCategoriesQueryOptions());
  const tagsQuery = useQuery(wikiTagsQueryOptions());

  const categories = categoriesQuery.data?.result ?? [];
  const allTags = tagsQuery.data?.result ?? [];

  const defaultTranslations = LOCALES.map((locale) => {
    const existing = entry?.translations.find((tr) => tr.locale === locale);
    return { locale, title: existing?.title ?? "", body: existing?.body ?? "" };
  });

  // Use the existing entry ID or pre-generate one so images and attachments can be uploaded before save.
  // In state, so every render (and so every upload) uses the same id as the saved entry.
  const [entryId] = useState(() => entry?.id ?? crypto.randomUUID());
  const [attachments, setAttachments] = useState<WikiAttachment[]>(
    entry?.attachments ?? [],
  );

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    formState: { isDirty },
  } = useForm<WikiEntryFormData>({
    defaultValues: {
      entryId,
      categoryId: entry?.categoryId ?? "",
      tagIds: entry?.tags.map((t) => t.tagId) ?? [],
      translations: defaultTranslations,
    },
  });

  // file is already processed (HEIC converted, resized, compressed) by the caller
  async function handleImageUpload(file: File): Promise<string> {
    const signedUrlRes = await apiClient.POST("/v1/wiki/images/signedUrl", {
      body: { entryId, filename: file.name },
    });
    if (signedUrlRes.error) throw new Error("Failed to get signed URL");
    const { signedUrl, path } = signedUrlRes.data.data;

    const uploadRes = await fetch(signedUrl, {
      method: "PUT",
      body: file,
      headers: { "Content-Type": file.type },
    });
    if (!uploadRes.ok) throw new Error("Image upload failed");

    const registerRes = await apiClient.POST("/v1/wiki/images", {
      body: { entryId, storagePath: path },
    });
    if (registerRes.error) throw new Error("Failed to register image");
    return registerRes.data.data.publicUrl;
  }

  const tagIds = watch("tagIds");

  // Create a new tag on the fly and add its id to the selection
  const createTagMutation = useMutation({
    mutationFn: async (name: string) => {
      const slug = name
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9-]/g, "");
      const response = await apiClient.POST("/v1/wiki/tags", {
        body: { name, slug },
      });
      if (response.error) throw new Error("Failed to create tag");
      return response.data.data;
    },
    onSuccess: (newTag) => {
      queryClient.invalidateQueries({ queryKey: ["wiki", "tags"] });
      setValue("tagIds", [...tagIds, newTag.id], { shouldDirty: true });
      setNewTagName("");
    },
  });

  function toggleTag(tagId: string) {
    if (tagIds.includes(tagId)) {
      setValue(
        "tagIds",
        tagIds.filter((id) => id !== tagId),
        { shouldDirty: true },
      );
    } else {
      setValue("tagIds", [...tagIds, tagId], { shouldDirty: true });
    }
  }

  function handleAddTag() {
    const name = newTagName.trim();
    if (!name) return;
    const existing = allTags.find(
      (tag) => tag.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) {
      if (!tagIds.includes(existing.id)) {
        setValue("tagIds", [...tagIds, existing.id], { shouldDirty: true });
      }
      setNewTagName("");
    } else {
      createTagMutation.mutate(name);
    }
  }

  // Resolve category name for display using current i18n language
  function getCategoryName(category: WikiCategory) {
    return (
      category.translations.find((tr) => tr.locale === lang)?.name ??
      category.slug
    );
  }

  function getTagById(id: string): WikiTag | undefined {
    return allTags.find((tag) => tag.id === id);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="max-w-3xl space-y-6">
      {/* Category */}
      <FieldGroup>
        <Field className="max-w-56">
          <FieldLabel htmlFor="categoryId">{t("wiki.category")}</FieldLabel>
          <Controller
            name="categoryId"
            control={control}
            rules={{ required: true }}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="categoryId" className="w-full">
                  <SelectValue placeholder="-" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {getCategoryName(cat)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
      </FieldGroup>

      {/* Tags */}
      <FieldGroup>
        <Field>
          <FieldLabel optional>{t("wiki.tags")}</FieldLabel>
          <div className="flex flex-wrap gap-2 mb-2">
            {allTags.map((tag) => (
              <Badge
                key={tag.id}
                variant={tagIds.includes(tag.id) ? "default" : "outline"}
                className="cursor-pointer select-none"
                onClick={() => toggleTag(tag.id)}
              >
                {tag.name}
              </Badge>
            ))}
          </div>
          <div className="flex gap-2 mt-1">
            <Input
              type="text"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddTag();
                }
              }}
              placeholder={t("wiki.newTag")}
              className="max-w-48"
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleAddTag}
              disabled={createTagMutation.isPending}
            >
              {t("wiki.addTag")}
            </Button>
          </div>
          {/* Selected tags summary */}
          {tagIds.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-2">
              {tagIds.map((id) => {
                const tag = getTagById(id);
                return tag ? (
                  <Badge key={id} variant="secondary" className="gap-1">
                    {tag.name}
                    <button
                      type="button"
                      onClick={() => toggleTag(id)}
                      className="ml-1 hover:text-destructive"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ) : null;
              })}
            </div>
          )}
        </Field>
      </FieldGroup>

      {/* Translations — one tab per locale */}
      <div>
        <p className="text-sm font-medium mb-2">{t("wiki.translations")}</p>
        <Tabs defaultValue="de">
          <TabsList>
            {LOCALES.map((locale) => (
              <TabsTrigger key={locale} value={locale}>
                {locale.toUpperCase()}
              </TabsTrigger>
            ))}
          </TabsList>
          {LOCALES.map((locale, idx) => (
            <TabsContent key={locale} value={locale} className="mt-4 space-y-4">
              <Field>
                <FieldLabel htmlFor={`title-${locale}`}>
                  {t("wiki.title_field")}
                </FieldLabel>
                <Input
                  id={`title-${locale}`}
                  type="text"
                  {...register(`translations.${idx}.title` as const)}
                />
              </Field>
              <Field>
                <FieldLabel>{t("wiki.body")}</FieldLabel>
                <Controller
                  name={`translations.${idx}.body` as const}
                  control={control}
                  render={({ field }) => (
                    <div className="border rounded-md overflow-hidden">
                      <MarkdownEditor
                        key={`${locale}-${entry?.id ?? "new"}`}
                        markdown={field.value}
                        onChange={field.onChange}
                        plugins={[
                          headingsPlugin(),
                          listsPlugin(),
                          quotePlugin(),
                          thematicBreakPlugin(),
                          linkPlugin(),
                          linkDialogPlugin(),
                          tablePlugin(),
                          codeBlockPlugin({ defaultCodeBlockLanguage: "" }),
                          codeMirrorPlugin({
                            codeBlockLanguages: {
                              "": "Plain",
                              js: "JavaScript",
                              ts: "TypeScript",
                              py: "Python",
                              bash: "Bash",
                            },
                          }),
                          imagePlugin(),
                          markdownShortcutPlugin(),
                          toolbarPlugin({
                            toolbarContents: () => (
                              <>
                                <UndoRedo />
                                <BoldItalicUnderlineToggles />
                                <BlockTypeSelect />
                                <CreateLink />
                                <InsertTable />
                                <InsertCodeBlock />
                                <MarkdownImageUploadButton
                                  onUpload={handleImageUpload}
                                />
                              </>
                            ),
                          }),
                        ]}
                      />
                    </div>
                  )}
                />
              </Field>
            </TabsContent>
          ))}
        </Tabs>
      </div>

      {/* Shared by all languages, saved right away */}
      <WikiAttachmentsEditor
        entryId={entryId}
        attachments={attachments}
        onChange={setAttachments}
      />

      <div className="flex justify-end gap-3 pt-2">
        <Button type="submit" disabled={isSubmitting}>
          {t("common.save")}
        </Button>
      </div>
      <DiscardChangesPrompt when={isDirty} />
    </form>
  );
}
