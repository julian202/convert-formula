# Configure Convert Formula production releases

A push to the dedicated **release** branch runs calculator tests first. Once configured, it deploys a uniquely named App Engine version with zero traffic, checks four preview routes against the same checked-out files, and only then can move traffic. Publishing also requires an explicit `[publish]` suffix in the head commit message. It checks the public site after the switch and records the preceding traffic split for rollback. Neither ordinary commits to master nor creating the release branch can move traffic. The [manual preview workflow](app-engine-staging.md) still works independently.

## One-time, keyless access setup

Use Cloud Shell (Bash) signed into an authorized administrator of **convert-formulas**. The [manual preview setup](app-engine-staging.md) must already work. This block creates a separate traffic manager with a project custom role. That role can set traffic and read deployment status, but cannot deploy or delete versions. The existing staging deployer does not gain traffic permissions. Only a push to this repository's release branch, running the exact release workflow in the expected GitHub environment, can obtain short-lived credentials. The block does not deploy, move traffic, or create any long-lived keys.

Review before pasting:

```bash
(
  set -euo pipefail
  PROJECT=convert-formulas
  POOL=convert-formula-release
  PROVIDER=github-release
  DEPLOYER=github-stage-deployer@$PROJECT.iam.gserviceaccount.com
  PROMOTER_ID=github-release-promoter
  PROMOTER=$PROMOTER_ID@$PROJECT.iam.gserviceaccount.com
  ROLE=convertFormulaTraffic
  NUMBER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
  [[ "$NUMBER" =~ ^[0-9]+$ ]]

  gcloud iam service-accounts describe "$DEPLOYER" --project="$PROJECT" >/dev/null
  if ! gcloud iam service-accounts describe "$PROMOTER" --project="$PROJECT" >/dev/null 2>&1; then
    gcloud iam service-accounts create "$PROMOTER_ID" --project="$PROJECT" \
      --display-name='Convert Formula release traffic manager'
  fi
  if ! gcloud iam workload-identity-pools describe "$POOL" --project="$PROJECT" --location=global >/dev/null 2>&1; then
    gcloud iam workload-identity-pools create "$POOL" --project="$PROJECT" \
      --location=global --display-name='Convert Formula releases'
  fi

  MAPPING='google.subject=assertion.sub,attribute.release_env=assertion.environment'
  CONDITION="assertion.repository_owner_id == '9217544' && assertion.repository_id == '79661234' && assertion.ref == 'refs/heads/release' && assertion.event_name == 'push' && assertion.workflow_ref == 'julian202/convert-formula/.github/workflows/release-app-engine.yml@refs/heads/release' && assertion.environment in ['convert-formula-release-stage', 'convert-formula-production']"
  describe_provider() {
    gcloud iam workload-identity-pools providers describe "$PROVIDER" --project="$PROJECT" \
      --location=global --workload-identity-pool="$POOL" --format=json
  }
  if ! PROVIDER_JSON="$(describe_provider 2>&1)"; then
    if [[ "$PROVIDER_JSON" != *NOT_FOUND* ]]; then
      printf '%s\n' "$PROVIDER_JSON" >&2
      exit 1
    fi
    if ! CREATE_RESULT="$(gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
        --project="$PROJECT" --location=global --workload-identity-pool="$POOL" \
        --issuer-uri=https://token.actions.githubusercontent.com \
        --attribute-mapping="$MAPPING" --attribute-condition="$CONDITION" 2>&1)"; then
      if [[ "$CREATE_RESULT" != *ALREADY_EXISTS* ]]; then
        printf '%s\n' "$CREATE_RESULT" >&2
        exit 1
      fi
    fi
    echo 'Waiting for Google Cloud to make the identity provider visible.'
    for delay in 0 5 10 20 40 60; do
      sleep "$delay"
      if PROVIDER_JSON="$(describe_provider 2>&1)"; then
        break
      fi
      if [[ "$PROVIDER_JSON" != *NOT_FOUND* ]]; then
        printf '%s\n' "$PROVIDER_JSON" >&2
        exit 1
      fi
    done
    if [[ "$PROVIDER_JSON" == *NOT_FOUND* ]]; then
      echo 'The provider is still not visible. Wait a few minutes and rerun this block; do not delete it.' >&2
      exit 1
    fi
  fi
  jq -e --arg c "$CONDITION" \
    '.attributeCondition == $c and .oidc.issuerUri == "https://token.actions.githubusercontent.com" and
     .attributeMapping == {"google.subject":"assertion.sub","attribute.release_env":"assertion.environment"} and
     .disabled != true and .state == "ACTIVE"' <<<"$PROVIDER_JSON" >/dev/null ||
    { echo 'Existing identity provider does not match the expected policy. Stop and inspect it.' >&2; exit 1; }

  # Verify this pool has no other active providers before granting access.
  PROVIDERS="$(gcloud iam workload-identity-pools providers list --project="$PROJECT" \
    --location=global --workload-identity-pool="$POOL" --format=json)"
  jq -e --arg p "$PROVIDER" \
    'length == 1 and (.[0].name | endswith("/providers/" + $p))' <<<"$PROVIDERS" >/dev/null ||
    { echo 'Unexpected provider in the release pool. Stop and inspect it.' >&2; exit 1; }

  PERMISSIONS='appengine.applications.get,appengine.operations.get,appengine.services.get,appengine.services.list,appengine.services.update,appengine.versions.get,appengine.versions.list,resourcemanager.projects.get'
  if ! gcloud iam roles describe "$ROLE" --project="$PROJECT" >/dev/null 2>&1; then
    gcloud iam roles create "$ROLE" --project="$PROJECT" \
      --title='Convert Formula traffic switch' --stage=GA --permissions="$PERMISSIONS"
  fi
  ROLE_JSON="$(gcloud iam roles describe "$ROLE" --project="$PROJECT" --format=json)"
  jq -e --arg permissions "$PERMISSIONS" \
    '(.includedPermissions | sort) == ($permissions | split(",") | sort)' <<<"$ROLE_JSON" >/dev/null ||
    { echo 'Existing custom role grants unexpected permissions. Stop and inspect it.' >&2; exit 1; }

  PREFIX="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.release_env"
  gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER" --project="$PROJECT" \
    --role=roles/iam.workloadIdentityUser --member="$PREFIX/convert-formula-release-stage"
  # New service accounts can take a minute or more to become available to IAM.
  gcloud iam service-accounts add-iam-policy-binding "$PROMOTER" --project="$PROJECT" \
    --role=roles/iam.workloadIdentityUser --member="$PREFIX/convert-formula-production"
  gcloud projects add-iam-policy-binding "$PROJECT" --condition=None \
    --member="serviceAccount:$PROMOTER" --role="projects/$PROJECT/roles/$ROLE"

  printf '\nGCP_RELEASE_PROVIDER=%s\n' \
    "projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/providers/$PROVIDER"
  printf 'GCP_RELEASE_PROMOTER=%s\n' "$PROMOTER"
)
```

