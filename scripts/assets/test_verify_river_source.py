import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import verify_river_source as source


class RiverSourceVerificationTests(unittest.TestCase):
    def setUp(self):
        self.data = b"PK\x03\x04" + b"private river archive" * 8
        self.sha = hashlib.sha256(self.data).hexdigest()
        self.row = source.selected_object(
            f"{source.PREFIX}{self.sha}/river pass.zip", len(self.data), self.sha)

    def test_existing_receipt_selects_only_the_established_source(self):
        receipt = {"river": {"uri": f"s3://{source.BUCKET}/{self.row['key']}",
                             "bytes": len(self.data), "sha256": self.sha,
                             "full_readback_verified": False}}
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "receipt.json"
            path.write_text(json.dumps(receipt))
            self.assertEqual(source.from_receipt(path), self.row)
            receipt["river"]["uri"] = f"s3://another-bucket/{self.row['key']}"
            path.write_text(json.dumps(receipt))
            with self.assertRaisesRegex(source.VerificationError, "invalid_source_locator"):
                source.from_receipt(path)

    def test_exact_key_digest_and_expected_length_are_required(self):
        for key in ("staging/objects/something", self.row["key"] + "/extra",
                    self.row["key"].replace("river-pass", "other-pack")):
            with self.assertRaises(source.VerificationError):
                source.selected_object(key, len(self.data))
        with self.assertRaisesRegex(source.VerificationError, "receipt_digest"):
            source.selected_object(self.row["key"], len(self.data), "0" * 64)
        with self.assertRaises(source.VerificationError):
            source.selected_object(self.row["key"], True)

    def test_full_readback_hashes_bytes_and_rejects_truncation_corruption_and_extra_bytes(self):
        self.assertEqual(source.hash_source(io.BytesIO(self.data), self.row),
                         {"bytes": len(self.data), "sha256": self.sha})
        for data in (self.data[:-1], self.data[:-1] + b"?", self.data + b"extra"):
            with self.assertRaises(source.VerificationError):
                source.hash_source(io.BytesIO(data), self.row)

    def test_matching_non_zip_is_not_accepted(self):
        data = b"this is not a source zip archive"
        sha = hashlib.sha256(data).hexdigest()
        row = source.selected_object(f"{source.PREFIX}{sha}/river pass.zip", len(data))
        with self.assertRaisesRegex(source.VerificationError, "expected_zip"):
            source.hash_source(io.BytesIO(data), row)

    def test_access_denied_is_not_proof_of_absence(self):
        self.assertIsNone(source.aws_failure("An error occurred (403) when calling HeadObject").found)
        self.assertFalse(source.aws_failure("An error occurred (NoSuchKey) when calling GetObject").found)

    def test_failed_get_is_classified_before_empty_stream_hash_validation(self):
        class Process:
            stdout = io.BytesIO(b"")

            def __enter__(self):
                return self

            def __exit__(self, *args):
                pass

            def wait(self):
                return 1

            def kill(self):
                pass

        reader = object.__new__(source.Reader)
        reader.command, reader.env = ["aws"], {}
        calls = []

        def denied(command, **kwargs):
            calls.append(command)
            kwargs["stderr"].write(b"An error occurred (403) when calling GetObject")
            return Process()

        with patch.object(source.subprocess, "Popen", side_effect=denied):
            with self.assertRaisesRegex(source.VerificationError, "storage_access_denied") as error:
                reader.readback(self.row)
        self.assertIsNone(error.exception.found)
        self.assertEqual(calls[0][1:3], ["s3", "cp"])
        self.assertEqual(calls[0][-2:], ["-", "--only-show-errors"])

    def test_existing_metadata_cannot_replace_full_readback(self):
        expected = self.row

        class Reader:
            read = False

            def head(self, key):
                return {"ContentLength": expected["bytes"], "Metadata": {"sha256": expected["sha256"]}}

            def readback(self, row):
                self.read = True
                return source.hash_source(io.BytesIO(self_data), row)

        self_data = self.data
        reader = Reader()
        source.verify(reader, self.row)
        self.assertTrue(reader.read)

    def test_listing_is_scoped_and_follows_pages_without_selecting_other_files(self):
        calls, row = [], self.row

        class Reader(source.Reader):
            def __init__(self):
                pass

            def metadata(self, *args):
                calls.append(args)
                if len(calls) == 1:
                    return {"Contents": [{"Key": source.PREFIX + "notes.txt", "Size": 23}],
                            "IsTruncated": True, "NextContinuationToken": "next"}
                return {"Contents": [{"Key": row["key"], "Size": row["bytes"]}]}

        self.assertEqual(Reader().locate(), [row])
        self.assertEqual(len(calls), 2)
        for args in calls:
            self.assertEqual(args[args.index("--prefix") + 1], source.PREFIX)
            self.assertEqual(args[0:2], ("s3api", "list-objects-v2"))
        self.assertEqual(calls[1][-2:], ("--continuation-token", "next"))


if __name__ == "__main__":
    unittest.main()
