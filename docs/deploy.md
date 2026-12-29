# Deploy runbook

pigeon runs in the GCP/Firebase project `pigeon-d6e3b8` (region `asia-northeast1`), set up 2026-11-21 (#2). Pushes to `main` deploy through `.github/workflows/backend.yml`, `frontend.yml` and `firestore-rules.yml`; each runs only when its own files change and can also be run by hand. GitHub Actions authenticates through Workload Identity Federation (no static keys); secrets live in Secret Manager.

Use this page to rebuild the project from nothing, or to set up or rotate the MCP token. The owner runs every command; nothing is created automatically.

## Rebuild the project

Placeholders: `<PROJECT_ID>` (e.g. `pigeon-<6 hex>`), `<PROJECT_NUMBER>` (from `gcloud projects describe <PROJECT_ID> --format='value(projectNumber)'`) and `<BILLING_ACCOUNT_ID>` (never commit it).

```sh
# 1. Project, Firebase and billing
gcloud projects create <PROJECT_ID>
firebase projects:addfirebase <PROJECT_ID>
gcloud billing projects link <PROJECT_ID> --billing-account=<BILLING_ACCOUNT_ID>

# 2. APIs (no Cloud Build: the image is built in GitHub Actions)
gcloud services enable run.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com \
  secretmanager.googleapis.com iamcredentials.googleapis.com firebasehosting.googleapis.com \
  identitytoolkit.googleapis.com --project <PROJECT_ID>

# 3. Firestore (native mode)
gcloud firestore databases create --location=asia-northeast1 --project <PROJECT_ID>

# 4. Artifact Registry, keeping the 2 most recent images
gcloud artifacts repositories create pigeon --repository-format=docker \
  --location=asia-northeast1 --project <PROJECT_ID>
cat > /tmp/pigeon-cleanup.json <<'JSON'
[
  { "name": "keep-recent", "action": { "type": "Keep" }, "mostRecentVersions": { "keepCount": 2 } },
  { "name": "delete-rest", "action": { "type": "Delete" }, "condition": { "tagState": "any" } }
]
JSON
gcloud artifacts repositories set-cleanup-policies pigeon --location=asia-northeast1 \
  --project <PROJECT_ID> --policy=/tmp/pigeon-cleanup.json --no-dry-run

# 5. Auth: register a web app (its config is public, as in owlet), then turn on the
#    Google sign-in provider in the Firebase console (Authentication → Sign-in method).
firebase apps:create web pigeon --project <PROJECT_ID>
firebase apps:sdkconfig web --project <PROJECT_ID>

# 6. Secrets, readable by the Cloud Run runtime service account (the default compute SA)
printf '%s' '<owner email>' | gcloud secrets create ALLOWED_EMAILS --data-file=- --project <PROJECT_ID>
RUNTIME_SA=<PROJECT_NUMBER>-compute@developer.gserviceaccount.com
gcloud secrets add-iam-policy-binding ALLOWED_EMAILS --project <PROJECT_ID> \
  --member serviceAccount:$RUNTIME_SA --role roles/secretmanager.secretAccessor
gcloud projects add-iam-policy-binding <PROJECT_ID> \
  --member serviceAccount:$RUNTIME_SA --role roles/datastore.user

# 7. Workload Identity Federation for GitHub Actions (main branch of hokita/pigeon only)
gcloud iam workload-identity-pools create github-pool --location=global --project <PROJECT_ID>
gcloud iam workload-identity-pools providers create-oidc github-provider --location=global \
  --workload-identity-pool=github-pool --project <PROJECT_ID> \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping='google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref' \
  --attribute-condition="assertion.repository == 'hokita/pigeon' && assertion.ref == 'refs/heads/main'"
gcloud iam service-accounts create github-actions-deploy --project <PROJECT_ID>
DEPLOY_SA=github-actions-deploy@<PROJECT_ID>.iam.gserviceaccount.com
for role in roles/run.admin roles/artifactregistry.writer roles/firebasehosting.admin \
  roles/serviceusage.serviceUsageViewer roles/firebaserules.admin roles/datastore.indexAdmin; do
  gcloud projects add-iam-policy-binding <PROJECT_ID> --member serviceAccount:$DEPLOY_SA --role $role
done
gcloud iam service-accounts add-iam-policy-binding $RUNTIME_SA --project <PROJECT_ID> \
  --member serviceAccount:$DEPLOY_SA --role roles/iam.serviceAccountUser
gcloud iam service-accounts add-iam-policy-binding $DEPLOY_SA --project <PROJECT_ID> \
  --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/github-pool/attribute.repository/hokita/pigeon"
gh secret set WIF_PROVIDER --repo hokita/pigeon \
  --body projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/github-pool/providers/github-provider
gh secret set WIF_SERVICE_ACCOUNT --repo hokita/pigeon --body $DEPLOY_SA

# 8. Budget alert at ¥100, as owlet has
gcloud billing budgets create --billing-account=<BILLING_ACCOUNT_ID> --display-name=pigeon \
  --budget-amount=100JPY --filter-projects=projects/<PROJECT_ID> \
  --threshold-rule=percent=0.5 --threshold-rule=percent=1.0
```

Deploy the backend once by hand to learn its URL:

```sh
gcloud auth configure-docker asia-northeast1-docker.pkg.dev
docker build --platform linux/amd64 -t asia-northeast1-docker.pkg.dev/<PROJECT_ID>/pigeon/backend:latest backend
docker push asia-northeast1-docker.pkg.dev/<PROJECT_ID>/pigeon/backend:latest
gcloud run deploy pigeon-backend --region asia-northeast1 --project <PROJECT_ID> \
  --image asia-northeast1-docker.pkg.dev/<PROJECT_ID>/pigeon/backend:latest \
  --allow-unauthenticated --min-instances 0 --max-instances 2 \
  --set-env-vars "NODE_ENV=production,FIREBASE_PROJECT_ID=<PROJECT_ID>,FRONTEND_URL=https://<PROJECT_ID>.web.app" \
  --set-secrets "ALLOWED_EMAILS=ALLOWED_EMAILS:latest"
```

Then put the new values in the files that hold them (they are public by design):

| Value               | Files                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Project ID          | `.firebaserc`, `.github/workflows/backend.yml`, `frontend.yml`, `firestore-rules.yml`, `audit-nightly.yml`               |
| Backend URL         | `VITE_API_URL` in `frontend.yml`, and the exact origin (no `*.run.app` wildcard) in `connect-src` in `firebase.json`     |
| Firebase web config | `VITE_FIREBASE_*` in `frontend.yml`; the auth domain in `frame-src` in `firebase.json` and in `frontend/src/csp.test.ts` |

Without the backend origin in `connect-src`, the hosting CSP blocks every API call; `frontend/src/csp.test.ts` fails CI if a workflow's `VITE_API_URL` origin is missing from it.

## MCP token: set up or rotate

```sh
# 1. Generate a token: 32 random bytes, kept only in this shell for now
TOKEN="$(openssl rand -hex 32)"

# 2. Store it in Secret Manager
printf %s "$TOKEN" | gcloud secrets create pigeon-mcp-token \
  --project <PROJECT_ID> --replication-policy automatic --data-file=-

# 3. Let the Cloud Run runtime service account read it
gcloud secrets add-iam-policy-binding pigeon-mcp-token --project <PROJECT_ID> \
  --member serviceAccount:<PROJECT_NUMBER>-compute@developer.gserviceaccount.com \
  --role roles/secretmanager.secretAccessor

# 4. Wire it into backend deploys, then redeploy
gh variable set PIGEON_MCP_TOKEN_SECRET --repo hokita/pigeon --body pigeon-mcp-token
gh workflow run backend.yml --repo hokita/pigeon --ref main

# 5. Check it (after the redeploy): 401 without the token, 200 with it
curl -s -o /dev/null -w "%{http_code}\n" -X POST <BACKEND_URL>/mcp
curl -s -o /dev/null -w "%{http_code}\n" -X POST <BACKEND_URL>/mcp \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# 6. Paste the token into the Muse connector's Bearer token field, then drop it from the shell
unset TOKEN
```

Until step 4, deploys run without the token and `/mcp` stays off. To rotate (and revoke the old token), add a new version with `gcloud secrets versions add pigeon-mcp-token --data-file=-`, redeploy, and update the token in the Muse connector.
