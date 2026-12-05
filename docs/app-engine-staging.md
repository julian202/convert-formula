# Stage Convert Formula from GitHub Actions

The [staging workflow](../.github/workflows/stage-app-engine.yml) is manual and runs only from `master`. It creates a new App Engine version with `--no-promote` in project `convert-formulas`, checks that four preview routes match the release, and links the preview in the Actions run summary. The workflow does not switch live traffic or use a service-account key.

## One-time Google Cloud setup

Use an authorized Google Cloud administrator in **Cloud Shell (Bash)**. The commands below create a dedicated deployer and restrict GitHub's short-lived authentication to manually dispatched runs of this exact workflow on this repo's `master` branch. The script does not deploy or move traffic. Review [Google's App Engine deployment roles](https://docs.cloud.google.com/appengine/docs/standard/roles#recommended_role_for_application_deployment) and [federated GitHub authentication](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines) before running it.

First open the currently serving version in App Engine and note its **service account email**. Keep the same runtime identity for the staged site. Do not use the GitHub deployer as the runtime identity.

```bash
(
  set -euo pipefail
  PROJECT=convert-formulas
  POOL=convert-formula-github
  PROVIDER=github-stage
  DEPLOYER_ID=github-stage-deployer
  REPO_ID=79661234
  OWNER_ID=9217544
  WORKFLOW_REF='julian202/convert-formula/.github/workflows/stage-app-engine.yml@refs/heads/master'

  read -r -p 'App Engine runtime service account email: ' RUNTIME_SA
  test -n "$RUNTIME_SA"
  gcloud iam service-accounts describe "$RUNTIME_SA" --project="$PROJECT" >/dev/null
  NUMBER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
  [[ "$NUMBER" =~ ^[0-9]+$ ]]
  DEPLOYER="$DEPLOYER_ID@$PROJECT.iam.gserviceaccount.com"

  gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
    appengine.googleapis.com cloudbuild.googleapis.com \
    --project="$PROJECT"

  gcloud iam service-accounts create "$DEPLOYER_ID" --project="$PROJECT" \
    --display-name='Convert Formula GitHub staging deployer'
  gcloud iam workload-identity-pools create "$POOL" --project="$PROJECT" \
    --location=global --display-name='Convert Formula GitHub'
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --project="$PROJECT" \
    --location=global --workload-identity-pool="$POOL" \
    --issuer-uri='https://token.actions.githubusercontent.com' \
    --attribute-mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id' \
    --attribute-condition="assertion.repository_owner_id == '$OWNER_ID' && assertion.repository_id == '$REPO_ID' && assertion.ref == 'refs/heads/master' && assertion.event_name == 'workflow_dispatch' && assertion.workflow_ref == '$WORKFLOW_REF'"

  gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER" --project="$PROJECT" \
    --role=roles/iam.workloadIdentityUser \
    --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository_id/$REPO_ID"

  for role in roles/appengine.deployer roles/cloudbuild.builds.editor roles/storage.objectAdmin; do
    gcloud projects add-iam-policy-binding "$PROJECT" --condition=None \
      --member="serviceAccount:$DEPLOYER" --role="$role"
  done
  gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" --project="$PROJECT" \
    --member="serviceAccount:$DEPLOYER" --role=roles/iam.serviceAccountUser

  printf '\nGCP_WORKLOAD_IDENTITY_PROVIDER=%s\n' \
    "projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/providers/$PROVIDER"
  printf 'GCP_DEPLOY_SERVICE_ACCOUNT=%s\n' "$DEPLOYER"
  printf 'GCP_APP_ENGINE_RUNTIME_SERVICE_ACCOUNT=%s\n' "$RUNTIME_SA"
)
```

These commands are for first-time setup. If a resource already exists from a partial setup, inspect it and resume from the next command rather than re-creating resources or broadening permissions. IAM changes can take several minutes to propagate. Do not grant the deployer App Engine Admin or Service Admin.

## Run and review

1. In `julian202/convert-formula`, open **Settings → Secrets and variables → Actions → Variables**. Add the three printed names and values as **repository variables**, not secrets. They are identifiers, not credentials.
2. Open **Actions → Stage Convert Formula on App Engine → Run workflow**, and select `master`.
3. Open the completed run summary and try the preview link. A successful run has checked `/`, `/w-wh`, `/about`, and `/battery-charge-time`. If a check fails, leave traffic alone and inspect the failed step.
4. After you approve the preview, use **App Engine → Versions** with your own authorized Google Cloud account to move traffic to that version. Verify the custom domain, and keep the prior version available for rollback. The staging workflow never does this step.
