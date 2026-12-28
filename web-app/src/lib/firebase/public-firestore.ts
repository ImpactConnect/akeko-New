import type {
  MentorProfile,
  OpportunityItem,
  PlanAudience,
  SubscriptionPlan,
} from "@/types/models";

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "akeko-b7b96";
const BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

export interface PublicPricingCatalog {
  allPlans: SubscriptionPlan[];
  byAudience: Record<PlanAudience, SubscriptionPlan[]>;
  addonPlans: SubscriptionPlan[];
  studentStarterCredits: number;
  studentStarterVoiceTurns: number;
}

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

export function normalizePublicSubscriptionPlan(
  id: string,
  raw: Record<string, unknown>
): SubscriptionPlan {
  const rawAudience = String(raw.audience || raw.plan_type || "student").toLowerCase();
  const audience: PlanAudience =
    rawAudience === "parent" || rawAudience === "family" || rawAudience === "family_pool"
      ? "parent"
      : rawAudience === "institution" ||
          rawAudience === "school" ||
          rawAudience === "institution_termly"
        ? "institution"
        : rawAudience === "sponsor"
          ? "sponsor"
          : rawAudience === "addon" || rawAudience === "add_on"
            ? "addon"
            : "student";

  const featuresRaw = Array.isArray(raw.display_features)
    ? raw.display_features
    : Array.isArray(raw.features)
      ? raw.features
      : [];

  return {
    id,
    name: String(raw.name || "Akeko+ Plan"),
    slug: raw.slug ? String(raw.slug) : id,
    description: raw.description ? String(raw.description) : undefined,
    audience,
    tier_level: Number(raw.tier_level ?? 1),
    billing_cycle: String(raw.billing_cycle || "monthly"),
    validity_days: Number(raw.validity_days || 30),
    price_ngn: Number(raw.price_ngn ?? raw.price ?? 0),
    currency: String(raw.currency || "NGN").toUpperCase(),
    paystack_plan_code: raw.paystack_plan_code ? String(raw.paystack_plan_code) : undefined,
    fair_use_unlimited_text: Boolean(raw.fair_use_unlimited_text || raw.is_unlimited),
    is_unlimited: Boolean(raw.is_unlimited),
    seat_config:
      raw.seat_config && typeof raw.seat_config === "object"
        ? (raw.seat_config as SubscriptionPlan["seat_config"])
        : { max_student_seats: Number(raw.seat_allowance || 1) },
    quotas:
      raw.quotas && typeof raw.quotas === "object"
        ? (raw.quotas as SubscriptionPlan["quotas"])
        : {
            monthly_ai_credits: Number(raw.credits || 0),
            monthly_voice_turns: 0,
            daily_voice_turn_cap: 0,
            monthly_hd_images: 0,
            daily_hd_image_cap: 0,
          },
    addon_grants:
      raw.addon_grants && typeof raw.addon_grants === "object"
        ? (raw.addon_grants as SubscriptionPlan["addon_grants"])
        : undefined,
    entitlements:
      raw.entitlements && typeof raw.entitlements === "object"
        ? (raw.entitlements as Record<string, boolean>)
        : undefined,
    display_features: featuresRaw.map((f) => String(f)).filter(Boolean),
    is_popular: Boolean(raw.is_popular ?? raw.popular),
    is_public: raw.is_public !== false,
    active: raw.active !== false,
    sort_order: Number(raw.sort_order ?? 50),
  };
}

export function groupSubscriptionPlans(
  docsList: SubscriptionPlan[],
  studentStarterCredits = 50,
  studentStarterVoiceTurns = 5
): PublicPricingCatalog {
  const sorted = [...docsList].sort((a, b) => {
    const so = (a.sort_order ?? 50) - (b.sort_order ?? 50);
    return so !== 0 ? so : a.price_ngn - b.price_ngn;
  });

  const byAudience: Record<PlanAudience, SubscriptionPlan[]> = {
    student: [],
    parent: [],
    institution: [],
    sponsor: [],
    addon: [],
  };

  for (const plan of sorted) {
    byAudience[plan.audience].push(plan);
  }

  return {
    allPlans: sorted,
    byAudience,
    addonPlans: byAudience.addon,
    studentStarterCredits,
    studentStarterVoiceTurns,
  };
}

async function fetchCollectionViaRest(
  collectionName: string,
  timeoutMs: number
): Promise<SubscriptionPlan[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE_URL}/${collectionName}?pageSize=100`, {
      next: { revalidate: 300 },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }>;
    };
    if (!json.documents || json.documents.length === 0) return [];

    return json.documents
      .map((d) => {
        const raw = unwrapDoc(d);
        return normalizePublicSubscriptionPlan(String(raw.id || ""), raw);
      })
      .filter((p) => p.active !== false && p.is_public !== false);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPublicSubscriptionPlans(
  timeoutMs = 7000
): Promise<PublicPricingCatalog> {
  let plans = await fetchCollectionViaRest("subscription_plans", timeoutMs);
  if (plans.length === 0) {
    plans = await fetchCollectionViaRest("credit_plans", timeoutMs);
  }
  return groupSubscriptionPlans(plans, 50, 5);
}
