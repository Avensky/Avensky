import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from zipfile import ZipFile

import archive_tickets as a
from wardrobe_delivery import HOST


class Reply(io.BytesIO):
    status = 200

    def __init__(self, data):
        super().__init__(data)
        self.headers = {"Content-Length": str(len(data))}


class ArchiveTicketsTest(unittest.TestCase):
    def test_logan_ticket_is_single_and_exact(self):
        row = a.logan_row()
        key = "staging/objects/" + row["sha256"]
        self.assertEqual(a.objects([row]), {key: row})
        for stmt in json.loads(a.policy([row]))["Statement"]:
            self.assertEqual(stmt["Resource"], ["arn:aws:s3:::" + a.BUCKET + "/" + key])
        for bad in ([row, row], [row, dict(row, kind="zip")], [dict(row, kind="zip"), row],
                    [dict(row, size=row["size"] + 1)], [dict(row, size=float(row["size"]))],
                    [dict(row, sha256="0"*64)], [dict(row, key=key)]):
            with self.assertRaises(a.AssetError):
                a.policy(bad)

    def test_logan_preflight_and_sender(self):
        data = b"glTF" + (2).to_bytes(4, "little") + (12).to_bytes(4, "little")
        digest = hashlib.sha256(data).hexdigest()
        row = dict(kind="logan-home", sha256=digest, size=len(data))
        key = "staging/objects/" + digest
        with tempfile.TemporaryDirectory() as folder, patch.object(a, "logan_row", return_value=row), \
                patch.object(a, "github_ready", return_value=True) as ready, \
                patch.object(a, "authorize", return_value={key: {}}) as auth, \
                patch.object(a, "send") as send:
            file = Path(folder).resolve() / Path(a.LOGAN_URL).name
            with self.assertRaises(a.AssetError):
                a.logan_home(folder, True)
            file.write_bytes(data[:-1] + b"X")
            with self.assertRaises(a.AssetError):
                a.logan_home(folder, True)
            file.write_bytes(data)
            a.logan_home(folder, False)
            ready.assert_not_called()
            auth.assert_not_called()
            with patch.object(a, "make_recipient", return_value=(None, file)):
                a.logan_home(folder, True)
            self.assertEqual(auth.call_args.args[0], [row])
            self.assertEqual(send.call_args.args[1:], (row, file, {}))

    def test_interior_scope(self):
        rows = [dict(kind="interior", sha256=h, size=n)
                for h, (_, n) in a.interior_rows().items()]
        expected = {"staging/objects/" + row["sha256"] for row in rows}
        self.assertEqual(set(a.objects(rows)), expected)
        for statement in json.loads(a.policy(rows))["Statement"]:
            self.assertEqual(set(statement["Resource"]),
                             {"arn:aws:s3:::" + a.BUCKET + "/" + k for k in expected})
        first = rows[0]
        for bad in ([dict(first, size=first["size"] + 1)], [dict(first, sha256="f"*64)],
                    [first, first], [first, dict(first, kind="zip")]):
            with self.assertRaises(a.AssetError):
                a.policy(bad)

    def test_furniture_batches(self):
        rows = [dict(kind="interior", sha256=h, size=n)
                for h, (_, n) in a.interior_rows(a.FURNITURE).items()]
        self.assertEqual(len(rows), 16)
        for i in range(0, len(rows), a.LIMIT):
            self.assertLessEqual(len(a.policy(rows[i:i+a.LIMIT])), 2048)
        with self.assertRaises(a.AssetError):
            a.policy(rows)

    def test_interior_preflight(self):
        with patch.object(a, "authorize") as request:
            with self.assertRaises(a.AssetError):
                a.interiors(self.work, True)
            request.assert_not_called()

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)
        self.src = self.work / "sources"
        self.src.mkdir()
        self.path = self.src / "private-name.zip"
        with ZipFile(self.path, "w") as z:
            z.writestr("scene", b"abc")
        self.data = self.path.read_bytes()
        self.row = dict(kind="zip", sha256=hashlib.sha256(self.data).hexdigest(), size=len(self.data))

    def test_policy_and_limits(self):
        rows = [dict(self.row, sha256=f"{i:064x}") for i in range(14)]
        unique = {r["sha256"]: r for r in rows}
        self.assertEqual([len(x) for x in a.batches(unique)], [6, 6, 2])
        encoded = a.policy(rows[:6])
        self.assertLessEqual(len(encoded), 2048)
        self.assertNotIn("*", encoded)
        get, put = json.loads(encoded)["Statement"]
        self.assertEqual(get["Resource"], put["Resource"])
        self.assertEqual(len(get["Resource"]), 6)
        self.assertEqual(put["Condition"]["StringEquals"]["s3:x-amz-acl"], a.OWNER_ACL)
        for group in ([], rows[:7], [self.row]*2, [dict(self.row, size=True)],
                      [dict(self.row, kind="../other")], [dict(self.row, size=a.MAX_BYTES+1)],
                      [dict(self.row, path="private-name.zip")], [dict(self.row, sha256="*")]):
            with self.subTest(group=group), self.assertRaises(a.AssetError):
                a.policy(group)
        rows[0]["size"] = a.MAX_BYTES
        self.assertEqual([len(x) for x in a.batches(unique)], [1, 6, 6, 1])

    def test_encryption_and_write_binding(self):
        key, cert = a.make_recipient(self.work / "keys")
        sealed = self.work / "ticket.cms"
        s3 = Mock()
        s3.generate_presigned_url.side_effect = lambda op, Params, ExpiresIn: (
            f"https://{HOST}/{Params['Key']}?signed={op}")
        a.issue(s3, [self.row], cert, sealed)
        self.assertNotIn(b"https://", sealed.read_bytes())
        grants = a.open_ticket(key, sealed)
        self.assertEqual(set(grants), set(a.objects([self.row])))
        for call in s3.generate_presigned_url.call_args_list:
            self.assertEqual(call.kwargs["ExpiresIn"], 900)
            if call.args[0] == "put_object":
                params = call.kwargs["Params"]
                self.assertEqual(params["ACL"], a.OWNER_ACL)
                self.assertEqual(params["IfNoneMatch"], "*")
                self.assertEqual(params["ContentLength"], len(self.data))
                self.assertEqual(params["ChecksumSHA256"], a.checksum(self.row["sha256"]))

    def test_wrong_destination(self):
        path = next(iter(a.objects([self.row])))
        bad = {path: {"put": "https://wrong.example/upload", "get": "https://wrong.example/get"}}
        run = json.dumps([{"databaseId": 3, "displayTitle": "Archive ticket abc"}])
        with patch.object(a, "gh", return_value=run), patch.object(a, "await_authorization", return_value=1), \
                patch.object(a.secrets, "token_hex", return_value="abc"), patch.object(a, "open_ticket", return_value=bad):
            with self.assertRaises(a.AssetError):
                a.authorize([self.row], "key", "cert")

    def test_streaming_conditional_put_and_retry(self):
        grant = {"get": "https://test/get", "put": "https://test/put"}
        for conflict in (False, True):
            http = Mock()
            http.open.side_effect = [HTTPError("get", 403, "", {}, None),
                                     HTTPError("put", 412, "", {}, None) if conflict else Reply(b""),
                                     Reply(self.data)]
            a.send(http, self.row, self.path, grant)
            request = http.open.call_args_list[1].args[0]
            self.assertTrue(hasattr(request.data, "read"))
            self.assertEqual(request.get_header("Content-length"), str(len(self.data)))
            self.assertEqual(request.get_header("If-none-match"), "*")
            self.assertEqual(request.get_header("X-amz-acl"), a.OWNER_ACL)
            self.assertEqual(request.get_header("X-amz-checksum-sha256"), a.checksum(self.row["sha256"]))
        http = Mock()
        http.open.return_value = Reply(self.data)
        a.send(http, self.row, self.path, grant)
        self.assertEqual(http.open.call_count, 1)

    def test_duplicates_and_failed_readback_prevent_false_success(self):
        (self.src / "duplicate.zip").write_bytes(self.data)
        auth = lambda rows, *_: {key: {"get": "https://test/get", "put": "https://test/put"} for key in a.objects(rows)}
        idx = json.dumps(a.scan(self.src), sort_keys=True, separators=(",", ":")).encode("ascii")
        with patch.object(a, "github_ready", return_value=True), patch.object(a, "authorize", side_effect=auth) as calls, \
                patch.object(a, "build_opener") as http, patch.object(a, "make_recipient", return_value=("key", self.path)):
            http.return_value.open.side_effect = [Reply(self.data), Reply(idx)]
            a.publish(self.src)
            self.assertEqual(calls.call_count, 2)
            self.assertEqual(calls.call_args_list[0].args[0], [self.row])
            self.assertEqual(calls.call_args_list[1].args[0][0]["sha256"], hashlib.sha256(idx).hexdigest())
            calls.reset_mock()
            http.return_value.open.side_effect = [Reply(b"x"*len(self.data))]
            with self.assertRaises(a.AssetError):
                a.publish(self.src)
            self.assertEqual(calls.call_count, 1)
