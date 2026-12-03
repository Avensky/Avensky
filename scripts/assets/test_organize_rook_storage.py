import contextlib
import hashlib
import io
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import organize_rook_storage as organizer
import verify_rook_storage as verifier


ETAG = '"0123456789abcdef0123456789abcdef-2"'
CHANGED_ETAG = '"fedcba9876543210fedcba9876543210"'


def synthetic_glb():
    payload = b'{"asset":{"version":"2.0"}}'
    payload += b" " * (-len(payload) % 4)
    chunk = struct.pack("<I4s", len(payload), b"JSON") + payload
    return struct.pack("<4sII", b"glTF", 2, 12 + len(chunk)) + chunk


class StorageError(Exception):
    def __init__(self, code):
        super().__init__("SECRET https://private.invalid/?credential=hidden")
        self.response = {"Error": {"Code": code, "Message": str(self)}}


class TrackedBody(io.BytesIO):
    def __init__(self, data, key, events, *, fail_at=None, close_error=False):
        super().__init__(data)
        self.key, self.events = key, events
        self.fail_at, self.close_error = fail_at, close_error
        self.read_limits = []

    def read(self, limit=-1):
        if limit <= 0:
            raise AssertionError("An unbounded or empty read is forbidden")
        self.read_limits.append(limit)
        if self.fail_at is not None and self.tell() >= self.fail_at:
            raise TimeoutError("SECRET credential transport details")
        chunk = super().read(min(limit, 7))
        self.events.append(("read", self.key, len(chunk)))
        return chunk

    def close(self):
        self.events.append(("close", self.key))
        super().close()
        if self.close_error:
            raise OSError("SECRET response details")


class Store:
    """Simulate conditional S3 behavior, with no HEAD, list, delete, or upload API."""

    def __init__(self, plan, data):
        self.plan = plan
        self.objects = {plan.source_key: data}
        self.etag = ETAG
        self.events, self.copies, self.bodies = [], [], []
        self.get_errors, self.responses, self.stream_options = {}, {}, {}
        self.before_copy = None
        self.copy_error = None
        self.corrupt_copy = False

    def get_object(self, *, Bucket, Key):
        if Bucket != "caring-vegan" or Key not in (self.plan.source_key, *self.plan.destination_keys):
            raise AssertionError("Storage read exceeded approved scope")
        self.events.append(("get", Key))
        if Key in self.get_errors:
            raise StorageError(self.get_errors[Key])
        if Key not in self.objects:
            raise StorageError("NoSuchKey")
        data = self.objects[Key]
        body = TrackedBody(data, Key, self.events, **self.stream_options.get(Key, {}))
        self.bodies.append(body)
        response = {"ResponseMetadata": {"HTTPStatusCode": 200},
                    "ContentLength": len(data), "ETag": self.etag, "Body": body}
        response.update(self.responses.get(Key, {}))
        return response

    def copy_object(self, **kwargs):
        self.events.append(("copy", kwargs["Key"]))
        self.copies.append(kwargs)
        if self.before_copy:
            self.before_copy(self)
        if self.copy_error:
            raise self.copy_error
        if kwargs["CopySourceIfMatch"] != self.etag or kwargs["Key"] in self.objects:
            raise StorageError("PreconditionFailed")
        data = self.objects[kwargs["CopySource"]["Key"]]
        self.objects[kwargs["Key"]] = data[:-1] + b"x" if self.corrupt_copy else data
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}


