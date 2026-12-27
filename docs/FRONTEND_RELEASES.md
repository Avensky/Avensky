# Frontend releases

Each push to `main` builds and publishes the staging frontend at **https://staging.avensky.com**. A merge starts the same workflow. Open **Actions → Deploy to staging** to follow the build and the **publish-staging** job. **Run workflow** on `main` retries staging after a connection or asset issue is fixed.

**Actions → Deploy to live → Run workflow** publishes to **https://play.avensky.com** using the production environment. Select `main` and leave the commit field empty for its current tip, or enter the full SHA of an earlier staged commit on `main`. The production receiver requires a staging receipt and the approved production bundle for that exact SHA.

Staging deploys the matching Rust game when its input files change, before activating the website. Live promotion publishes static files.

For internal staging, new private S3 models are streamed from the catalog packaged in the installed frontend. There is no per-release asset verifier or manual approval gate; a missing asset fails that individual model request, not the site deployment. The one-time host upgrade is documented in [Rapid private staging updates](STAGING_AUTODEPLOY.md). Production remains manually approved. See the [backend runbook](DEPLOYMENT_ENVIRONMENTS.md) for server configuration and data migrations.

For account and game-master testing, set the repository variable `STAGING_PLAYER_ONBOARDING=1` and enable the matching staging backend. Set `AVENSKY_GAME_MASTER_ID` in the staging game environment to your registered staging player code. [Game master setup](PLAYER_ONBOARDING.md#game-master-and-shared-content)

## One-time setup on Vultr

1. Pick separate writable release roots, such as `/srv/avensky-staging/frontend` and `/srv/avensky-live/frontend`, with a dedicated Unix user for each. Keep their parent directories and the installed `publish.py` under administrator control. Give Caddy read access to each site's static release tree. Give the live release user read access to staging receipts and to a separate administrator-owned directory of approved production bundles.
2. Install `deploy/frontend/publish.py` at `/usr/local/lib/avensky/publish.py`. Give each dedicated SSH key an entry in that user's `authorized_keys` with `restrict,command="…"` and the appropriate forced command from below. This leaves the key with access only to the release receiver. Use the known host key from a trusted console.

   ```sh
   python3 /usr/local/lib/avensky/publish.py staging /srv/avensky-staging/frontend --verified-manifest /etc/avensky/verified-staging.json
   python3 /usr/local/lib/avensky/publish.py production /srv/avensky-live/frontend --staging-root /srv/avensky-staging/frontend --approved-root /srv/avensky-live/approved
   ```

3. Create GitHub environments `staging` and `production`. Restrict them to `main` and configure production reviewer protection if available for the repository. In each environment set `RELEASE_HOST`, `RELEASE_USER`, and `RELEASE_KNOWN_HOSTS` as variables and `RELEASE_SSH_KEY` as a secret. Use separate credentials. [GitHub environment settings](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
4. Optionally set the repository variables `STAGING_PLAYER_ONBOARDING=1` and `STAGING_OPEN_WORLD_ID` to match the staging backend. Once the receiver and credentials are configured, run **Deploy to staging** on `main` to publish immediately. Future pushes publish automatically. Missing connection settings fail the publish job and its log lists the missing names.
5. Set the Caddy root for each site to its separate `current` path after confirming its first candidate. Preserve the staging authentication and `/__staging-assets/` routing. Run Caddy's config validation before reloading it. Record the previous roots for rollback. Configure the approved bundle directory and production environment before the first live promotion.

## Automatic cleanup of staging builds

After a successful staging switch, the publisher keeps the active website and the two most recent other successful websites by staging receipt time. Under the same release lock, it retires only the `releases/<commit>/web` directories of older builds. Replaying a retired build restores its website from the submitted bundle. The small receipts, release manifests and private asset catalogs stay available for the gateway and promotions.

The gateway requires a catalog before the game check runs. If the check fails, the next successful publish also discards the unused website after confirming its staging bundle, commit, asset catalog and entry point. Only complete candidates missing a receipt qualify. They never count as backups. A malformed receipt, a missing manifest or a mismatched catalog protects the folder.

The game volume, player saves, database backups, recovery snapshot and production releases are outside this operation. The same safeguards for links, mounts and unexpected data apply to published and unpublished sites. Investigate skipped builds separately.

The host runs the administrator-installed copy of `deploy/frontend/publish.py`. Updating the repository alone cannot update that file. On an existing staging server, install the reviewed publisher at `/usr/local/lib/avensky/publish.py` using the ownership and mode below. Keep a copy of the previous receiver and replace it atomically. This does not require a timer, a game restart or a change to SSH access.

Check the next successful **publish-staging** job for `Staging web retention active=… backups=… retired=… unpublished=… skipped=…`. A count of zero retired builds is expected while there are three or fewer valid sites. If the line is missing, check for a retention warning and verify the installed receiver version. Count only `web` directories when measuring the number of builds.

## Include the staging game server

On Vultr, install Git, rsync, Docker with the Compose plugin, and Python 3. Give the root account read-only Git access to the Avensky repository. From the reviewed release checkout, run:

```sh
install -d -m 0755 /usr/local/lib/avensky /etc/avensky
install -m 0755 deploy/frontend/publish.py /usr/local/lib/avensky/publish.py
install -m 0755 deploy/frontend/staging_game.py /usr/local/lib/avensky/staging_game.py
install -d -m 0700 /var/lib/avensky-staging-deploy
git init --bare /var/lib/avensky-staging-deploy/source.git
git --git-dir=/var/lib/avensky-staging-deploy/source.git remote add origin https://github.com/Avensky/Avensky.git
```

Install the **active staging service's** Compose configuration at `/etc/avensky/staging-game.compose.yaml`, owned by root. Preserve its environment settings, loopback port 9002, and existing named data volume. Resolve relative paths or environment files against this directory. On a subsequent configuration change, review and install it separately. The automatic update deploys the game image using these operator-managed settings.

In `visudo`, grant the existing staging release user the single installed helper, replacing `avensky_stage` below with the actual account:

```sudoers
avensky_stage ALL=(root) NOPASSWD: /usr/local/lib/avensky/staging_game.py *
```

The `main` staging workflow **always checks the matching Rust game server** when it publishes its staging archive. No GitHub staging game deploy variable is needed. The first deploy using this mode builds a baseline and briefly disconnects staging players; later frontend-only updates skip game restarts. After the **publish-staging** job succeeds, refresh the page on your phone. An open game continues using the JavaScript it loaded until refreshed.

On each release the host fetches the exact main commit. It compares the Docker context inputs (`avenlab-server/`, `packages/wardrobe-catalog/`, and `.dockerignore`) with the running image label. A frontend-only change after the baseline skips the rebuild and restart. When the inputs change, Docker builds while the old game serves players. The helper then stops the staging writer, copies the complete staging data volume, recreates the staging service and checks a WebSocket handshake. The frontend switches after that check succeeds. Allow disk space for the build and a cold copy of the volume.

If activation fails, the helper restores the previous image and cold snapshot. A retry recovers an interrupted change before starting another. The root-only `/var/lib/avensky-staging-deploy/pending.json` records an incomplete transition. Keep the snapshot and journal together until recovery succeeds. Re-run the failed GitHub Actions job while its commit is still the tip of main, or publish the newer tip. A successful backend replacement disconnects active sessions; players can reconnect once the check passes.

### Measuring development turnaround

Time the queue, PR checks, staging build and SSH publish separately. Compare the same change category and record whether each cache hit. A cold run includes dependency downloads and compilation. GitHub scopes caches created by pull requests to their merge ref, so expect reuse on later pushes to that PR. A new PR can also read applicable default-branch caches. Superseded PR jobs can stop. The staging publisher finishes under its existing concurrency lock.

The staging Docker build compiles dependencies from the locked manifest before copying the server and wardrobe catalog. It removes the temporary application and its Cargo fingerprints in that same layer. After the first build, a server or catalog change can reuse the dependencies and must compile the actual server. A new builder image, manifest change or cache eviction can require a cold build. Check the dependency step for a Docker cache hit and the following build for a fresh server compile. A frontend-only change still skips the game rebuild when its input label matches.

## Staging and live gates

The staging build uses Git LFS pointers and keeps the GLBs out of its archive. Before switching the website, the Vultr receiver checks that the operator-verified manifest matches the build and the local asset gateway returns a valid byte range. If a commit changes model geometry, verify its new private manifest first. Cloud credentials stay with the gateway on Vultr. [Private staging asset runbook](CLOUD_ASSETS.md)

For live, prepare a production-mode build from the exact staged commit using the rights-cleared production assets. Review the **whole** production web directory against the production asset allowlist. In the administrator-owned approved directory, place `<commit>.tar.gz` containing `web/` and a top-level `bundle.json` such as `{"commit":"<full SHA>","environment":"production","licenseReview":"<review record>"}`. The live workflow checks the commit comes from `main`, and the receiver requires the matching staging receipt and reviewed bundle. The GitHub deployment key cannot create a production approval.

Releases are installed alongside prior versions. The receiver changes a symlink only after the complete candidate passes its checks. To roll back an affected environment, use its previous release's web directory as the target for an atomic symlink swap. Keep the previous checked asset manifest served by the staging gateway when its release differs. The SQL and career stores are independent of these frontend switches.
