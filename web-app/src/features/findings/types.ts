export const categoryMessages = {
  FIRE: "fire",
  ELECTRICAL: "electrical",
  MECHANICAL: "mechanical",
  ERGONOMIC: "ergonomic",
  STORAGE: "storage",
  CHEMICAL: "chemical",
  PPE: "ppe",
  HOUSEKEEPING: "housekeeping",
  OTHER: "other",
} as const;

type Category = keyof typeof categoryMessages;
export type BoundingBox = [number, number, number, number];

export interface HazardDetails {
  title: string;
  category: Category;
  observation: string;
  inference: string;
  box_2d: BoundingBox | null;
}

interface HazardSuggestion extends HazardDetails {
  suggested_priority: "high" | "medium" | "low" | "unknown";
  evidence_quality: "clear" | "partial" | "ambiguous";
  possible_consequences: string[];
}

export interface Finding {
  id: string;
  status: "DRAFT" | "OPEN" | "DISMISSED" | "CLOSED";
  suggestion: HazardSuggestion;
  review: HazardDetails | null;
  resolution: { evidence_photo_id: string } | null;
}

export interface PhotoAnalysis {
  model: string;
  result: {
    image_quality: "adequate" | "insufficient";
    summary: string;
    additional_evidence_required: string[];
    limitations: string[];
  };
  findings: Finding[];
}
