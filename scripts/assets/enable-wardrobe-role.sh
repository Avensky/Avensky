#!/usr/bin/env bash
# One-time AWS CloudShell setup. Run as the IAM administrator in the bucket's account.
set -euo pipefail
account=$(aws sts get-caller-identity --query Account --output text)
provider="arn:aws:iam::${account}:oidc-provider/token.actions.githubusercontent.com"
role=AvenskyStagingWardrobePublisher
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if ! aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$provider" > "$tmp/provider" 2>"$tmp/error"; then
  if ! grep -q NoSuchEntity "$tmp/error"; then cat "$tmp/error" >&2; exit 1; fi
  aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com >/dev/null
else
  python3 - "$tmp/provider" <<'PY'
import json, sys
if "sts.amazonaws.com" not in json.load(open(sys.argv[1]))["ClientIDList"]:
    sys.exit("The existing GitHub identity provider needs sts.amazonaws.com in its audience list.")
PY
fi
cat > "$tmp/trust" <<JSON
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Federated":"$provider"},"Action":"sts:AssumeRoleWithWebIdentity","Condition":{"StringEquals":{"token.actions.githubusercontent.com:aud":"sts.amazonaws.com","token.actions.githubusercontent.com:sub":"repo:Avensky@12908616/Avensky@1463772286:ref:refs/heads/main"}}}]}
JSON
if aws iam get-role --role-name "$role" > "$tmp/role" 2>"$tmp/error"; then
  python3 - "$tmp/trust" "$tmp/role" <<'PY'
import json, sys
if json.load(open(sys.argv[1])) != json.load(open(sys.argv[2]))["Role"]["AssumeRolePolicyDocument"]:
    sys.exit("The existing role has a different trust policy. Review it in IAM before using it.")
PY
else
  if ! grep -q NoSuchEntity "$tmp/error"; then cat "$tmp/error" >&2; exit 1; fi
  aws iam create-role --role-name "$role" --assume-role-policy-document "file://$tmp/trust" >/dev/null
fi
cat > "$tmp/grant" <<'JSON'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject"
      ],
      "Resource": "arn:aws:s3:::caring-vegan/staging/objects/*"
    },
    {
      "Sid": "SetStagingBucketOwnerControl",
      "Effect": "Allow",
      "Action": "s3:PutObjectAcl",
      "Resource": "arn:aws:s3:::caring-vegan/staging/objects/*",
      "Condition": {
        "StringEquals": {
          "s3:x-amz-acl": "bucket-owner-full-control"
        }
      }
    }
  ]
}
JSON
aws iam put-role-policy --role-name "$role" --policy-name AvenskyStagingWardrobeObjects --policy-document "file://$tmp/grant"
echo "In the GitHub staging environment, set the variable STAGING_ASSET_ROLE_ARN to:"
echo "arn:aws:iam::${account}:role/$role"
