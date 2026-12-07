#!/usr/bin/env bash
# ==============================================================================
# Akeko+ Pre-Migration Firestore Backup & Native Vector Index Provisioner
# Zero-downtime preparation script for Phase 1 of Native Vector Search migration.
#
# Usage:
#   PROJECT_ID=akeko-b7b96 BACKUP_BUCKET=gs://akeko-b7b96-backups ./scripts/pre_migration_backup.sh
# ==============================================================================
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-akeko-b7b96}"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_BUCKET="${BACKUP_BUCKET:-gs://${PROJECT_ID}.appspot.com}"
EXPORT_URI="${BACKUP_BUCKET}/backups/pre-native-vector-${TIMESTAMP}"

echo "=== [1/2] Exporting Point-in-Time Firestore Snapshot ==="
echo "Project: ${PROJECT_ID}"
echo "Target:  ${EXPORT_URI}"
gcloud firestore export "${EXPORT_URI}" --project="${PROJECT_ID}"

echo ""
echo "=== [2/2] Provisioning Firestore Native Vector Indexes (768-dim) ==="
echo "Note: You can also deploy these via 'firebase deploy --only firestore:indexes' (Firebase CLI >= 13.9.0)."

# Index 1: Exam + Subject scoped semantic search
gcloud firestore indexes composite create \
  --project="${PROJECT_ID}" \
  --collection-group="question_vectors" \
  --query-scope="COLLECTION" \
  --field-config=field-path=exam_type,order=ascending \
  --field-config=field-path=subject,order=ascending \
  --field-config=field-path=embedding,vector-config='{"dimension":"768","flat":"{}"}' || true

# Index 2: Subject-only cross-exam semantic search
gcloud firestore indexes composite create \
  --project="${PROJECT_ID}" \
  --collection-group="question_vectors" \
  --query-scope="COLLECTION" \
  --field-config=field-path=subject,order=ascending \
  --field-config=field-path=embedding,vector-config='{"dimension":"768","flat":"{}"}' || true

# Index 3: Global cross-subject semantic search
gcloud firestore indexes composite create \
  --project="${PROJECT_ID}" \
  --collection-group="question_vectors" \
  --query-scope="COLLECTION" \
  --field-config=field-path=embedding,vector-config='{"dimension":"768","flat":"{}"}' || true

echo ""
echo "Check index readiness with:"
echo "  gcloud firestore indexes composite list --project=${PROJECT_ID} | grep question_vectors"
