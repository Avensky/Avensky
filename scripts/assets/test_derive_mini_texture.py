import hashlib
import unittest
from derive_mini_texture import (
    BUCKET, IMAGE_SHA, SOURCE_BYTES, SOURCE_KEY, SOURCE_SHA, Plan, checksum,
    checked_plan, session_policy, upload_verified,
)

def inputs(mode="dry-run", sha="", size=""):
    return {
        "DERIVE_MODE": mode,
        "DERIVE_SOURCE_SHA": SOURCE_SHA,
        "DERIVE_SOURCE_BYTES": str(SOURCE_BYTES),
        "DERIVE_EXPECTED_SHA": sha,
        "DERIVE_EXPECTED_BYTES": size,
    }

def report(data):
    return {
        "sourceSha256": SOURCE_SHA, "derivedSha256": hashlib.sha256(data).hexdigest(),
        "imageSha256": IMAGE_SHA, "canonicalImage": 2, "duplicateImage": 4,
        "imageMime": "image/jpeg", "sourceBytes": SOURCE_BYTES, "derivedBytes": len(data),
        "removedBinBytes": 388764, "bytesSaved": SOURCE_BYTES-len(data),
        "originalBufferViews": 184, "derivedBufferViews": 183,
    }

class Stream:
    def __init__(self, data):
        self.data = data
        self.closed = False
    def iter_chunks(self, chunk_size):
        yield self.data
    def close(self):
        self.closed = True

class FakeStorage:
    def __init__(self):
        self.calls = []
        self.data = None
    def put_object(self, **kwargs):
        self.calls.append(("put", kwargs))
        self.data = kwargs["Body"]
        self.meta = kwargs["Metadata"]
    def head_object(self, **kwargs):
        self.calls.append(("head", kwargs))
        return {"ContentLength": len(self.data), "ChecksumSHA256": checksum(self.meta["sha256"]),
                "ServerSideEncryption": "AES256", "Metadata": self.meta}
    def get_object(self, **kwargs):
        self.calls.append(("get", kwargs))
        return {"ContentLength": len(self.data), "ChecksumSHA256": checksum(self.meta["sha256"]),
                "Body": Stream(self.data)}

class MiniRunnerTests(unittest.TestCase):
    def test_main_push_allows_only_read_only_dry_run(self):
        main_push = {"GITHUB_EVENT_NAME": "push", "GITHUB_REF": "refs/heads/main"}
        plan = checked_plan({**main_push, **inputs()})
        self.assertEqual(plan.mode, "dry-run")
        self.assertIsNone(plan.destination)
        self.assertEqual(len(session_policy(plan)["Statement"]), 1)
        self.assertEqual(session_policy(plan)["Statement"][0]["Action"], "s3:GetObject")
        publish = inputs("publish", "3"*64, "15579372")
        with self.assertRaisesRegex(ValueError, "manual dispatch"):
            checked_plan({**main_push, **publish})
        for overrides in [{"GITHUB_EVENT_NAME": "pull_request"}, {"GITHUB_REF": "refs/heads/work"}]:
            with self.assertRaises(ValueError):
                checked_plan({**main_push, **inputs(), **overrides})
        dispatched = checked_plan({**main_push, **publish, "GITHUB_EVENT_NAME": "workflow_dispatch"})
        self.assertEqual(dispatched.mode, "publish")

    def test_dry_run_scope_is_source_get_only(self):
        plan = Plan.from_env(inputs())
        self.assertIsNone(plan.destination)
        self.assertEqual(session_policy(plan)["Statement"], [{
            "Effect": "Allow", "Action": "s3:GetObject",
            "Resource": f"arn:aws:s3:::{BUCKET}/{SOURCE_KEY}"}])
        client = FakeStorage()
        with self.assertRaises(ValueError):
            upload_verified(client, plan, b"test", report(b"test"))
        self.assertEqual(client.calls, [])

    def test_publish_requires_exact_input_and_fresh_digest_size(self):
        bad = [
            inputs(""), inputs("publish"), inputs("publish", SOURCE_SHA, "42"),
            inputs("publish", "0"*64, str(SOURCE_BYTES)),
            inputs("dry-run", "0"*64, "42"),
        ]
        wrong_source = inputs(); wrong_source["DERIVE_SOURCE_SHA"] = "1"*64
        wrong_size = inputs(); wrong_size["DERIVE_SOURCE_BYTES"] = "1"
        for e in bad + [wrong_source, wrong_size]:
            with self.subTest(e=e), self.assertRaises(ValueError):
                Plan.from_env(e)

    def test_conditional_exact_destination_write_and_full_readback(self):
        data = b"synthetic test bytes"
        sha = hashlib.sha256(data).hexdigest()
        plan = Plan.from_env(inputs("publish", sha, str(len(data))))
        policy = session_policy(plan)
        self.assertEqual(policy["Statement"][0]["Resource"], f"arn:aws:s3:::{BUCKET}/{SOURCE_KEY}")
        self.assertEqual(policy["Statement"][1]["Resource"], f"arn:aws:s3:::{BUCKET}/staging/objects/{sha}")
        self.assertNotIn("*", str(policy))
        client = FakeStorage()
        result = upload_verified(client, plan, data, report(data))
        self.assertEqual([c[0] for c in client.calls], ["put", "head", "get"])
        put = client.calls[0][1]
        self.assertEqual(put["IfNoneMatch"], "*")
        self.assertEqual(put["Key"], f"staging/objects/{sha}")
        self.assertEqual(put["ChecksumSHA256"], checksum(sha))
        self.assertTrue(result["published"] and result["readbackVerified"])

    def test_mismatch_stops_before_storage_write(self):
        data = b"test"
        plan = Plan.from_env(inputs("publish", "0"*64, str(len(data))))
        client = FakeStorage()
        with self.assertRaises(ValueError):
            upload_verified(client, plan, data, report(data))
        self.assertEqual(client.calls, [])

if __name__ == "__main__":
    unittest.main()
