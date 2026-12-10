"""Run from a private terminal. Copy personal OneDrive Assets to a v2 backup."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import quote, urlsplit
from urllib.request import Request, build_opener
from uuid import UUID

import asset_tree as tree
from wardrobe_delivery import NoRedirect

GRAPH = "https://graph.microsoft.com/v1.0/me/drive"
SCOPES = ["Files.Read"]
DOWNLOAD_HOSTS = ("1drv.com", "files.live.com", "onedrive.com", "sharepoint.com")


class Stop(Exception):
    """Only fixed nonsecret messages may be shown in the operator terminal."""


def login(client_id):
    if os.environ.get("CI") or os.environ.get("GITHUB_ACTIONS") or not sys.stdout.isatty():
        raise Stop("Sign in only in an interactive private terminal, outside CI.")
    try:
        import msal
    except ImportError:
        raise Stop("Install msal in the private Python environment first.") from None
    app = msal.PublicClientApplication(str(UUID(client_id)),
        authority="https://login.microsoftonline.com/consumers")
    flow = app.initiate_device_flow(scopes=SCOPES)
    if not flow.get("user_code"):
        raise Stop("Device sign-in unavailable. Check the app ID and public client flow.")
    print("Use your own phone to open https://microsoft.com/devicelogin")
    print("Enter this temporary code only on Microsoft's page:", flow["user_code"], flush=True)
    result = app.acquire_token_by_device_flow(flow)
    accounts = app.get_accounts()
    if "access_token" not in result or len(accounts) != 1:
        raise Stop("Microsoft sign-in did not complete. Check account type and consent.")

    def token():
        grant = app.acquire_token_silent(SCOPES, account=accounts[0])
        if not grant or not grant.get("access_token"):
            raise Stop("OneDrive authorization expired. Restart in the private terminal.")
        return grant["access_token"]
    return token


def allowed(url, graph):
    parsed = urlsplit(url)
    if (parsed.scheme != "https" or parsed.username is not None or parsed.password is not None
            or parsed.port not in (None, 443) or parsed.fragment or not parsed.hostname):
        raise Stop("Unsafe OneDrive URL.")
    if graph:
        if parsed.hostname != "graph.microsoft.com" or not parsed.path.startswith("/v1.0/"):
            raise Stop("Unexpected Graph continuation URL.")
    elif not any(parsed.hostname.endswith("." + h) or parsed.hostname == h for h in DOWNLOAD_HOSTS):
        raise Stop("Unexpected OneDrive download host. No transfer attempted.")


def identity(item):
    if any(k in item for k in ("remoteItem", "deleted", "package")):
        raise Stop("Shared shortcut, deleted entry or package needs separate review.")
    if not item.get("id") or not item.get("name"):
        raise Stop("Incomplete OneDrive metadata.")
    return item["id"]


class Drive:
    def __init__(self, token, http=None):
        self.token = token
        self.http = http or build_opener(NoRedirect())

    def request(self, url, *, graph, headers=None):
        allowed(url, graph)
        for attempt in range(5):
            req = Request(url, headers={"Accept-Encoding": "identity", **(headers or {})})
            if graph:
                req.add_header("Authorization", "Bearer " + self.token())
            try:
                return self.http.open(req, timeout=120)
            except HTTPError as e:
                with e:
                    if e.code not in (429, 500, 502, 503, 504) or attempt == 4:
                        raise Stop(f"OneDrive HTTP {e.code}. Check access and rerun.") from None
                    delay = (e.headers or {}).get("Retry-After", "")
                    time.sleep(min(120, int(delay)) if delay.isdigit() else 2**attempt)

    def metadata(self, url):
        with self.request(url, graph=True) as response:
            return json.load(response)

    def list_files(self, folder):
        tree.safe(folder)
        if folder.split("/")[0] != "Assets":
            raise Stop("Only Assets and its subfolders are eligible.")
        root_id = drive_id = None
        url = GRAPH + "/root:"
        for component in folder.split("/"):
            url += "/" + quote(component, safe="")
            root = self.metadata(url)
            current = identity(root)
            ref = root["parentReference"]
            if ("folder" not in root or root["name"] != component or not ref.get("driveId")
                    or root_id and (ref["driveId"] != drive_id or ref.get("id") != root_id)):
                raise Stop("Expected a direct folder under the selected Assets path.")
            root_id, drive_id = current, ref["driveId"]
        queue, visited, files = [(folder, root_id)], {root_id}, {}
        while queue:
            prefix, parent = queue.pop()
            link = GRAPH + "/items/" + quote(parent, safe="") + "/children"
            pages = set()
            while link:
                if link in pages:
                    raise Stop("Repeated OneDrive page.")
                pages.add(link)
                page = self.metadata(link)
                for entry in page["value"]:
                    item_id = identity(entry)
                    ref = entry["parentReference"]
                    if ref["driveId"] != drive_id or ref["id"] != parent or item_id in visited:
                        raise Stop("Unexpected drive, parent or duplicate item.")
                    visited.add(item_id)
                    name = entry["name"]
                    tree.safe(name)
                    if "/" in name:
                        raise Stop("Invalid OneDrive filename.")
                    path = prefix + "/" + name
                    if "folder" in entry:
                        queue.append((path, item_id))
                    elif ("file" in entry and entry.get("eTag") and type(entry.get("size")) is int
                          and entry["size"] >= 0 and path not in files):
                        files[path] = (entry["size"], item_id, entry["eTag"], parent, drive_id)
                    else:
                        raise Stop("Unknown item type or incomplete file metadata.")
                link = page.get("@odata.nextLink")
        if not files:
            raise Stop("No source files found.")
        return dict(sorted(files.items()))

    def blocks(self, path, record, start, count):
        total, item_id, tag, parent, drive_id = record
        if start < 0 or count <= 0 or start + count > total:
            raise Stop("Invalid requested range.")
        # Fetch a fresh short-lived download URL for each part. No bearer on the CDN.
        item = self.metadata(GRAPH + "/items/" + quote(item_id, safe=""))
        ref = item["parentReference"]
        if (identity(item) != item_id or item["name"] != path.split("/")[-1]
                or item["eTag"] != tag or item["size"] != total
                or ref["id"] != parent or ref["driveId"] != drive_id):
            raise Stop("Source moved or changed during transfer.")
        end = start + count - 1
        headers = {"Range": f"bytes={start}-{end}"} if count != total else {}
        with self.request(item["@microsoft.graph.downloadUrl"], graph=False, headers=headers) as response:
            if (response.status == 206 and response.headers.get("Content-Range") != f"bytes {start}-{end}/{total}"
                    or response.status != 206 and (response.status != 200 or count != total)
                    or response.headers.get("Content-Encoding", "identity") != "identity"
                    or int(response.headers.get("Content-Length", count)) != count):
                raise Stop("OneDrive returned an incorrect range.")
            while count:
                chunk = response.read(min(count, tree.BUFFER))
                if not chunk:
                    raise Stop("OneDrive download ended early.")
                count -= len(chunk)
                yield chunk
            if response.read(1):
                raise Stop("OneDrive returned extra bytes.")


def snapshot(drive, folder):
    records = drive.list_files(folder)
    # The user reviews a private snapshot ID. No names or account IDs go to GitHub.
    return records, hashlib.sha256(tree.encoded(records)).hexdigest()


def operator_sender(work):
    if not shutil.which("aws"):
        raise Stop("AWS CLI unavailable. Use the GitHub sender or an authorized operator host.")

    def deliver(pairs):
        for row, path in pairs:
            key = next(iter(tree.tickets.objects([row]))).removeprefix(tree.legacy.PREFIX)
            tree.legacy.transfer(work, None, key, row["sha256"], row["size"], path)
            if row["kind"] == "json":
                (work / "readback").unlink()
    return deliver


def run(drive, folder, target=None, expected=None):
    records, stamp = snapshot(drive, folder)
    sizes = {path: (row[0], 0) for path, row in records.items()}
    tree.describe(sizes)
    print("Inventory ID", stamp, flush=True)
    if target is None:
        print("Inventory only. No writes.")
        return
    if expected is None:
        if not sys.stdin.isatty() or input("Type BACKUP to copy this selection, or press Enter to stop: ") != "BACKUP":
            print("Inventory only. No writes.")
            return
    elif expected != stamp:
        raise Stop("Inventory changed. Review the new count and inventory ID first.")
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        deliver = tree.ticket_sender(work) if target == "github" else operator_sender(work)
        index = tree.build(None, sizes, work, deliver,
                           remote_blocks=lambda path, start, count: drive.blocks(path, records[path], start, count))
        tree.validate(index)
        if drive.list_files(folder) != records:
            raise Stop("Source tree changed. No recovery index issued. Repeat inventory.")
        tree.finish(index, work, deliver)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--client-id", default=os.getenv("AVENSKY_ONEDRIVE_CLIENT_ID"))
    parser.add_argument("--folder", default="Assets", help="Assets or one exact subfolder under it")
    parser.add_argument("--publish", choices=["github", "operator"], help="Default is read-only inventory")
    parser.add_argument("--inventory-id", help="Reviewed inventory ID for a non-interactive transfer decision")
    args = parser.parse_args()
    if not args.client_id:
        parser.error("Set AVENSKY_ONEDRIVE_CLIENT_ID to the Microsoft public application ID.")
    run(Drive(login(args.client_id)), args.folder, args.publish, args.inventory_id)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # HTTP and SDK errors may include account details or signed links.
        reason = str(exc) if isinstance(exc, Stop) else type(exc).__name__
        sys.exit("Backup unconfirmed. Keep the originals. " + reason)
