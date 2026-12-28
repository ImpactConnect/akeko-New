"use client";

import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, type Auth } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import {
  getFunctions,
  httpsCallable,
  type Functions,
  type HttpsCallableOptions,
} from "firebase/functions";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import {
  getToken as getAppCheckToken,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from "firebase/app-check";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

let appInstance: FirebaseApp | undefined;
let dbInstance: Firestore | undefined;
let appCheckInstance: AppCheck | undefined;
let appCheckInitialized = false;

export function getFirebaseApp(): FirebaseApp {
  if (!appInstance) {
    appInstance = getApps().length ? getApp() : initializeApp(firebaseConfig);
  }
  if (
    typeof window !== "undefined" &&
    !appCheckInitialized &&
    process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY
  ) {
    try {
      appCheckInstance = initializeAppCheck(appInstance, {
        provider: new ReCaptchaEnterpriseProvider(
          process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY
        ),
        isTokenAutoRefreshEnabled: true,
      });
      appCheckInitialized = true;
    } catch {
      // App Check already initialized or unavailable in local preview
    }
  }
  return appInstance;
}

export async function getAppCheckTokenHeader(): Promise<string | null> {
  if (!appCheckInstance) return null;
  try {
    const res = await getAppCheckToken(appCheckInstance, false);
    return res?.token || null;
  } catch {
    return null;
  }
}

export function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp());
}

export function getFirebaseDb(): Firestore {
  if (!dbInstance) {
    const app = getFirebaseApp();
    if (typeof window !== "undefined") {
      try {
        dbInstance = initializeFirestore(app, {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        });
      } catch {
        dbInstance = getFirestore(app);
      }
    } else {
      dbInstance = getFirestore(app);
    }
  }
  return dbInstance;
}

export function getFirebaseFunctions(): Functions {
  return getFunctions(getFirebaseApp());
}

export function getFirebaseStorage(): FirebaseStorage {
  return getStorage(getFirebaseApp());
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export function callCloudFunction<TReq = Record<string, unknown>, TRes = unknown>(
  name: string,
  options?: HttpsCallableOptions
) {
  return httpsCallable<TReq, TRes>(getFirebaseFunctions(), name, options);
}
