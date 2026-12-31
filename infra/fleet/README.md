# Avensky fleet intake

This optional AWS CDK v2 stack provisions a single IAM role in the account
that owns the private Lightsail bucket `caring-vegan` in `us-west-2`.
It does not manage the bucket, create access keys, change the game's read
identity, replace GitHub Actions credentials, or modify the Vultr deployment.

The operator role named by the required CloudFormation parameter
`SenderRoleName` must already exist at the root IAM path in that account.
Choose a dedicated trusted uploader, never the game reader or the deployment
SSH identity. The new role allows readback and conditional creation of
only the two ZIP keys in the approved fleet request. Uploads need
`If-None-Match: *` and the `bucket-owner-full-control` ACL.
The existing Actions publisher independently processes the 37 GLBs.
Neither the archive bytes nor signed links belong in this directory.

## Local validation

From this directory with Node.js 22 or 24 and npm, run

```sh
npm ci
npm run build
npm test
npm run synth
```

Synthesis reads the repository's release request and pending fleet manifest.
It fails if the catalog hash differs or the request is disabled or malformed.
Check the two ZIP digests against the sender before approving a new release.
The generated template is in `cdk.out/AvenskyFleetIntake.template.json`.

## Operator review

Before any deployment, verify the target account, CDK bootstrap state and
caller permissions. Use `npm run diff` to review the generated role and
its trust policy. Supply the existing sender role name at deployment.
Deploying IAM resources requires explicit capability acknowledgement.
No live deployment is part of the scaffold.

Assume the resulting role for a short session, upload only the approved ZIPs,
then verify their complete readback against the expected lengths and SHA-256.
Follow [the private transfer procedure](../../scripts/assets/FLEET_TRANSFER.md)
for batch checks and activation. A successful synth or role creation is
independent of asset delivery. Removing the stack removes its sender role
and leaves all private objects in place.
