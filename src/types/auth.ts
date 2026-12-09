export interface AuthUser {
  id: number;
  email: string;
  role: string;
  permission: "view" | "edit" | string;
  project_code: string | null;
  project_codes: string[];
  project_ids: number[] | null;
}

export interface ProjectInfo {
  id: number;
  project_code: string;
  project_name: string;
  farmer_id: string | null;
  parcel_id: string | null;
}

export interface BucketKmlFile {
  name: string;
  gcsPath: string;
  size: number;
  updated: string | null;
  savedBy: string | null;
  featureCount: number | null;
  approvedCount: number | null;
  notApprovedCount: number | null;
  pendingCount: number | null;
}

export interface HistoryEntry {
  id: number;
  user_id: number;
  user_email: string;
  user_role: string | null;
  project_code: string | null;
  file_name: string | null;
  parcel_name: string | null;
  parcel_id: string | null;
  action_type: string;
  details: string | null;
  before_value: string | null;
  after_value: string | null;
  created_at: string;
}
