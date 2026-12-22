# Private fleet transfer

Run **Private fleet transfer** on main. A push changing the workflow or sender
checks storage only. Each of four receipts records full GLB reads against the
pinned pending-fleet.json at the run commit. A 403 can mean missing or denied.
Do not activate any entries until all 37 pass in one run.

To publish, provide the existing private export service's two short-lived,
direct HTTPS download links as repository Actions secrets FLEET_PACK_1_URL
and FLEET_PACK_2_URL. Each must serve the matching Avensky-Fleet-Objects-1.zip
or Avensky-Fleet-Objects-2.zip without redirects, interactive sign-in or
additional headers. Allow two downloads per pack. The sender pins the archive
sizes and SHA-256 values and reads only exact objects/<digest> members.
Library page links and local paths cannot supply the archives. Keep URLs
out of dispatch inputs, commits and logs. Remove temporary secrets after use.

Select Run workflow on main and enable publish. The existing staging role
is scoped to this batch. Verified objects are skipped. Creates are conditional,
and an existing mismatch fails the job. Retrying the same release is safe.
Only JSON receipts are retained. No game registry or production changes occur.
