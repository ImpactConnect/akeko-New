import type { MentorProfile, OpportunityItem } from "@/types/models";

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "akeko-b7b96";
const BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

type FirestoreValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
};

function unwrapValue(val?: FirestoreValue): unknown {
  if (!val) return undefined;
  if (val.stringValue !== undefined) return val.stringValue;
  if (val.integerValue !== undefined) return Number(val.integerValue);
  if (val.doubleValue !== undefined) return val.doubleValue;
  if (val.booleanValue !== undefined) return val.booleanValue;
  if (val.timestampValue !== undefined) return val.timestampValue;
  if (val.nullValue !== undefined) return null;
  if (val.arrayValue) {
    return (val.arrayValue.values || []).map((v) => unwrapValue(v));
  }
  if (val.mapValue?.fields) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields)) {
      out[k] = unwrapValue(v);
    }
    return out;
  }
  return undefined;
}

function unwrapDoc(doc: { name: string; fields?: Record<string, FirestoreValue> }) {
  const id = doc.name.split("/").pop() || "";
  const data: Record<string, unknown> = { id };
  if (doc.fields) {
    for (const [k, v] of Object.entries(doc.fields)) {
      data[k] = unwrapValue(v);
    }
  }
  return data;
}

function toStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === "string" && val.trim()) {
    return val
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export async function fetchPublicOpportunities(limitCount = 100): Promise<OpportunityItem[]> {
  try {
    const res = await fetch(`${BASE_URL}/opportunities?pageSize=${limitCount}`, {
      next: { revalidate: 120 },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }>;
    };
    if (!json.documents || json.documents.length === 0) return [];

    const mapped = json.documents
      .map((d) => {
        const raw = unwrapDoc(d);
        const status = raw.status !== undefined && raw.status !== null ? String(raw.status) : "";
        const fundType = (raw.fundType || raw.fundingType || "") as string;
        const level = (raw.level || raw.eligibilityLevel || raw.degreeLevel || "") as string;
        const type = (raw.type || raw.category || "") as string;
        const fieldList = toStringArray(raw.field ?? raw.fields ?? raw.fieldOfStudy);
        const createdIso = (raw.createdAt || raw.postedAt || null) as string | null;

        return {
          id: String(raw.id || ""),
          title: String(raw.title || "Untitled Opportunity"),
          description: String(raw.description || raw.summary || ""),
          organization: (raw.organization || raw.institution || "") as string,
          institution: raw.institution as string | undefined,
          country: (raw.country || "") as string,
          location: (raw.location || "") as string,
          category: (raw.category || type) as string,
          type,
          degreeLevel: level,
          level,
          fundingType: fundType,
          fundType,
          amount: raw.amount ? String(raw.amount) : undefined,
          fieldOfStudy: fieldList,
          field: fieldList,
          deadline: (raw.deadline as string | undefined) || null,
          applicationLink: raw.applicationLink as string | undefined,
          thumbnailUrl: raw.thumbnailUrl as string | undefined,
          viewCount: typeof raw.viewCount === "number" ? raw.viewCount : 0,
          featured: Boolean(raw.featured),
          status,
          createdAt: createdIso,
        };
      })
      .filter((item) => !item.status || item.status === "active");

    // Sort newest first by createdAt/postedAt
    mapped.sort((a, b) => {
      const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
      const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });

    return mapped;
  } catch {
    return [];
  }
}

export async function fetchPublicMentors(limitCount = 100): Promise<MentorProfile[]> {
  try {
    const res = await fetch(`${BASE_URL}/mentors?pageSize=${limitCount}`, {
      next: { revalidate: 120 },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }>;
    };
    if (!json.documents || json.documents.length === 0) return [];

    return json.documents
      .map((d) => {
        const raw = unwrapDoc(d);
        const status = raw.status !== undefined && raw.status !== null ? String(raw.status) : "";
        const isActive = raw.isActive !== false;
        const verified = status ? status === "approved" : raw.verified !== false;
        const fieldsOfExpertise = toStringArray(
          raw.fieldsOfExpertise ?? raw.expertise ?? raw.mentorshipFocus
        );
        const mentorshipFocus = toStringArray(raw.mentorshipFocus);
        const photoUrl = (raw.photoUrl || raw.profileImage || raw.photoURL || "") as string;
        const yearsVal =
          raw.yearsOfExperience ?? raw.yearsExperience ?? raw.experienceRange ?? undefined;

        return {
          id: String(raw.id || ""),
          userId: raw.userId as string | undefined,
          fullName: String(raw.fullName || raw.name || "Verified Mentor"),
          title: (raw.currentJobTitle ||
            raw.professionalField ||
            raw.professionalBackground ||
            raw.title ||
            raw.careerLevel ||
            "Industry Mentor") as string,
          currentJobTitle: raw.currentJobTitle ? String(raw.currentJobTitle) : undefined,
          professionalField: raw.professionalField ? String(raw.professionalField) : undefined,
          company: (raw.company || raw.organization || "") as string,
          bio: String(raw.bio || ""),
          expertise:
            fieldsOfExpertise.length > 0
              ? fieldsOfExpertise
              : raw.professionalField
                ? [String(raw.professionalField)]
                : [],
          fieldsOfExpertise,
          mentorshipFocus,
          yearsExperience: yearsVal as number | string | undefined,
          yearsOfExperience: yearsVal as number | string | undefined,
          country: (raw.country || "") as string,
          profileImage: photoUrl || undefined,
          photoUrl: photoUrl || undefined,
          verified,
          status: status || undefined,
          isActive,
          rating: typeof raw.rating === "number" ? raw.rating : undefined,
          totalReviews: typeof raw.totalReviews === "number" ? raw.totalReviews : undefined,
          sessionsCompleted:
            typeof raw.sessionsCompleted === "number"
              ? raw.sessionsCompleted
              : typeof raw.totalMentees === "number"
                ? raw.totalMentees
                : undefined,
          totalMentees: typeof raw.totalMentees === "number" ? raw.totalMentees : undefined,
        };
      })
      .filter((m) => m.isActive !== false && m.verified);
  } catch {
    return [];
  }
}
