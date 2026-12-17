import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

// Server-only. Used by route handlers, the seed script and integration tests.
// With FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST set, no credentials
// are needed. In production, set FIREBASE_SERVICE_ACCOUNT to the JSON key.

let app: App | undefined;
let db: Firestore | undefined;

function adminApp(): App {
  if (app) return app;
  if (getApps().length) return (app = getApps()[0]);
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "demo-booking";
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
  app = initializeApp(sa ? { credential: cert(JSON.parse(sa)), projectId } : { projectId });
  return app;
}

export function adminDb(): Firestore {
  if (!db) {
    db = getFirestore(adminApp());
    db.settings({ ignoreUndefinedProperties: true });
  }
  return db;
}

export function adminAuth() {
  return getAuth(adminApp());
}
