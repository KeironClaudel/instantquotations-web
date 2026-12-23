export type QuotationAttachment = {
  id: string;
  title: string;
  description: string | null;
  sizeBytes: number;
};

export type PreparationStage = "analyzing" | "compressing" | "preview";
export type AttachmentProgress = {
  stage: PreparationStage | "ready" | "uploading" | "attaching" | "saving" | "saved";
  percent: number;
};

export type AttachmentDraft = {
  key: string;
  id?: string;
  title: string;
  description: string;
  image?: string;
  originalBytes?: number;
  sizeBytes: number;
};
