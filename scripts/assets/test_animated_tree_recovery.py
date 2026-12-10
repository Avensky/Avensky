import copy
from datetime import datetime, timedelta, timezone
import hashlib
import io
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError

import animated_tree_recovery as recovery
from staging_upload import AssetError
from wardrobe_delivery import HOST, make_recipient, open_ticket


class Response(io.BytesIO):
    status = 200

    def __init__(self, data, length=None):
        super().__init__(data)
        self.headers = {"Content-Length": str(len(data) if length is None else length)}


class TreeRecoveryTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.data = struct.pack("<4sII", b"glTF", 2, 16) + b"{}  "
        sha = hashlib.sha256(self.data).hexdigest()
        self.row = {"url": "/models/staging-evaluation/world/trees/birches/birch-1/lod0.glb",
                    "sha256": sha, "size": len(self.data), "key": "staging/objects/" + sha}
        self.url = f"https://{HOST}/{self.row['key']}?signature=PRIVATE_SIGNING_DETAILS"
        self.now = datetime.now(timezone.utc)
        self.ticket = {"kind": recovery.KIND, "sourceCommit": "a" * 40, "workflowRunId": "123",
                       "recipientSha256": "b" * 64, "issuedAt": self.now.isoformat(),
                       "expiresAt": (self.now + timedelta(seconds=900)).isoformat(),
                       "objects": [{**self.row, "get": self.url}]}

    def test_real_catalog_is_fixed_six_digest_gets_and_drift_fails(self):
        selected = recovery.rows()
        self.assertEqual(len(selected), 6)
        encoded = recovery.policy(selected)
        self.assertLessEqual(len(encoded), 2048)
        self.assertNotIn("*", encoded)
        statement, = json.loads(encoded)["Statement"]
        self.assertEqual(statement["Action"], "s3:GetObject")
        self.assertEqual(len(statement["Resource"]), 6)
        catalog = json.loads(recovery.CATALOG.read_text())
        path = self.root / "catalog.json"
        for change in ("hash", "size", "duplicate", "missing"):
            altered = copy.deepcopy(catalog)
            row = next(row for row in altered if row["url"] == selected[0]["url"])
            if change == "hash": row["sha256"] = "0" * 64
            elif change == "size": row["size"] += 1
            elif change == "duplicate": altered.append(row)
            else: altered.remove(row)
            path.write_text(json.dumps(altered))
            with self.subTest(change=change), self.assertRaises(AssetError):
                recovery.rows(path)

    def test_encrypted_issue_reads_every_byte_and_has_no_write_grant(self):
        key, cert = make_recipient(self.root / "recipient")
        client = Mock()
        body = io.BytesIO(self.data)
        client.get_object.return_value = {"Body": body, "ContentLength": len(self.data),
                                         "ResponseMetadata": {"HTTPStatusCode": 200}}
        client.generate_presigned_url.return_value = self.url
        sealed, receipt = self.root / "ticket.cms", self.root / "verification.json"
        recovery.issue(client, [self.row], cert, sealed, receipt, "a" * 40, "123")
        self.assertTrue(body.closed)
        client.get_object.assert_called_once_with(Bucket=recovery.BUCKET, Key=self.row["key"])
        client.generate_presigned_url.assert_called_once_with(
            "get_object", Params={"Bucket": recovery.BUCKET, "Key": self.row["key"]}, ExpiresIn=900)
        self.assertNotIn(b"https://", sealed.read_bytes())
        ticket = open_ticket(key, sealed)
        self.assertEqual(set(ticket["objects"][0]), {*self.row, "get"})
        self.assertTrue(json.loads(receipt.read_text())["verified"])
        self.assertNotIn("PRIVATE_SIGNING_DETAILS", receipt.read_text())
        self.assertNotIn("put_object", str(client.mock_calls))

    def test_corrupt_remote_bytes_never_issue_a_ticket(self):
        _, cert = make_recipient(self.root / "recipient")
        client = Mock()
        client.get_object.return_value = {"Body": io.BytesIO(self.data[:-1] + b"x"),
                                         "ContentLength": len(self.data),
                                         "ResponseMetadata": {"HTTPStatusCode": 200}}
        sealed, receipt = self.root / "ticket.cms", self.root / "verification.json"
        with self.assertRaises(AssetError):
            recovery.issue(client, [self.row], cert, sealed, receipt, "a" * 40, "123")
        self.assertFalse(sealed.exists())
        client.generate_presigned_url.assert_not_called()
        self.assertFalse(json.loads(receipt.read_text())["verified"])

    def test_scope_lifetime_and_extra_write_grants_are_rejected(self):
        valid = recovery.validate_ticket(self.ticket, [self.row], "b" * 64, self.now)
        self.assertEqual(valid, [self.url])
        for change in ("host", "path", "put", "extra", "expired", "recipient"):
            ticket = copy.deepcopy(self.ticket)
            if change == "host": ticket["objects"][0]["get"] = self.url.replace(HOST, "other.invalid")
            elif change == "path": ticket["objects"][0]["get"] = self.url.replace(self.row["sha256"], "0" * 64)
            elif change == "put": ticket["objects"][0]["put"] = self.url
            elif change == "extra": ticket["objects"].append(ticket["objects"][0])
            elif change == "recipient": ticket["recipientSha256"] = "c" * 64
            else:
                ticket["issuedAt"] = (self.now - timedelta(seconds=901)).isoformat()
                ticket["expiresAt"] = (self.now - timedelta(seconds=1)).isoformat()
            with self.subTest(change=change), self.assertRaises(AssetError):
                recovery.validate_ticket(ticket, [self.row], "b" * 64, self.now)

    def test_recover_preserves_paths_full_hashes_and_existing_files(self):
        opener = Mock()
        opener.open.return_value = Response(self.data)
        payload = subprocess.CompletedProcess([], 0, json.dumps(self.ticket).encode(), b"")
        out, receipt = self.root / "private", self.root / "private/receipt.json"
        args = ([self.row], self.root / "ticket.cms", self.root / "key.pem", out, receipt)
        with patch.object(recovery.subprocess, "run", return_value=payload), \
                patch.object(recovery, "certificate_hash", return_value="b" * 64):
            recovery.recover(*args, opener=opener)
            target = out / self.row["url"].lstrip("/")
            self.assertEqual(target.read_bytes(), self.data)
            self.assertEqual(target.stat().st_mode & 0o777, 0o600)
            self.assertEqual(opener.open.call_args.args[0].get_method(), "GET")
            recovery.recover(*args, opener=opener)
            self.assertEqual(opener.open.call_count, 1)
            target.write_bytes(b"keep this unrelated file")
            with self.assertRaises(AssetError): recovery.recover(*args, opener=opener)
            self.assertEqual(target.read_bytes(), b"keep this unrelated file")
        self.assertNotIn("PRIVATE_SIGNING_DETAILS", receipt.read_text())
        self.assertFalse(list(out.glob(".recover-*")))

    def test_download_rejects_bad_hash_partial_and_expired_grants_without_leaks(self):
        for change in ("hash", "partial", "oversize", "expired"):
            opener = Mock()
            if change == "expired":
                opener.open.side_effect = HTTPError(self.url, 403, "PRIVATE_SIGNING_DETAILS", {},
                                                   io.BytesIO(b"<Error><Code>ExpiredToken</Code></Error>"))
            else:
                data = self.data[:-1] + b"x" if change == "hash" else self.data
                if change == "oversize": data += b"x"
                response = Response(data, len(self.data))
                if change == "partial": response.status = 206
                opener.open.return_value = response
            with self.subTest(change=change), self.assertRaises(AssetError) as caught:
                recovery.download(opener, self.url, self.row, self.root / (change + ".glb"))
            self.assertNotIn("PRIVATE_SIGNING_DETAILS", str(caught.exception))
            if change == "expired": self.assertIn("rerun the authorization job", str(caught.exception))

    def test_private_paths_cannot_enter_any_git_checkout(self):
        repo = self.root / "other-checkout"
        repo.mkdir()
        (repo / ".git").write_text("gitdir: somewhere")
        with self.assertRaises(AssetError): recovery.private_path(repo / "models/model.glb")


if __name__ == "__main__":
    unittest.main()
