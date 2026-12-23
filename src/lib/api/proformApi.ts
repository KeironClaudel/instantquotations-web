import axios, { type AxiosProgressEvent } from "axios";
import type { AttachmentDraft } from "@/types/quotationAttachment";
import { attachmentBody } from "@/lib/api/attachmentBody";
import { apiClient } from "@/lib/api/apiClient";
import { enqueueRequest } from "@/lib/offline/requestQueue";
import type { CreateProformRequest, CreateProformResult } from "@/types/proform";

type CreateProformQueueContext = {
  companyId: string;
  userId: string;
};

type UploadListener = (event: AxiosProgressEvent) => void;

type CreateProformOptions = {
  onUploadProgress?: UploadListener;
  attachments?: AttachmentDraft[];
  queueContext?: CreateProformQueueContext;
};

function shouldQueueRequest(error: unknown): boolean {
  if (!axios.isAxiosError(error)) {
    return typeof navigator !== "undefined" && !navigator.onLine;
  }

  if (error.response) {
    return false;
  }

  return error.code === "ERR_NETWORK" || (typeof navigator !== "undefined" && !navigator.onLine);
}

function buildCreateProformUrl(): string {
  const baseUrl = apiClient.defaults.baseURL;

  if (!baseUrl) {
    throw new Error("API base URL is not configured for queued proform creation.");
  }

  if (baseUrl.startsWith("/")) {
    if (typeof window === "undefined") {
      throw new Error("Window origin is not available for queued proform creation.");
    }

    return new URL("/api/proforms", window.location.origin).toString();
  }

  return new URL("/api/proforms", baseUrl).toString();
}

export async function updateProform(
  id: string,
  version: string,
  quotation: CreateProformRequest,
  attachments?: AttachmentDraft[],
  onUploadProgress?: UploadListener,
): Promise<void> {
  if (attachments) {
    await apiClient.put("/api/Proforms/" + id + "/with-attachments", attachmentBody(quotation, attachments, version), { onUploadProgress });
    return;
  }
  await apiClient.put("/api/Proforms/" + id, { version, quotation });
}

export async function createProform(
  request: CreateProformRequest,
  options?: CreateProformOptions,
): Promise<CreateProformResult> {
  // The existing background queue only supports JSON. Retain binary drafts on failure.
  if (options?.attachments?.length) {
    const { data } = await apiClient.post("/api/Proforms/with-attachments", attachmentBody(request, options.attachments), {
      onUploadProgress: options.onUploadProgress,
    });
    return { type: "created", response: data };
  }
  try {
    const { data } = await apiClient.post("/api/proforms", request);

    return {
      type: "created",
      response: data,
    };
  } catch (error) {
    if (!options?.queueContext || !shouldQueueRequest(error)) {
      throw error;
    }

    const queuedRequest = await enqueueRequest({
      kind: "create-proform",
      url: buildCreateProformUrl(),
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
      companyId: options.queueContext.companyId,
      userId: options.queueContext.userId,
    });

    return {
      type: "queued",
      queueId: queuedRequest.id,
    };
  }
}
