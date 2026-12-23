export type QuotationAttachment = {
  sectionId?: string;
  keepOriginalResolution?: boolean;
  id: string;
  title: string;
  description: string | null;
  sizeBytes: number;
};

export type PreparationStage = "analyzing" | "compressing" | "preserving" | "preview";
export type AttachmentProgress = {
  stage: PreparationStage | "ready" | "uploading" | "attaching" | "saving" | "saved";
  percent: number;
};

export type AttachmentDraft = {
  sectionId?: string;
  keepOriginalResolution?: boolean;
  key: string;
  id?: string;
  title: string;
  description: string;
  image?: string;
  originalBytes?: number;
  sizeBytes: number;
};
