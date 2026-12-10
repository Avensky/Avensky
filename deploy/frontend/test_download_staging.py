import io
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import download_staging as transfer


class DownloadTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "archive.zip"
        self.path.touch()
        self.data = bytes(range(211))
        self.url = "https://example.invalid/archive?signature=private"

    def response(self, request):
        start, end = map(int, request.get_header("Range").removeprefix("bytes=").split("-"))
        end = min(end, len(self.data) - 1)
        result = io.BytesIO(self.data[start:end + 1])
        result.status = 206
        result.url = self.url
        result.headers = {"Content-Range": f"bytes {start}-{end}/{len(self.data)}"}
        return result

    def download(self, fetch):
        with patch.object(transfer, "FIRST", 16), patch.object(transfer, "fetch", side_effect=fetch) as calls:
            transfer.download(self.path, "example/repo", "123", "fake")
        return [call.args[0] for call in calls.call_args_list]

    def test_six_parts_match_and_only_initial_api_call_has_a_token(self):
        requests = self.download(self.response)
        self.assertEqual(self.path.read_bytes(), self.data)
        self.assertEqual(len(requests), 6)
        first = requests[0]
        self.assertEqual(first.full_url, "https://api.github.com/repos/example/repo/actions/artifacts/123/zip")
        self.assertEqual(first.get_header("Authorization"), "Bearer fake")
        redirect = transfer.SecureRedirect()
        requests.append(redirect.redirect_request(first, None, 302, "", {}, self.url))
        for request in requests[1:]:
            self.assertEqual(request.full_url, self.url)
            self.assertFalse(request.has_header("Authorization"))
        with self.assertRaises(ValueError):
            redirect.redirect_request(first, None, 302, "", {}, "http://example.invalid")

    def test_small_artifact_needs_no_additional_requests(self):
        self.data = b"tiny"
        self.assertEqual(len(self.download(self.response)), 1)
        self.assertEqual(self.path.read_bytes(), self.data)

    def test_range_ignored_uses_existing_response(self):
        result = io.BytesIO(self.data)
        result.status = 200
        self.assertEqual(len(self.download(lambda _: result)), 1)
        self.assertEqual(self.path.read_bytes(), self.data)

    def test_wrong_range_and_short_reads_reject_partial_file(self):
        for defect in ("wrong_offset", "short", "ignored"):
            def fetch(request):
                result = self.response(request)
                if request.full_url == self.url:
                    if defect == "wrong_offset":
                        result.headers["Content-Range"] = "bytes 0-15/211"
                    elif defect == "short":
                        result.truncate(1)
                    else:
                        result.status = 200
                return result

            with self.assertRaises(ValueError):
                self.download(fetch)


if __name__ == "__main__":
    unittest.main()
