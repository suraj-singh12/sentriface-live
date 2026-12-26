#!/usr/bin/env bash
# One-time publication of the SL-A01a bundle to the owner's new private repository.
# Run by the owner (or an authorized agent) after creating suraj-singh12/sentriface-live
# as a PRIVATE repository with no initial commit. Idempotent: existing issues with
# the same title are not duplicated. Never force-pushes. Requires git and gh (REST only).
#   scripts/github-bootstrap.sh [owner/repo]
set -euo pipefail
REPO="${1:-suraj-singh12/sentriface-live}"
cd "$(dirname "$0")/.."

private=$(gh api "repos/$REPO" --jq .private)
[[ "$private" == "true" ]] || { echo "Refusing: $REPO is not private." >&2; exit 2; }

remote="https://github.com/$REPO.git"
git remote get-url origin >/dev/null 2>&1 || git remote add origin "$remote"
for branch in main dev feature/sl-a01a-hosted-prototype evidence/sl-a01a; do
  git push origin "refs/heads/$branch:refs/heads/$branch"
done
# Publish the integration branch as it was before the SL-A01a merge, open the PR,
# then push the merge commit. GitHub then records the PR as merged with this history.
merged=$(git rev-parse integration/standalone-live)
before=$(git rev-parse "integration/standalone-live^1")
git push origin "$before:refs/heads/integration/standalone-live"

existing=$(gh api "repos/$REPO/issues?state=all&per_page=100" --jq '.[].title')
declare -A number
python3 - "$PWD/docs/github/ISSUES.md" > /tmp/sfl-issues.tsv <<'PY'
import re, sys
text = open(sys.argv[1], encoding="utf-8").read()
for m in re.finditer(r"<!-- issue:(\S+) title:(.+?)(?: state:(\w+))? -->\n(.*?)<!-- end -->", text, re.S):
    key, title, state, body = m.group(1), m.group(2).strip(), m.group(3) or "open", m.group(4).strip()
    print("\t".join([key, title, state, body.replace("\\", "\\\\").replace("\t", " ").replace("\n", "\\n")]))
PY
while IFS=$'\t' read -r key title state body; do
  if grep -Fxq "$title" <<<"$existing"; then echo "exists: $title"; continue; fi
  n=$(gh api "repos/$REPO/issues" -f title="$title" -f body="$(printf '%b' "$body")" --jq .number)
  number[$key]=$n
  [[ "$state" == "closed" ]] && gh api "repos/$REPO/issues/$n" -X PATCH -f state=closed -f state_reason=completed >/dev/null
  echo "created #$n $title"
done < /tmp/sfl-issues.tsv
rm -f /tmp/sfl-issues.tsv

pr_body=$(awk '/^\*\*Body:\*\*/{sub(/^\*\*Body:\*\* /,""); print}' docs/github/ISSUES.md)
gh api "repos/$REPO/pulls" -f title="SL-A01a · hosted synthetic media prototype" -f head="feature/sl-a01a-hosted-prototype" \
  -f base="integration/standalone-live" -f body="$pr_body" --jq .html_url || echo "PR not created (it may already exist)."
git push origin "$merged:refs/heads/integration/standalone-live"
echo "Done. Dispatch the qualification workflow once for Windows and macOS when ready."
