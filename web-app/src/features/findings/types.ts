export const categoryLabels = {
  FIRE: "Incendios y evacuación",
  ELECTRICAL: "Eléctrico",
  MECHANICAL: "Mecánico",
  ERGONOMIC: "Ergonómico",
  STORAGE: "Almacenamiento",
  CHEMICAL: "Químico",
  PPE: "Equipos de protección personal",
  HOUSEKEEPING: "Orden y limpieza",
  OTHER: "Otro",
} as const;

type Category = keyof typeof categoryLabels;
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
