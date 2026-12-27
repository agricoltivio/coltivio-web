import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "./client";
import { ApiError } from "./apiError";

type WikiLocale = "de" | "en" | "it" | "fr";

export const wikiEntriesQueryOptions = (params?: {
  locale?: WikiLocale;
  categorySlug?: string;
  tagSlug?: string;
  search?: string;
}) =>
  queryOptions({
    queryKey: ["wiki", "entries", params],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/wiki", {
        params: { query: params },
      });
      if (response.error) throw new Error("Failed to fetch wiki entries");
      return response.data.data;
    },
  });


export const myWikiEntriesQueryOptions = () =>
  queryOptions({
    queryKey: ["wiki", "myEntries"],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/wiki/myEntries");
      if (response.error) throw new Error("Failed to fetch my wiki entries");
      return response.data.data;
    },
  });

export const myChangeRequestsQueryOptions = () =>
  queryOptions({
    queryKey: ["wiki", "myChangeRequests"],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/wiki/myChangeRequests");
      if (response.error) throw new Error("Failed to fetch my change requests");
      return response.data.data;
    },
  });

export const wikiCategoriesQueryOptions = () =>
  queryOptions({
    queryKey: ["wiki", "categories"],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/wiki/categories");
      if (response.error) throw new Error("Failed to fetch wiki categories");
      return response.data.data;
    },
  });

export const wikiTagsQueryOptions = () =>
  queryOptions({
    queryKey: ["wiki", "tags"],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/wiki/tags");
      if (response.error) throw new Error("Failed to fetch wiki tags");
      return response.data.data;
    },
  });

export const reviewQueueQueryOptions = () =>
  queryOptions({
    queryKey: ["wiki", "reviewQueue"],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/wiki/reviewQueue");
      if (response.error) throw new Error("Failed to fetch review queue");
      return response.data.data;
    },
  });

export const changeRequestByIdQueryOptions = (changeRequestId: string) =>
  queryOptions({
    queryKey: ["wiki", "changeRequests", changeRequestId],
    queryFn: async () => {
      const response = await apiClient.GET(
        "/v1/wiki/changeRequests/byId/{changeRequestId}",
        { params: { path: { changeRequestId } } },
      );
      if (response.error) throw new Error("Failed to fetch change request");
      return response.data.data;
    },
  });

export const changeRequestNotesQueryOptions = (changeRequestId: string) =>
  queryOptions({
    queryKey: ["wiki", "changeRequests", changeRequestId, "notes"],
    queryFn: async () => {
      const response = await apiClient.GET(
        "/v1/wiki/changeRequests/byId/{changeRequestId}/notes",
        { params: { path: { changeRequestId } } },
      );
      if (response.error) throw new Error("Failed to fetch notes");
      return response.data.data;
    },
  });

export const myChangeRequestDraftNotesQueryOptions = (changeRequestId: string) =>
  queryOptions({
    queryKey: ["wiki", "myChangeRequestDrafts", changeRequestId, "notes"],
    queryFn: async () => {
      const response = await apiClient.GET(
        "/v1/wiki/myChangeRequestDrafts/byId/{changeRequestId}/notes",
        { params: { path: { changeRequestId } } },
      );
      if (response.error) throw new Error("Failed to fetch draft CR notes");
      return response.data.data;
    },
  });

export const wikiEntryByIdQueryOptions = (entryId: string) =>
  queryOptions({
    queryKey: ["wiki", "byId", entryId],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/wiki/byId/{entryId}", {
        params: { path: { entryId } },
      });
      if (response.error) throw new Error("Failed to fetch wiki entry");
      return response.data.data;
    },
  });

/** Upload an attachment (image or PDF): get signed URL → PUT → register. The API checks type and size. */
export async function uploadWikiAttachment(entryId: string, file: File) {
  const signedUrlRes = await apiClient.POST("/v1/wiki/attachments/signedUrl", {
    body: { entryId, fileName: file.name },
  });
  if (signedUrlRes.error) throw new ApiError("Failed to get signed URL", signedUrlRes.error.code);
  const { signedUrl, path } = signedUrlRes.data.data;
  const putRes = await fetch(signedUrl, {
    method: "PUT",
    body: file,
    headers: { "Content-Type": file.type },
  });
  if (!putRes.ok) throw new Error("Failed to upload attachment");
  const registerRes = await apiClient.POST("/v1/wiki/attachments", {
    body: { entryId, storagePath: path, fileName: file.name },
  });
  if (registerRes.error) throw new ApiError("Failed to register attachment", registerRes.error.code);
  return registerRes.data.data;
}

export async function deleteWikiAttachment(attachmentId: string) {
  const response = await apiClient.DELETE("/v1/wiki/attachments/byId/{attachmentId}", {
    params: { path: { attachmentId } },
  });
  if (response.error) throw new ApiError("Failed to delete attachment", response.error.code);
}

/** Attachments added to public entries that wait for a moderator */
export const wikiPendingAttachmentsQueryOptions = () =>
  queryOptions({
    queryKey: ["wiki", "pendingAttachments"],
    queryFn: async () => {
      const response = await apiClient.GET("/v1/wiki/attachments/pending");
      if (response.error) throw new Error("Failed to fetch pending attachments");
      return response.data.data;
    },
  });

export async function approveWikiAttachment(attachmentId: string) {
  const response = await apiClient.POST("/v1/wiki/attachments/byId/{attachmentId}/approve", {
    params: { path: { attachmentId } },
  });
  if (response.error) throw new Error("Failed to approve attachment");
}

export async function rejectWikiAttachment(attachmentId: string) {
  const response = await apiClient.POST("/v1/wiki/attachments/byId/{attachmentId}/reject", {
    params: { path: { attachmentId } },
  });
  if (response.error) throw new Error("Failed to reject attachment");
}
