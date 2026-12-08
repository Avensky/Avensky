# Rook medieval wardrobe delivery

The pack contains 55 fitted garment GLBs and the tucked hairstyle for hoods. Each file has one copy in the private payload. The kit checks all 56 release digests before sending anything. The release consumes the digest keys. Readable named copies are also verified.

## Windows

Extract the entire delivery ZIP to one directory on the private export computer. Install Python 3.11 or newer, Git for Windows with OpenSSL, and GitHub CLI. Sign in to GitHub CLI with the Avensky account authorized to run staging workflows on Avensky/Avensky. After the Rook medieval upload workflow is on main, double-click **Publish-Rook.cmd**.

The launcher asks GitHub for a ticket encrypted for this computer, sends the fitted models to private staging, verifies both copies of each model by downloading every byte, and writes **rook-medieval-receipt.json** beside the launcher. The export computer must be able to reach GitHub and private S3. An expired ticket or interrupted connection can be retried by running the launcher again. Existing objects are checked without replacing them.

## Linux or macOS

From the extracted directory, use Python 3.11+, GitHub CLI and OpenSSL 3.

```sh
python3 scripts/assets/rook_medieval_delivery.py check payload.zip
python3 scripts/assets/rook_medieval_delivery.py publish payload.zip
```

## Two-computer authorization

If the export computer can reach S3 but does not have an authenticated GitHub CLI, create its recipient with `python3 scripts/assets/rook_medieval_delivery.py recipient recipient`. This prints its public certificate encoded as Base64. Keep `recipient/private.pem` on that computer. In GitHub Actions, run **Rook medieval staging delivery** from main with operation **ticket** and the printed public certificate. Download the run’s **rook-medieval-ticket** artifact and extract **ticket.cms** onto the export computer. The ticket lasts 15 minutes after issuance. Run:

```sh
python3 scripts/assets/rook_medieval_delivery.py send payload.zip recipient/private.pem ticket.cms
```

On Windows, use `py -3` in place of `python3`. On a successful upload, the release owner can run **Rook medieval staging delivery** on main with operation **verify**. That job downloads all 112 remote objects from S3 and produces a second independently generated receipt. Register the candidate manifest with the release only after the remote checks pass. A local check or an issued ticket alone does not establish delivery.
