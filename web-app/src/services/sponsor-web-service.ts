"use client";

import { callCloudFunction } from "@/lib/firebase/client";

export interface SponsorCodeMetric {
  code: string;
  sponsorName: string;
  creditsPerUse: number;
  usedCount: number;
  maxUses: number;
  active: boolean;
  expiryIso: string | null;
}

export interface SponsorBeneficiaryItem {
  uid: string;
  fullName: string;
  email: string;
  educationLevel: string;
  currentClass: string;
  codesRedeemed: string[];
  creditsGranted: number;
  redeemedAtMs: number;
  aiCredits: number;
  completedExams: number;
  avgExamPercent: number | null;
  lastActiveMs: number;
}

export interface SponsorImpactDashboardData {
  ok: boolean;
  codes: SponsorCodeMetric[];
  beneficiaries: SponsorBeneficiaryItem[];
  summary: {
    activeCodes: number;
    totalSeats: number;
    totalRedemptions: number;
    totalBeneficiaries: number;
    activeLast7Days: number;
    totalExamsCompleted: number;
    cohortAvgPercent: number | null;
    totalCreditsDistributed: number;
  };
}

export async function fetchSponsorImpactDashboard(): Promise<SponsorImpactDashboardData> {
  const fn = callCloudFunction<Record<string, never>, SponsorImpactDashboardData>(
    "getSponsorImpactDashboard"
  );
  const res = await fn({});
  return res.data;
}

export async function callBroadcastSponsorMessage(payload: {
  title: string;
  body: string;
  targetUids?: string[];
}): Promise<{ ok: boolean; sentCount: number }> {
  const fn = callCloudFunction<typeof payload, { ok: boolean; sentCount: number }>(
    "broadcastSponsorMessage"
  );
  const res = await fn(payload);
  return res.data;
}

export async function fetchSponsorBeneficiaryWeaknesses(studentUid: string): Promise<{
  weaknesses: Array<{ subject: string; topic: string; scorePercent: number }>;
  strengths: Array<{ subject: string; topic: string; scorePercent: number }>;
}> {
  const fn = callCloudFunction<
    { studentUid: string },
    {
      ok: boolean;
      weaknesses: Array<{ subject: string; topic: string; scorePercent: number }>;
      strengths: Array<{ subject: string; topic: string; scorePercent: number }>;
    }
  >("getSponsorBeneficiaryWeaknesses");
  const res = await fn({ studentUid });
  return {
    weaknesses: res.data?.weaknesses || [],
    strengths: res.data?.strengths || [],
  };
}

export function buildSponsorImpactCsv(
  sponsorName: string,
  beneficiaries: SponsorBeneficiaryItem[]
): string {
  const esc = (v: string | number) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    "Sponsor",
    "Beneficiary Name",
    "Email",
    "Stage",
    "Class / Level",
    "Codes Redeemed",
    "Credits Granted",
    "Current AI Credits",
    "Completed CBT Mocks",
    "Avg CBT Score (%)",
    "Last Active",
  ];
  const rows = beneficiaries.map((b) => [
    sponsorName,
    b.fullName,
    b.email,
    b.educationLevel,
    b.currentClass || "-",
    b.codesRedeemed.join(" | "),
    b.creditsGranted,
    b.aiCredits,
    b.completedExams,
    b.avgExamPercent !== null ? `${b.avgExamPercent}%` : "N/A",
    b.lastActiveMs ? new Date(b.lastActiveMs).toISOString().slice(0, 10) : "Never",
  ]);
  return [header, ...rows].map((r) => r.map(esc).join(",")).join("\n");
}
