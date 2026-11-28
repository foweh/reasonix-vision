/** Types shared by the delegation foreman: classify, brief, artifacts, review, service. */

export type DelegationMode = "delegate" | "self";

export interface DelegationDecision {
  mode: DelegationMode;
  reason: string;
  worker?: "doubao";
}

export interface DelegationArtifact {
  path: string;
  content: string;
}

export interface DelegationCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface DelegationReview {
  passed: boolean;
  checks: DelegationCheck[];
  failures: string[];
  dir: string;
}

export interface DelegationResult {
  mode: DelegationMode;
  task: string;
  slug: string;
  worker?: "doubao";
  browserMode?: "chat" | "cloud";
  dir?: string;
  files: string[];
  checks: DelegationCheck[];
  passed: boolean;
  elapsedMs: number;
  text: string;
  reason?: string;
  commit?: string;
}
