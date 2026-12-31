# Private fleet transfer

The permanent archive source uses the existing private caring-vegan bucket in
us-west-2. Store each exact Avensky-Fleet-Objects ZIP under staging/objects/
followed by its full archive SHA-256 from fleet-publish-request.json, without
an extension. Use an authorized private writer with conditional creation and
bucket-owner-full-control. Keep both ZIPs outside the active game catalog.
The publisher never writes to these source keys.

A reviewed change to scripts/assets/fleet-publish-request.json on main requests
publication. The manifest digest, both ZIP digests and publish=true must match
the sender exactly before it can assume the scoped role. Only the destination
GLB keys can be created. Future batches need an updated reviewed catalog,
pins and request. Unrelated pushes do not trigger transfer.

For the same release after source delivery, rerun the failed transfer jobs
or run Private fleet transfer on main with publish enabled. By default a
manual run only verifies. Existing FLEET_PACK_1_URL and FLEET_PACK_2_URL
repository secrets are optional overrides for manual publishing only. Use
short-lived direct HTTPS downloads with no redirects. Keep private links
out of inputs, Git and logs. Push requests always use the bucket.

Each job reads at most one exact source archive and 7–10 destination keys.
It checks the full ZIP and individual members before conditional writes,
then reads each GLB back. Scope excludes listing and deletion. A 403 can
mean missing or denied. Retry after correcting the source or permissions.
Require all four JSON receipts from the same revision with 37 verified
objects before a separate catalog activation. No vehicle is registered here.