class OrganizeRookStorageTests(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        (self.root / organizer.PENDING_CATALOG_PATH).parent.mkdir(parents=True)
        (self.root / organizer.PLAN_PATH).parent.mkdir(parents=True)
        (self.root / organizer.REGISTRY_PATH).write_text("[]")
        self.receipt_path = self.root / "receipt.json"
        self.data = synthetic_glb()
        self.write_release(self.data)

    def write_release(self, data):
        self.release = verifier.Release(hashlib.sha256(data).hexdigest(), len(data))
        self.catalog_row = {organizer.MODEL_URL: {
            "sha256": self.release.sha256, "size": self.release.size}}
        (self.root / organizer.PENDING_CATALOG_PATH).write_text(json.dumps(self.catalog_row))
        self.plan_metadata = {
            "schemaVersion": 1, "requestId": "synthetic-organization-1",
            "asset": organizer.MODEL_URL, "bucket": "caring-vegan", "region": "us-west-2",
            "sha256": self.release.sha256, "size": self.release.size,
            "sourceKey": organizer.SOURCE_PREFIX + self.release.sha256,
            "destinationKeys": [self.release.key,
                                f"staging/objects/characters/rook/rook-dorian--{self.release.sha256[:12]}.glb"],
        }
        (self.root / organizer.PLAN_PATH).write_text(json.dumps(self.plan_metadata))
        self.plan = organizer.load_plan(self.root)

    def run_command(self, command, store=None, factory=None):
        stdout = io.StringIO()
        factory = factory if factory is not None else Mock(return_value=store)
        with patch.object(organizer, "ROOT", self.root), contextlib.redirect_stdout(stdout):
            status = organizer.main([
                command, "--receipt", str(self.receipt_path),
                "--commit", "a" * 40, "--run-id", "12345",
            ], client_factory=factory)
        return status, json.loads(self.receipt_path.read_text()), stdout.getvalue(), factory

    def test_full_source_eof_and_close_precede_copies_and_all_readbacks_match(self):
        store = Store(self.plan, self.data)
        status, receipt, output, _ = self.run_command("organize", store)
        self.assertEqual(status, 0)
        self.assertTrue(receipt["verified"])
        self.assertEqual(receipt["status"], "verified")
        self.assertNotIn("errorCode", receipt)
        first_copy = store.events.index(("copy", self.plan.destination_keys[0]))
        self.assertLess(store.events.index(("read", self.plan.source_key, 0)), first_copy)
        self.assertLess(store.events.index(("close", self.plan.source_key)), first_copy)
        self.assertEqual([event[1] for event in store.events if event[0] == "get"],
                         [self.plan.source_key, *self.plan.destination_keys])
        self.assertEqual(len(store.bodies), 3)
        for body in store.bodies:
            self.assertTrue(body.closed)
            self.assertEqual(body.read_limits[-1], 1)
        for row in [receipt["source"], *receipt["destinations"]]:
            self.assertTrue(row["verified"])
            self.assertEqual(row["observed"], receipt["expected"])
        self.assertEqual(receipt["source"]["etag"], ETAG)
        self.assertEqual(json.loads(output), receipt)
        self.assertEqual(store.objects[self.plan.source_key], self.data)

    def test_copies_pin_verified_source_preserve_destinations_and_exclude_extra_data(self):
        store = Store(self.plan, self.data)
        self.run_command("organize", store)
        self.assertEqual(store.copies, [{
            "Bucket": "caring-vegan", "Key": key,
            "CopySource": {"Bucket": "caring-vegan", "Key": self.plan.source_key},
            "CopySourceIfMatch": ETAG, "IfNoneMatch": "*", "ACL": "bucket-owner-full-control",
            "ChecksumAlgorithm": "SHA256", "ContentType": "model/gltf-binary",
            "MetadataDirective": "REPLACE", "TaggingDirective": "REPLACE",
            "AnnotationDirective": "EXCLUDE",
        } for key in self.plan.destination_keys])

    def test_invalid_source_never_reaches_copy(self):
        for mutation, response, code in (
            (self.data[:-1] + b"x", {}, "object_sha256_mismatch"),
            (self.data, {"ResponseMetadata": {"HTTPStatusCode": 206}}, "incomplete_object_response"),
            (self.data, {"ContentRange": "bytes 0-15/56"}, "incomplete_object_response"),
            (self.data, {"ContentLength": len(self.data) + 1}, "content_length_mismatch"),
            (self.data[:-1], {"ContentLength": len(self.data)}, "object_size_mismatch"),
            (self.data + b"extra", {"ContentLength": len(self.data)}, "object_size_mismatch"),
        ):
            with self.subTest(code=code, response=response):
                store = Store(self.plan, mutation)
                store.responses[self.plan.source_key] = response
                status, receipt, _, _ = self.run_command("organize", store)
                self.assertEqual(status, 1)
                self.assertFalse(receipt["verified"])
                self.assertEqual(receipt["source"]["errorCode"], code)
                self.assertEqual(store.copies, [])
                self.assertTrue(store.bodies[0].closed)

    def test_invalid_glb_fails_even_with_matching_sha_and_length(self):
        data = b"nope" + self.data[4:]
        self.write_release(data)
        store = Store(self.plan, data)
        status, receipt, _, _ = self.run_command("organize", store)
        self.assertEqual(status, 1)
        self.assertEqual(receipt["source"]["errorCode"], "invalid_glb_header")
        self.assertEqual(store.copies, [])

    def test_source_read_or_close_failure_leaves_safe_receipt_and_no_copy(self):
        for options, code in (({"fail_at": 8}, "storage_read_failed"),
                              ({"close_error": True}, "storage_close_failed")):
            with self.subTest(options=options):
                store = Store(self.plan, self.data)
                store.stream_options[self.plan.source_key] = options
                status, receipt, output, _ = self.run_command("organize", store)
                self.assertEqual(status, 1)
                self.assertEqual(receipt["source"]["errorCode"], code)
                self.assertEqual(store.copies, [])
                self.assertNotIn("SECRET", output)
                self.assertTrue(store.bodies[0].closed)

    def test_source_missing_and_forbidden_have_distinct_found_evidence(self):
        for code, found in (("NoSuchKey", False), ("AccessDenied", None)):
            with self.subTest(code=code):
                store = Store(self.plan, self.data)
                store.get_errors[self.plan.source_key] = code
                status, receipt, output, _ = self.run_command("organize", store)
                self.assertEqual(status, 1)
                self.assertIs(receipt["source"]["found"], found)
                self.assertEqual(store.copies, [])
                self.assertNotIn("SECRET", output)
                self.assertNotIn("https://", output)

    def test_missing_or_untrusted_etag_fails_before_any_copy(self):
        for etag in (None, "", "a" * 32, '"a"', '"' + "a" * 32 + '-0"',
                     "SECRET https://private.invalid/?credential=hidden"):
            with self.subTest(etag=etag):
                store = Store(self.plan, self.data)
                store.etag = etag
                status, receipt, output, _ = self.run_command("organize", store)
                self.assertEqual(status, 1)
                self.assertEqual(receipt["errorCode"], "invalid_verified_source_etag")
                self.assertTrue(receipt["source"]["verified"])
                self.assertEqual(store.copies, [])
                self.assertNotIn("SECRET", output)

    def test_source_change_after_get_cannot_create_any_destination(self):
        store = Store(self.plan, self.data)
        store.before_copy = lambda current: setattr(current, "etag", CHANGED_ETAG)
        status, receipt, _, _ = self.run_command("organize", store)
        self.assertEqual(status, 1)
        self.assertEqual(receipt["errorCode"], "destination_verification_failed")
        self.assertEqual(receipt["destinations"][0]["copyOutcome"], "precondition_failed")
        self.assertFalse(receipt["destinations"][0]["found"])
        self.assertEqual(receipt["destinations"][1]["copyOutcome"], "not_attempted")
        self.assertEqual(set(store.objects), {self.plan.source_key})

    def test_existing_matching_destinations_are_fully_verified_without_overwriting(self):
        store = Store(self.plan, self.data)
        store.objects.update({key: self.data for key in self.plan.destination_keys})
        original = dict(store.objects)
        status, receipt, _, _ = self.run_command("organize", store)
        self.assertEqual(status, 0)
        self.assertEqual(store.objects, original)
        self.assertEqual(len(store.bodies), 3)
        for row in receipt["destinations"]:
            self.assertEqual(row["copyOutcome"], "precondition_failed")
            self.assertTrue(row["verified"])

    def test_existing_mismatch_is_preserved_and_stops_other_writes(self):
        store = Store(self.plan, self.data)
        store.objects[self.plan.destination_keys[0]] = self.data[:-1] + b"x"
        original = dict(store.objects)
        status, receipt, _, _ = self.run_command("organize", store)
        self.assertEqual(status, 1)
        self.assertEqual(store.objects, original)
        self.assertEqual(receipt["destinations"][0]["errorCode"], "object_sha256_mismatch")
        self.assertEqual(len(store.copies), 1)
        self.assertFalse(receipt["verified"])

    def test_copy_success_never_substitutes_for_a_matching_full_readback(self):
        store = Store(self.plan, self.data)
        store.corrupt_copy = True
        status, receipt, _, _ = self.run_command("organize", store)
        self.assertEqual(status, 1)
        self.assertEqual(receipt["destinations"][0]["copyOutcome"], "created")
        self.assertEqual(receipt["destinations"][0]["errorCode"], "object_sha256_mismatch")
        self.assertEqual(len(store.copies), 1)

    def test_copy_failure_is_sanitized_and_leaves_remaining_destination_untouched(self):
        store = Store(self.plan, self.data)
        store.copy_error = StorageError("AccessDenied")
        status, receipt, output, _ = self.run_command("organize", store)
        self.assertEqual(status, 1)
        self.assertEqual(receipt["errorCode"], "destination_copy_failed")
        self.assertEqual(receipt["destinations"][0]["errorCode"], "access_denied")
        self.assertEqual(receipt["destinations"][1]["copyOutcome"], "not_attempted")
        self.assertEqual(set(store.objects), {self.plan.source_key})
        self.assertNotIn("SECRET", output)
        self.assertNotIn("https://", output)

    def test_named_readback_failure_does_not_hide_first_copy_or_claim_complete_success(self):
        store = Store(self.plan, self.data)
        store.get_errors[self.plan.destination_keys[1]] = "AccessDenied"
        status, receipt, _, _ = self.run_command("organize", store)
        self.assertEqual(status, 1)
        self.assertFalse(receipt["verified"])
        self.assertTrue(receipt["destinations"][0]["verified"])
        self.assertFalse(receipt["destinations"][1]["verified"])
        self.assertEqual(receipt["destinations"][1]["errorCode"], "access_denied")
        self.assertEqual(store.objects[self.plan.source_key], self.data)

    def test_mutated_receipt_cannot_expand_or_redirect_copy_targets(self):
        _, prepared, _, _ = self.run_command("prepare")
        for keys in ([self.release.key, "staging/objects/unapproved"],
                     list(self.plan.destination_keys) + ["staging/objects/unapproved"],
                     list(reversed(self.plan.destination_keys))):
            with self.subTest(keys=keys):
                store = Store(self.plan, self.data)
                receipt = {**prepared, "destinations": [{"key": key} for key in keys]}
                with self.assertRaisesRegex(organizer.OrganizationError, "^invalid_destination_receipt$"):
                    organizer.organize(store, self.plan, receipt)
                self.assertEqual(store.events, [])

    def test_prepare_emits_exact_three_key_policy_and_requires_no_storage_sdk(self):
        status, receipt, output, factory = self.run_command("prepare")
        self.assertEqual(status, 0)
        self.assertFalse(receipt["verified"])
        self.assertEqual(receipt["errorCode"], "organization_not_completed")
        factory.assert_not_called()
        policy = json.loads(output)
        read, write = policy["Statement"]
        self.assertEqual(read, {"Effect": "Allow", "Action": "s3:GetObject", "Resource": [
            f"arn:aws:s3:::caring-vegan/{key}" for key in
            (self.plan.source_key, *self.plan.destination_keys)]})
        self.assertEqual(write, {
            "Effect": "Allow", "Action": ["s3:PutObject", "s3:PutObjectAcl"],
            "Resource": [f"arn:aws:s3:::caring-vegan/{key}" for key in self.plan.destination_keys],
            "Condition": {"StringEquals": {"s3:x-amz-acl": "bucket-owner-full-control"}},
        })
        self.assertNotIn("*", output)
        self.assertNotIn("s3:List", output)
        self.assertNotIn("s3:Delete", output)

    def test_metadata_tampering_or_catalog_drift_fails_before_client_setup(self):
        changes = [
            {"bucket": "other"}, {"region": "eu-west-1"}, {"asset": "/models/other.glb"},
            {"sourceKey": "staging/objects/other/key"},
            {"sourceKey": "https://private.invalid/?credential=SECRET"},
            {"destinationKeys": [self.release.key, "staging/objects/arbitrary"]},
            {"destinationKeys": list(reversed(self.plan.destination_keys))},
            {"sha256": "a" * 64}, {"size": self.release.size + 1}, {"size": float(self.release.size)},
            {"schemaVersion": True}, {"requestId": "SECRET\ninvalid"},
            {"unrecognized": "SECRET"},
        ]
        for change in changes:
            with self.subTest(change=change):
                (self.root / organizer.PLAN_PATH).write_text(json.dumps({**self.plan_metadata, **change}))
                status, receipt, output, factory = self.run_command("prepare")
                self.assertEqual(status, 1)
                self.assertEqual(receipt["errorCode"], "invalid_organization_plan")
                factory.assert_not_called()
                self.assertNotIn("SECRET", output)

    def test_duplicate_json_and_malformed_plans_are_rejected_without_echoing_input(self):
        valid = json.dumps(self.plan_metadata)
        for contents in ('{"schemaVersion":1,' + valid[1:], "SECRET malformed", "x" * 4097):
            with self.subTest(contents=contents[:40]):
                (self.root / organizer.PLAN_PATH).write_text(contents)
                status, receipt, output, factory = self.run_command("prepare")
                self.assertEqual(status, 1)
                self.assertEqual(receipt["errorCode"], "invalid_organization_plan")
                factory.assert_not_called()
                self.assertNotIn("SECRET", output)

    def test_registered_active_catalog_is_used_and_missing_active_cannot_fall_back(self):
        (self.root / organizer.REGISTRY_PATH).write_text(json.dumps([organizer.ACTIVE_CATALOG_PATH]))
        status, receipt, _, factory = self.run_command("prepare")
        self.assertEqual(status, 1)
        self.assertEqual(receipt["errorCode"], "invalid_rook_catalog")
        factory.assert_not_called()
        active = self.root / organizer.ACTIVE_CATALOG_PATH
        active.write_text(json.dumps(self.catalog_row))
        (self.root / organizer.PENDING_CATALOG_PATH).unlink()
        status, receipt, _, _ = self.run_command("prepare")
        self.assertEqual(status, 0)
        self.assertEqual(receipt["catalog"], organizer.ACTIVE_CATALOG_PATH)
        active.write_text(json.dumps({organizer.MODEL_URL: {"sha256": "a" * 64, "size": 12}}))
        status, receipt, _, _ = self.run_command("prepare")
        self.assertEqual(status, 1)
        self.assertEqual(receipt["errorCode"], "invalid_organization_plan")

    def test_unregistered_active_file_does_not_replace_pending_catalog(self):
        (self.root / organizer.ACTIVE_CATALOG_PATH).write_text("SECRET invalid unused draft")
        status, receipt, _, _ = self.run_command("prepare")
        self.assertEqual(status, 0)
        self.assertEqual(receipt["catalog"], organizer.PENDING_CATALOG_PATH)

    def test_invalid_registry_and_registered_pending_catalog_fail_closed(self):
        for registry in ({}, None, [True], [organizer.PENDING_CATALOG_PATH], ["a", "a"]):
            with self.subTest(registry=registry):
                (self.root / organizer.REGISTRY_PATH).write_text(json.dumps(registry))
                status, receipt, _, factory = self.run_command("prepare")
                self.assertEqual(status, 1)
                self.assertEqual(receipt["errorCode"], "invalid_catalog_registry")
                factory.assert_not_called()

    def test_client_setup_failure_keeps_initialized_safe_receipt(self):
        def unavailable():
            prepared = json.loads(self.receipt_path.read_text())
            self.assertFalse(prepared["verified"])
            self.assertEqual(prepared["errorCode"], "organization_not_completed")
            raise RuntimeError("SECRET provider credentials")
        status, receipt, output, _ = self.run_command("organize", factory=unavailable)
        self.assertEqual(status, 1)
        self.assertEqual(receipt["errorCode"], "storage_client_unavailable")
        self.assertFalse(receipt["verified"])
        self.assertNotIn("SECRET", output)

    def test_committed_plan_matches_exact_user_upload_and_current_release(self):
        plan = organizer.load_plan(organizer.ROOT)
        self.assertEqual(plan.release.sha256,
                         "7d861d0898b603142fcb61c706d65895e1226aaff623f2e1bf9c658b414241ed")
        self.assertEqual(plan.release.size, 18382468)
        self.assertEqual(plan.source_key, "staging/objects/Avensky_Rook_Storage_Upload_v1/objects/"
                         "7d861d0898b603142fcb61c706d65895e1226aaff623f2e1bf9c658b414241ed")
        self.assertEqual(plan.destination_keys[1],
                         "staging/objects/characters/rook/rook-dorian--7d861d0898b6.glb")


if __name__ == "__main__":
    unittest.main()
