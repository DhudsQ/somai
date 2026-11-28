export interface Catalog {
  company: string;
  site: string;
  region: string;
  activity: string;
  areas: { id: string; name: string }[];
}

export interface Inspection {
  id: string;
  area_id: string;
  inspected_on: string;
  description: string | null;
}

export interface Photo {
  id: string;
  width: number;
  height: number;
  created_at: string;
}

export interface InspectionDetail extends Inspection {
  photos: Photo[];
}
