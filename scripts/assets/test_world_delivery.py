import hashlib
import io
import unittest
from unittest.mock import patch
import zipfile

import world_delivery as w


class Failure(Exception):
    def __init__(self, code):
        self.response = {"Error": {"Code": code}}


class S3:
    def __init__(self):
        self.files = {}
        self.puts = []

    def get_object(self, Bucket, Key):
        if Key not in self.files:
            raise Failure("AccessDenied")
        return {"Body": io.BytesIO(self.files[Key]), "ContentLength": len(self.files[Key])}

    def put_object(self, **params):
        self.puts.append(params)
        if params["Key"] in self.files:
            raise Failure("PreconditionFailed")
        self.files[params["Key"]] = params["Body"]


class Delivery(unittest.TestCase):
    def setUp(self):
        self.s3 = S3()
        self.data = b"model" * 5
        self.row = dict(url=w.CITY + "test.glb", size=len(self.data), sha256=hashlib.sha256(self.data).hexdigest())
        self.keys = w.layouts(self.row)

    def test_both_named_layouts(self):
        for i in (2, 1):
            self.s3.files[self.keys[i]] = self.data
            self.assertEqual(w.probe(self.s3, self.row), ["AccessDenied"] * i + ["Verified"])

    def test_corrupt_digest_shadows_valid_fallback(self):
        self.s3.files[self.keys[1]] = self.data
        self.s3.files[self.keys[0]] = b"x" * len(self.data)
        self.assertEqual(w.probe(self.s3, self.row), ["HashMismatch"])
        self.s3.files[self.keys[0]] = b"bad"
        self.assertEqual(w.probe(self.s3, self.row), ["SizeMismatch"])

    def test_scoped_sessions(self):
        self.assertNotIn("PutObject", w.policy(self.keys))
        for key in ("staging/objects/*", "staging/../a", "other/objects/abc", "staging/objects/?"):
            with self.assertRaises(ValueError):
                w.policy([key])
        with self.assertRaises(ValueError):
            w.policy(self.keys, [self.keys[1]])
        with self.assertRaises(ValueError):
            w.policy(["staging/objects/" + str(i) for i in range(100)])
        with self.assertRaises(ValueError):
            w.layouts(dict(self.row, url="/models/../unexpected.glb"))

    def test_repair_validates_before_any_write_and_never_replaces(self):
        with zipfile.ZipFile(io.BytesIO(), "w") as z, patch.object(w, "session", return_value=self.s3):
            z.writestr("assets/test.glb", self.data)
            with self.assertRaises(ValueError):
                w.repair([self.row, dict(self.row, sha256="a"*64)], z, "assets/")
            self.assertFalse(self.s3.puts)
            w.repair([self.row], z, "assets/")
            self.assertEqual(self.s3.puts[0]["IfNoneMatch"], "*")
            self.assertEqual(self.s3.puts[0]["ACL"], "bucket-owner-full-control")
            self.assertEqual(self.s3.files, {self.keys[0]: self.data})
            self.s3.files[self.keys[0]] = b"corrupt"
            with self.assertRaises(ValueError):
                w.repair([self.row], z, "assets/")
            self.assertEqual(self.s3.files[self.keys[0]], b"corrupt")
