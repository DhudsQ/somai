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
  suggested_controls: string[];
}

export type DeliveryState = "PENDING" | "SENDING" | "SENT" | "FAILED" | "NEEDS_SETUP"
  | "WAITING_CONTACTS" | "UNCERTAIN" | "SKIPPED";

export interface AlertDelivery {
  channel: "jira" | "gmail";
  state: DeliveryState;
}

export interface Finding {
  id: string;
  status: "DRAFT" | "OPEN" | "DISMISSED" | "CLOSED";
  suggestion: HazardSuggestion;
  review: HazardDetails | null;
  resolution: { evidence_photo_id: string } | null;
  jira_issue: { site: string; issue_key: string | null; done: boolean } | null;
  alert_deliveries: AlertDelivery[];
}

export interface PhotoAnalysis {
  model: string;
  area_id: string;
  result: {
    image_quality: "adequate" | "insufficient";
    work_area_id: string;
    summary: string;
    hazards: HazardSuggestion[];
    additional_evidence_required: string[];
    limitations: string[];
    requires_human_review: true;
  };
  findings: Finding[];
}