If a newly created service account is not ready, wait a minute or two and rerun this block. It checks existing identities and will not change the policy on a pool or role that does not match. Stop if other permission errors persist. See [Google Cloud's federation guide](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines) and [GitHub's OIDC claims](https://docs.github.com/en/actions/reference/security/oidc).

## Enable in GitHub

1. Put the two printed values into [repository Actions variables](https://github.com/julian202/convert-formula/settings/variables/actions). Keep the existing staging variables as-is.
2. For a no-traffic rehearsal, leave `GCP_PRODUCTION_RELEASE_ENABLED` unset. The next push to `release` will run the tests, stage and verify a preview, and authenticate the traffic manager for a read-only check. A commit without the `[publish]` suffix cannot switch traffic, even if the production variable is enabled.
3. When ready to authorize automatic traffic switches for future release pushes, add repository variable `GCP_PRODUCTION_RELEASE_ENABLED` with value `true`. Changing the variable alone doesn't start a run. Ordinary commits to `master` still don't deploy. Only push trusted, reviewed changes to the release branch; do not enable force pushes or give untrusted collaborators write access. If configuring GitHub environment branch restrictions, allow only `release` for both release environments.
4. To publish after setup, fast-forward `release` to the exact tested commit whose commit message ends with `[publish]` (a separate empty release commit is fine). Monitor [Release Convert Formula](https://github.com/julian202/convert-formula/actions/workflows/release-app-engine.yml). Leave the last production version deployed for rollback.

## Pause or roll back

Set `GCP_PRODUCTION_RELEASE_ENABLED` to `false` and cancel any queued or running promotion before it switches traffic. This doesn't undo a switch that already happened. The run summary records the old traffic allocation and the exact Cloud Shell rollback command for an authorized administrator. A failed post-switch check isn't an automatic rollback: verify what the public site serves, then use the recorded command if needed. Production uses a direct switch because warmup isn't configured.
