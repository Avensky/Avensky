"""Stream GitHub's staging ZIP into a private scratch file before digest verification."""
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException
import os
import shutil
import sys
from urllib.request import build_opener, HTTPRedirectHandler, Request


FIRST = 64 * 1024 * 1024
WORKERS = 6


class SecureRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not newurl.startswith("https://"):
            raise ValueError("Unexpected artifact redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(request):
    return build_opener(SecureRedirect()).open(request, timeout=45)


def write_part(response, path, start, end, size):
    expected = f"bytes {start}-{end}/{size}"
    if response.status != 206 or response.headers.get("Content-Range") != expected:
        raise ValueError("Unexpected artifact range")
    with open(path, "r+b") as target:
        target.seek(start)
        while start <= end:
            block = response.read(min(end - start + 1, 1024 * 1024))
            if not block:
                raise ValueError("Incomplete artifact range")
            target.write(block)
            start += len(block)


def download(path, repository, artifact_id, token):
    url = f"https://api.github.com/repos/{repository}/actions/artifacts/{artifact_id}/zip"
    request = Request(url, headers={"Range": f"bytes=0-{FIRST - 1}"})
    # Keep the token on the API request only, including on redirects.
    request.add_unredirected_header("Authorization", f"Bearer {token}")
    with fetch(request) as first:
        if first.status == 200:  # No range support. Reuse this response.
            with open(path, "wb") as target:
                shutil.copyfileobj(first, target, 1024 * 1024)
            return
        bounds = first.headers.get("Content-Range", "")
        size = int(bounds.rsplit("/", 1)[-1])
        if (size <= 0 or first.status != 206 or not first.url.startswith("https://")
                or bounds != f"bytes 0-{min(FIRST, size) - 1}/{size}"):
            raise ValueError("Invalid artifact response")

        def remaining(start, end):
            # Use only the signed URL returned by GitHub. Never log it.
            with fetch(Request(first.url, headers={"Range": f"bytes={start}-{end}"})) as part:
                write_part(part, path, start, end, size)

        # Stream the first block on this thread as the other workers take
        # equal slices of the rest. Keep small ZIPs to just one request.
        width = max(FIRST, (size - FIRST + WORKERS - 2) // (WORKERS - 1))
        with ThreadPoolExecutor(max_workers=WORKERS - 1) as pool:
            tasks = [pool.submit(remaining, start, min(start + width, size) - 1)
                     for start in range(FIRST, size, width)]
            write_part(first, path, 0, min(FIRST, size) - 1, size)
            for task in tasks:
                task.result()
        print(f"Received staging ZIP in {len(tasks) + 1} ranges")


if __name__ == "__main__":
    try:
        download(sys.argv[1], os.environ["GITHUB_REPOSITORY"], os.environ["ARCHIVE_ID"], os.environ["GH_TOKEN"])
    except (ValueError, OSError, HTTPException, KeyError):
        sys.exit("Artifact ranges unavailable. Retrying a single GitHub download.")
