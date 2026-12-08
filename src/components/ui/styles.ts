import { AlertCircle, Check, HelpCircle, X } from "lucide-react";

export type StatusKind = "PASS" | "PARTIAL" | "FAIL" | "UNKNOWN";

export const STATUS_MAP: Record<StatusKind, { cls: string; Icon: typeof Check }> = {
  PASS: { cls: "bg-plum text-lav", Icon: Check },
  PARTIAL: { cls: "bg-lav text-plum border border-purple", Icon: AlertCircle },
  FAIL: { cls: "bg-pink text-plum", Icon: X },
  UNKNOWN: { cls: "bg-white text-plum border border-dashed border-plum", Icon: HelpCircle },
};

const ALIAS_MAP: Record<string, StatusKind> = {
  PASS: "PASS",
  VERIFIED: "PASS",
  READY: "PASS",
  APPROVED: "PASS",
  RUNNING: "PASS",
  PARTIAL: "PARTIAL",
  NEEDS_REVIEW: "PARTIAL",
  PENDING_APPROVAL: "PARTIAL",
  BUILDING: "PARTIAL",
  FAIL: "FAIL",
  FAILED: "FAIL",
  DENIED: "FAIL",
  ERROR: "FAIL",
  UNKNOWN: "UNKNOWN",
  UNVERIFIED: "UNKNOWN",
  STOPPED: "UNKNOWN",
};

export function toStatusKind(status: string): StatusKind {
  if (status.startsWith("PASS")) return "PASS";
  return ALIAS_MAP[status.toUpperCase()] ?? "UNKNOWN";
}
