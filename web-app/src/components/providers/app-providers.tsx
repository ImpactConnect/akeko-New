"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ThemeProvider } from "next-themes";
import {
  onAuthStateChanged,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb } from "@/lib/firebase/client";
import { NetworkStatusBanner } from "@/components/ui/network-status-banner";
import type { AkekoUser, UserRole } from "@/types/models";

const CompleteRegistrationDialog = dynamic(
  () =>
    import("@/components/auth/complete-registration-dialog").then(
      (m) => m.CompleteRegistrationDialog
    ),
  { ssr: false }
);

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: AkekoUser | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  firebaseUser: null,
  profile: null,
  loading: true,
  signOut: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

function toStrArray(val: unknown): string[] {
  return Array.isArray(val) ? val.map((v) => String(v).trim()).filter(Boolean) : [];
}

function AuthProviderInner({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<AkekoUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const auth = getFirebaseAuth();
    const db = getFirebaseDb();
    let unsubscribeProfile: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }

      if (!user) {
        setProfile(null);
        setLoading(false);
        return;
      }

      const userRef = doc(db, "users", user.uid);
      unsubscribeProfile = onSnapshot(
        userRef,
        (snap) => {
          const data = snap.data() || {};
          setProfile({
            uid: user.uid,
            fullName:
              (data.fullName as string) ||
              (data.displayName as string) ||
              user.displayName ||
              "Akeko Scholar",
            displayName: (data.displayName as string) || user.displayName || undefined,
            email: (data.email as string) || user.email || "",
            role: ((data.role as string)?.toLowerCase() as UserRole) || "student",
            // Location
            country: data.country as string | undefined,
            state: data.state as string | undefined,
            city: data.city as string | undefined,
            // Education Level & Preferences
            educationLevel: data.educationLevel as string | undefined,
            preferredLanguage: (data.preferredLanguage as string) || "en",
            dailyStudyGoalMins:
              typeof data.dailyStudyGoalMins === "number" ? data.dailyStudyGoalMins : undefined,
            // Secondary fields
            currentClass: data.currentClass as string | undefined,
            academicStream: data.academicStream as string | undefined,
            currentSubjects: toStrArray(data.currentSubjects),
            careerPathChoice: data.careerPathChoice as string | undefined,
            targetExams: toStrArray(data.targetExams),
            targetExamYear: data.targetExamYear as string | undefined,
            // Tertiary fields
            institution: data.institution as string | undefined,
            institutionType: data.institutionType as string | undefined,
            discipline: (data.discipline as string) || (data.course as string) || undefined,
            course: (data.course as string) || (data.discipline as string) || undefined,
            currentLevel: data.currentLevel as string | undefined,
            currentCourses: toStrArray(data.currentCourses),
            specialization: data.specialization as string | undefined,
            expectedGraduationYear: data.expectedGraduationYear as string | undefined,
            lookingFor: toStrArray(data.lookingFor),
            // Graduate fields
            highestQualification: data.highestQualification as string | undefined,
            primaryGoal: data.primaryGoal as string | undefined,
            skills: toStrArray(data.skills),
            currentJobTitle: data.currentJobTitle as string | undefined,
            currentCompany: data.currentCompany as string | undefined,
            employmentStatus: data.employmentStatus as string | undefined,
            yearsOfExperience: data.yearsOfExperience as string | undefined,
            targetRole: data.targetRole as string | undefined,
            targetCountries: toStrArray(data.targetCountries),
            targetPostgradExams: toStrArray(data.targetPostgradExams),
            // Meta
            phone: data.phone as string | undefined,
            bio: data.bio as string | undefined,
            profileImage:
              (data.profileImage as string) ||
              (data.photoURL as string) ||
              user.photoURL ||
              undefined,
            verified: Boolean(data.verified),
            ai_credits: typeof data.ai_credits === "number" ? data.ai_credits : 0,
            org_credits: typeof data.org_credits === "number" ? data.org_credits : 0,
            is_unlimited: Boolean(data.is_unlimited || data.ai_unlimited),
            profileCompleted: Boolean(data.profileCompleted),
            onboardingCompleted: Boolean(data.onboardingCompleted),
            roleSelectedAtSignup:
              data.roleSelectedAtSignup !== undefined ? Boolean(data.roleSelectedAtSignup) : Boolean(data.role),
            isSponsor: Boolean(data.isSponsor),
            organizationName: data.organizationName as string | undefined,
            // Role-specific fields
            relationship: data.relationship as string | undefined,
            wardCount: typeof data.wardCount === "number" ? data.wardCount : undefined,
            adminTitle: data.adminTitle as string | undefined,
            sponsorType: data.sponsorType as string | undefined,
            targetFocus: data.targetFocus as string | undefined,
            targetCohortSize:
              typeof data.targetCohortSize === "number" ? data.targetCohortSize : undefined,
            jobTitle: data.jobTitle as string | undefined,
            expertiseDomain: data.expertiseDomain as string | undefined,
            yearsExperience:
              typeof data.yearsExperience === "number" ? data.yearsExperience : undefined,
            notificationPreferences:
              data.notificationPreferences && typeof data.notificationPreferences === "object"
                ? (data.notificationPreferences as Record<string, boolean>)
                : undefined,
            institutionId: data.institutionId as string | undefined,
            classId: data.classId as string | undefined,
            managedByParentId: data.managedByParentId as string | undefined,
          });
          setLoading(false);
        },
        () => {
          setProfile({
            uid: user.uid,
            fullName: user.displayName || "Akeko Scholar",
            email: user.email || "",
            role: "student",
            profileImage: user.photoURL || undefined,
            ai_credits: 0,
            roleSelectedAtSignup: false,
          });
          setLoading(false);
        }
      );
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, []);

  const signOut = async () => {
    await firebaseSignOut(getFirebaseAuth());
  };

  return (
    <AuthContext.Provider value={{ firebaseUser, profile, loading, signOut }}>
      {children}
      <NetworkStatusBanner />
      {!loading && firebaseUser && profile && (
        <CompleteRegistrationDialog
          uid={firebaseUser.uid}
          profile={profile}
          onSignOut={signOut}
        />
      )}
    </AuthContext.Provider>
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      storageKey="akeko-theme-v2"
      disableTransitionOnChange
    >
      <AuthProviderInner>{children}</AuthProviderInner>
    </ThemeProvider>
  );
}
