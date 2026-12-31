import contextlib
import copy
from dataclasses import replace
import hashlib
import io
import json
from pathlib import Path
import shutil
import stat
import struct
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import regional_payload_delivery as delivery


class StorageError(Exception):
    def __init__(self, code):
        super().__init__("SECRET https://private.invalid/?credential=hidden")
        self.response = {"Error": {"Code": code, "Message": str(self)}}


class Stream(io.BytesIO):
    def read(self, limit=-1):
        if limit <= 0:
            raise AssertionError("Unbounded read")
        return super().read(min(limit, 7))


class Store:
    def __init__(self, payload, *, existing=False, data=None, response=None, put_error=None):
        self.payload, self.existing, self.put_error = payload, existing, put_error
        self.body = Stream(payload.data if data is None else data)
        self.response = {"ResponseMetadata": {"HTTPStatusCode": 200},
                         "ContentLength": payload.size, "Body": self.body}
        self.response.update(response or {})
        self.calls = []

    def put_object(self, **kwargs):
        self.calls.append(("put", kwargs))
        if self.put_error:
            raise StorageError(self.put_error)
        if self.existing:
            raise StorageError("PreconditionFailed")
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}

    def get_object(self, **kwargs):
        self.calls.append(("get", kwargs))
        return self.response


def glb_document():
    return {"asset": {"version": "2.0"}, "buffers": [{"byteLength": 36}],
            "bufferViews": [{"buffer": 0, "byteLength": 36}],
            "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3",
                           "min": [0, 0, 0], "max": [1, 1, 0]}],
            "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}],
            "nodes": [{"mesh": 0}], "scenes": [{"nodes": [0]}], "scene": 0}


def glb_bytes(document=None, *, json_bytes=None, binary=None):
    source = json.dumps(document or glb_document(), separators=(",", ":")).encode() if json_bytes is None else json_bytes
    source += b" " * (-len(source) % 4)
    binary = struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0) if binary is None else binary
    binary += b"\0" * (-len(binary) % 4)
    chunks = struct.pack("<II", len(source), 0x4E4F534A) + source + struct.pack("<II", len(binary), 0x004E4942) + binary
    return struct.pack("<4sII", b"glTF", 2, 12 + len(chunks)) + chunks


class RoutingStore:
    def __init__(self, objects=None, *, failures=None, overrides=None):
        self.objects, self.failures, self.overrides = dict(objects or {}), failures or {}, overrides or {}
        self.calls, self.streams = [], []

    def put_object(self, **kwargs):
        self.calls.append(("put", kwargs))
        if kwargs["Key"] in self.objects:
            raise StorageError("PreconditionFailed")
        self.objects[kwargs["Key"]] = kwargs["Body"]
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}

    def get_object(self, **kwargs):
        self.calls.append(("get", kwargs))
        key = kwargs["Key"]
        if key in self.failures:
            raise StorageError(self.failures[key])
        if key not in self.objects:
            raise StorageError("NoSuchKey")
        data = self.objects[key]
        body = Stream(data)
        self.streams.append(body)
        return {"ResponseMetadata": {"HTTPStatusCode": 200}, "ContentLength": len(data), "Body": body,
                **self.overrides.get(key, {})}


def copy_sources(root):
    for relative in (delivery.CATALOG, *(scope[0] for scope in delivery.FIXTURES.values()),
                     delivery.DEPENDENCY_CATALOG, delivery.ROAD_CATALOG, delivery.MODEL_CATALOG,
                     *("frontend/public" + row["url"] for row in delivery.MODEL_SCOPE.values())):
        target = root / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(delivery.ROOT / relative, target)
    shutil.copytree(delivery.ROOT / delivery.PAYLOADS, root / delivery.PAYLOADS)


def model_readback(dependency):
    return {**dependency.metadata(), "verified": True, "observed": {"sha256": dependency.sha256, "size": dependency.size},
            "layout": "digest", "key": dependency.storage_keys()[0][1],
            "checks": [{"layout": "digest", "result": "verified"}], "glb": delivery.validate_glb(glb_bytes())}


def smoke_receipt(dependencies):
    return {"schemaVersion": 1, "status": "verified", "verified": True,
            "sourceCommit": "a" * 40, "workflowRunId": "123",
            "dependencies": [{"url": d.url, "sha256": d.sha256, "size": d.size} for d in dependencies],
            "checks": {check: True for check in delivery.SMOKE_CHECKS}}


class RegionalPayloadDeliveryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dependencies = delivery.load_dependencies()
        cls.payloads = delivery.load_payloads(dependencies=cls.dependencies)
        cls.payload = cls.payloads[0]

    def complete_receipt(self):
        receipt = delivery.initial_receipt("a" * 40, "123", self.payloads, self.dependencies)
        receipt.update(status="verified", verified=True, modelSmoke=smoke_receipt(self.dependencies))
        receipt.pop("errorCode")
        receipt["payloads"] = [delivery.publish_object(Store(p), p) for p in self.payloads]
        receipt["dependencies"] = [model_readback(d) for d in self.dependencies]
        bundle = {"environment": "staging", "commit": "a" * 40, "assetRelease": "b" * 64}
        release = {"environment": "staging", "version": 1, "id": "b" * 64,
                   "assets": {p.url: {"sha256": p.sha256, "size": p.size} for p in [*self.payloads, *self.dependencies]}}
        return receipt, bundle, release

    def test_fixed_generated_sources_and_model_read_only_session(self):
        self.assertEqual({p.sector for p in self.payloads},
                         delivery.SECTORS | delivery.MODEL_SECTORS | delivery.COASTAL_SECTORS)
        self.assertEqual({p.world for p in self.payloads},
                         {delivery.WORLD, delivery.MODEL_WORLD, delivery.COASTAL_WORLD})
        self.assertEqual(len(self.payloads), 7)
        policy = delivery.session_policy(self.payloads, self.dependencies)
        writes, reads = policy["Statement"]
        self.assertEqual(set(writes["Action"]), {"s3:GetObject", "s3:PutObject", "s3:PutObjectAcl"})
        self.assertEqual(writes["Resource"], [f"arn:aws:s3:::caring-vegan/{p.key}" for p in self.payloads])
        self.assertEqual(reads["Action"], "s3:GetObject")
        self.assertEqual(reads["Resource"], [f"arn:aws:s3:::caring-vegan/{key}"
                                            for d in self.dependencies for _, key in d.storage_keys()])
        self.assertFalse(set(writes["Resource"]) & set(reads["Resource"]))
        self.assertNotIn("*", json.dumps(policy))
        self.assertLessEqual(len(json.dumps(policy, separators=(",", ":"))), 2048)

    def test_new_and_existing_payloads_require_full_fragmented_readback(self):
        for existing in (False, True):
            store = Store(self.payload, existing=existing)
            result = delivery.publish_object(store, self.payload)
            self.assertTrue(result["verified"])
            self.assertEqual(result["created"], not existing)
            self.assertEqual(result["observed"], {"sha256": self.payload.sha256, "size": self.payload.size})
            self.assertEqual([name for name, _ in store.calls], ["put", "get"])
            put, get = [args for _, args in store.calls]
            self.assertEqual(put["IfNoneMatch"], "*")
            self.assertEqual(put["Body"], self.payload.data)
            self.assertEqual(put["ACL"], "bucket-owner-full-control")
            self.assertEqual(get, {"Bucket": "caring-vegan", "Key": self.payload.key})
            self.assertTrue(store.body.closed)

    def test_bad_payload_responses_fail_closed(self):
        cases = [
            ({"data": bytes([self.payload.data[0] ^ 1]) + self.payload.data[1:]}, "object_sha256_mismatch"),
            ({"data": self.payload.data[:-1]}, "object_size_mismatch"),
            ({"data": self.payload.data + b"x"}, "object_size_mismatch"),
            ({"response": {"ContentLength": self.payload.size - 1}}, "content_length_mismatch"),
            ({"response": {"ContentRange": "bytes 0-3/100"}}, "incomplete_object_response"),
            ({"response": {"ResponseMetadata": {"HTTPStatusCode": 206}}}, "incomplete_object_response"),
            ({"response": {"ContentEncoding": "gzip"}}, "encoded_object_response"),
            ({"response": {"ResponseMetadata": {"HTTPStatusCode": 200, "HTTPHeaders": {"content-encoding": "identity"}}}},
             "encoded_object_response"),
            ({"response": {"Body": None}}, "missing_response_body"),
        ]
        for kwargs, code in cases:
            with self.subTest(code=code, kwargs=list(kwargs)):
                store = Store(self.payload, existing=True, **kwargs)
                with self.assertRaisesRegex(delivery.VerificationError, "^" + code + "$"):
                    delivery.publish_object(store, self.payload)
                self.assertEqual(len(store.calls), 2)
                if store.response["Body"] is not None:
                    self.assertTrue(store.body.closed)

    def test_access_errors_and_read_close_failures_never_leak_sdk_messages(self):
        for error in ("AccessDenied", "ConditionalRequestConflict"):
            store = Store(self.payload, put_error=error)
            with self.assertRaises(delivery.VerificationError) as raised:
                delivery.publish_object(store, self.payload)
            self.assertNotIn("SECRET", str(raised.exception))
            self.assertNotIn("https:", str(raised.exception))
            self.assertEqual(len(store.calls), 1)
        for method, code in (("read", "storage_read_failed"), ("close", "storage_close_failed")):
            store = Store(self.payload)
            with patch.object(store.body, method, side_effect=TimeoutError("SECRET")):
                with self.assertRaisesRegex(delivery.VerificationError, "^" + code + "$"):
                    delivery.publish_object(store, self.payload)

    def test_prepare_and_invalid_local_source_do_not_request_credentials(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            copy_sources(root)
            receipt = root / "receipt.json"
            factory = Mock(side_effect=AssertionError("No credentials before validation"))
            args = ["prepare", "--receipt", str(receipt), "--commit", "a" * 40, "--run-id", "123"]
            with patch.object(delivery, "ROOT", root), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(delivery.main(args, client_factory=factory), 0)
                self.assertFalse(json.loads(receipt.read_text())["verified"])
                path = root / delivery.PAYLOADS / self.payload.url.rsplit("/", 1)[1]
                path.write_bytes(self.payload.data[:-1])
                self.assertEqual(delivery.main(["publish", *args[1:]], client_factory=factory), 1)
                self.assertEqual(json.loads(receipt.read_text())["errorCode"], "local_payload_mismatch")
            factory.assert_not_called()

    def test_fixed_catalog_rejects_duplicate_arbitrary_url_and_boolean_size(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            copy_sources(root)
            path = root / delivery.CATALOG
            original = json.loads(path.read_text())
            for change in (lambda c: c.__setitem__(1, c[0]),
                           lambda c: c[0].__setitem__("url", "https://elsewhere.invalid/payload.bin"),
                           lambda c: c[0].__setitem__("size", True)):
                catalog = copy.deepcopy(original)
                change(catalog)
                path.write_text(json.dumps(catalog))
                with self.assertRaises(delivery.VerificationError):
                    delivery.load_payloads(root)

    def test_model_scope_pins_source_geometry_normalization_and_release_metadata(self):
        self.assertEqual(delivery.regional_canonical([0, -0.0, 1, True, None, "café"]),
                         '[f00000000,f00000000,f3f800000,true,null,"café"]')
        cases = [
            (delivery.DEPENDENCY_CATALOG, lambda rows: rows[0].__setitem__("url", "/models/unreviewed.glb")),
            (delivery.DEPENDENCY_CATALOG, lambda rows: rows[0].__setitem__("catalog_hash", "f" * 64)),
            (delivery.DEPENDENCY_CATALOG, lambda rows: rows.append(rows[0])),
            (delivery.ROAD_CATALOG, lambda doc: doc["assets"][0]["colliders"][0]["vertices"][0].__setitem__(1, 1)),
            (delivery.ROAD_CATALOG, lambda doc: doc["assets"][0]["origin"].__setitem__(0, 4)),
            (delivery.MODEL_CATALOG, lambda doc: next(a for a in doc["assets"] if a["id"] == "commercial-cafe-01-3x2").__setitem__("category", "garages")),
            (delivery.MODEL_FIXTURE, lambda doc: doc["regional_manifest"]["asset_dependencies"].pop()),
            (delivery.COASTAL_FIXTURE, lambda doc: doc["regional_manifest"]["sectors"].pop()),
            (delivery.COASTAL_FIXTURE, lambda doc: doc["regional_manifest"]["sectors"][0].__setitem__("id", "u4-coastal-unreviewed")),
            (delivery.COASTAL_FIXTURE, lambda doc: doc["regional_manifest"].__setitem__("world_id", "unreviewed-world")),
        ]
        with TemporaryDirectory() as directory:
            root = Path(directory)
            copy_sources(root)
            for relative, change in cases:
                with self.subTest(path=relative):
                    path = root / relative
                    original = path.read_bytes()
                    content = json.loads(original)
                    change(content)
                    path.write_text(json.dumps(content))
                    with self.assertRaises(delivery.VerificationError):
                        delivery.load_payloads(root)
                    path.write_bytes(original)
            for row in delivery.MODEL_SCOPE.values():
                path = root / "frontend/public" / row["url"].lstrip("/")
                original = path.read_bytes()
                path.write_bytes(original + b"x")
                with self.subTest(path=str(path)), self.assertRaisesRegex(delivery.VerificationError, "model_release_mismatch"):
                    delivery.load_dependencies(root)
                path.write_bytes(original)

    def test_glb_validation_rejects_external_resources_bad_chunks_and_non_static_models(self):
        data = glb_bytes()
        self.assertEqual(delivery.validate_glb(data)["meshes"], 1)
        for mutate, code in (
            (lambda d: d["buffers"][0].__setitem__("uri", "https://private.invalid/asset.bin"), "non_embedded_glb_resource"),
            (lambda d: d.__setitem__("images", [{"uri": "relative.png"}]), "non_embedded_glb_resource"),
            (lambda d: d.__setitem__("images", [{"bufferView": 99, "mimeType": "image/png"}]), "non_embedded_glb_resource"),
            (lambda d: d["bufferViews"][0].__setitem__("byteOffset", 1), "invalid_glb_buffer_view"),
            (lambda d: d.__setitem__("animations", [{}]), "non_static_glb"),
            (lambda d: d.__setitem__("skins", [{}]), "non_static_glb"),
            (lambda d: d.__setitem__("extensionsRequired", ["unlisted_extension"]), "invalid_glb_extensions"),
        ):
            document = glb_document()
            mutate(document)
            with self.subTest(code=code), self.assertRaisesRegex(delivery.VerificationError, "^" + code + "$"):
                delivery.validate_glb(glb_bytes(document))
        for damaged, code in (
            (data[:-1], "invalid_glb_header"),
            (b"BAD!" + data[4:], "invalid_glb_header"),
            (data[:12] + struct.pack("<I", len(data)) + data[16:], "invalid_glb_chunks"),
            (glb_bytes(json_bytes=b'{"asset":{"version":"2.0"},"asset":{}}'), "invalid_glb_json"),
        ):
            with self.subTest(code=code), self.assertRaisesRegex(delivery.VerificationError, "^" + code + "$"):
                delivery.validate_glb(damaged)

    def test_private_model_readback_follows_only_missing_or_denied_gateway_fallbacks(self):
        data = glb_bytes()
        dependency = replace(self.dependencies[0], size=len(data), sha256=hashlib.sha256(data).hexdigest())
        keys = dependency.storage_keys()
        for chosen in range(3):
            client = RoutingStore({keys[chosen][1]: data},
                                  failures={keys[i][1]: "AccessDenied" if i == 0 else "NoSuchKey"
                                            for i in range(chosen)})
            with TemporaryDirectory() as directory:
                root = Path(directory)
                result = delivery.verify_model(client, dependency, root)
                target = root / dependency.url.lstrip("/")
                self.assertEqual(target.read_bytes(), data)
                self.assertEqual(stat.S_IMODE(target.stat().st_mode), 0o600)
                self.assertEqual(result["layout"], keys[chosen][0])
                self.assertEqual(result["key"], keys[chosen][1])
                self.assertTrue(result["glb"]["selfContained"])
            self.assertEqual([kind for kind, _ in client.calls], ["get"] * (chosen + 1))
            self.assertTrue(all(body.closed for body in client.streams))

    def test_corrupt_or_unusable_model_never_reaches_a_valid_later_copy(self):
        data = glb_bytes()
        dependency = replace(self.dependencies[0], size=len(data), sha256=hashlib.sha256(data).hexdigest())
        keys = dependency.storage_keys()
        for bad_data, override, code in (
            (b"x" + data[1:], {}, "object_sha256_mismatch"),
            (data, {"ContentEncoding": "gzip"}, "encoded_object_response"),
            (data, {"ContentRange": "bytes 0-3/100"}, "incomplete_object_response"),
            (data, {"ResponseMetadata": {"HTTPStatusCode": 206}}, "incomplete_object_response"),
        ):
            client = RoutingStore({keys[0][1]: bad_data, keys[1][1]: data}, overrides={keys[0][1]: override})
            with self.subTest(code=code), self.assertRaisesRegex(delivery.VerificationError, "^" + code + "$"):
                delivery.verify_model(client, dependency)
            self.assertEqual(len(client.calls), 1)
            self.assertTrue(client.streams[0].closed)
        external = glb_document()
        external["buffers"][0]["uri"] = "outside.bin"
        bad = glb_bytes(external)
        dependency = replace(dependency, size=len(bad), sha256=hashlib.sha256(bad).hexdigest())
        keys = dependency.storage_keys()
        client = RoutingStore({keys[0][1]: bad, keys[1][1]: bad})
        with self.assertRaisesRegex(delivery.VerificationError, "non_embedded_glb_resource"):
            delivery.verify_model(client, dependency)
        self.assertEqual(len(client.calls), 1)

    def test_model_absence_and_unknown_access_fail_differently_without_secret_text(self):
        for failures, error in (({}, "object_missing"),
                                ({self.dependencies[0].storage_keys()[0][1]: "AccessDenied"}, "access_denied")):
            client = RoutingStore(failures=failures)
            with self.assertRaisesRegex(delivery.VerificationError, "^" + error + "$"):
                delivery.verify_model(client, self.dependencies[0])
            self.assertEqual(len(client.calls), 3)

    def test_complete_receipt_binds_models_payloads_smoke_commit_run_and_release(self):
        receipt, bundle, release = self.complete_receipt()
        delivery.check_receipt(receipt, self.payloads, self.dependencies, "a" * 40, "123", bundle, release)
        for change in (
            lambda r, b, a: r.__setitem__("sourceCommit", "c" * 40),
            lambda r, b, a: r.__setitem__("workflowRunId", "124"),
            lambda r, b, a: r["payloads"][0].__setitem__("verified", False),
            lambda r, b, a: r["payloads"].pop(),
            lambda r, b, a: r["dependencies"][0].__setitem__("verified", False),
            lambda r, b, a: r["dependencies"][0].__setitem__("catalog_hash", "f" * 64),
            lambda r, b, a: r["dependencies"][0].__setitem__("key", "staging/objects/unreviewed"),
            lambda r, b, a: r["dependencies"][0]["glb"].__setitem__("selfContained", False),
            lambda r, b, a: r["dependencies"][0]["observed"].__setitem__("size", 1),
            lambda r, b, a: r["modelSmoke"].__setitem__("verified", False),
            lambda r, b, a: r["modelSmoke"].__setitem__("status", "partial"),
            lambda r, b, a: r["modelSmoke"]["dependencies"].pop(),
            lambda r, b, a: r["modelSmoke"]["checks"].__setitem__("sharedResourceOwnership", False),
            lambda r, b, a: a["assets"].pop(self.payload.url),
            lambda r, b, a: a["assets"].pop(self.dependencies[0].url),
            lambda r, b, a: b.__setitem__("assetRelease", "d" * 64),
            lambda r, b, a: b.__setitem__("commit", "c" * 40),
        ):
            r, b, a = copy.deepcopy((receipt, bundle, release))
            change(r, b, a)
            with self.assertRaises(delivery.VerificationError):
                delivery.check_receipt(r, self.payloads, self.dependencies, "a" * 40, "123", b, a)

    def test_publish_stays_unverified_until_same_run_full_browser_smoke(self):
        data = glb_bytes()
        dependencies = [replace(d, size=len(data), sha256=hashlib.sha256(data).hexdigest()) for d in self.dependencies]
        client = RoutingStore({d.storage_keys()[0][1]: data for d in dependencies})
        with TemporaryDirectory() as directory, contextlib.redirect_stdout(io.StringIO()), \
                patch.object(delivery, "load_dependencies", return_value=dependencies), \
                patch.object(delivery, "load_payloads", return_value=self.payloads):
            root = Path(directory)
            receipt_path, models, smoke = root / "receipt.json", root / "private", root / "smoke.json"
            args = ["--receipt", str(receipt_path), "--commit", "a" * 40, "--run-id", "123"]
            self.assertEqual(delivery.main(["publish", *args, "--models-dir", str(models)], client_factory=lambda: client), 0)
            receipt = json.loads(receipt_path.read_text())
            self.assertEqual(receipt["status"], "readback_verified")
            self.assertFalse(receipt["verified"])
            self.assertEqual(stat.S_IMODE(models.stat().st_mode), 0o700)
            for dependency in dependencies:
                self.assertEqual((models / dependency.url.lstrip("/")).read_bytes(), data)
            self.assertEqual(sum(kind == "put" for kind, _ in client.calls), len(self.payloads))
            with self.assertRaisesRegex(delivery.VerificationError, "unverified_publication_receipt"):
                delivery.check_receipt(receipt, self.payloads, dependencies, "a" * 40, "123", {}, {})
            partial = smoke_receipt(dependencies)
            partial.update(status="partial", verified=False)
            partial["dependencies"].pop()
            smoke.write_text(json.dumps(partial))
            factory = Mock(side_effect=AssertionError("Finalization must not request storage credentials"))
            self.assertEqual(delivery.main(["finalize", *args, "--smoke-receipt", str(smoke)], client_factory=factory), 1)
            self.assertFalse(json.loads(receipt_path.read_text())["verified"])
            smoke.write_text(json.dumps(smoke_receipt(dependencies)))
            self.assertEqual(delivery.main(["finalize", *args, "--smoke-receipt", str(smoke)], client_factory=factory), 0)
            self.assertTrue(json.loads(receipt_path.read_text())["verified"])
            factory.assert_not_called()

    def test_missing_second_model_removes_private_files_and_prevents_any_payload_put(self):
        first_data, second_data = glb_bytes(), glb_bytes(binary=b"\0" * 36)
        dependencies = [replace(d, size=len(data), sha256=hashlib.sha256(data).hexdigest())
                        for d, data in zip(self.dependencies, (first_data, second_data))]
        client = RoutingStore({dependencies[0].storage_keys()[0][1]: first_data})
        with TemporaryDirectory() as directory, contextlib.redirect_stdout(io.StringIO()), \
                patch.object(delivery, "load_dependencies", return_value=dependencies), \
                patch.object(delivery, "load_payloads", return_value=self.payloads):
            root = Path(directory)
            receipt_path, models = root / "receipt.json", root / "private"
            result = delivery.main(["publish", "--receipt", str(receipt_path), "--models-dir", str(models),
                                    "--commit", "a" * 40, "--run-id", "123"], client_factory=lambda: client)
            receipt = json.loads(receipt_path.read_text())
            self.assertFalse(models.exists())
        self.assertEqual(result, 1)
        self.assertFalse(receipt["verified"])
        self.assertTrue(receipt["dependencies"][0]["verified"])
        self.assertFalse(receipt["dependencies"][1]["verified"])
        self.assertEqual(receipt["errorCode"], "object_missing")
        self.assertTrue(all(kind == "get" for kind, _ in client.calls))

    def test_existing_or_checkout_private_directory_is_rejected_before_credentials(self):
        with TemporaryDirectory() as directory, contextlib.redirect_stdout(io.StringIO()):
            receipt = Path(directory) / "receipt.json"
            factory = Mock(side_effect=AssertionError("No credentials for an unsafe output directory"))
            for output in (directory, str(delivery.ROOT / "private-models-forbidden")):
                self.assertEqual(delivery.main(["publish", "--receipt", str(receipt), "--models-dir", output,
                                                "--commit", "a" * 40, "--run-id", "123"], client_factory=factory), 1)
                self.assertEqual(json.loads(receipt.read_text())["errorCode"], "invalid_private_model_directory")
            factory.assert_not_called()

    def test_workflow_runs_readbacks_and_real_model_smoke_before_staging_activation(self):
        workflow = (delivery.ROOT / ".github/workflows/deploy-staging.yml").read_text()
        publisher = (delivery.ROOT / ".github/workflows/publish-regional-payloads.yml").read_text()
        publish_job = workflow.split("\n  publish-staging:", 1)[1]
        self.assertRegex(publish_job, r"needs: \[[^\]]*publish-regional-payloads[^\]]*\]")
        self.assertLess(publish_job.index("name: regional-payload-publication"),
                        publish_job.index("regional_payload_delivery.py check-receipt"))
        self.assertLess(publish_job.index("regional_payload_delivery.py check-receipt"),
                        publish_job.index("bash deploy/frontend/ssh-publish.sh"))
        self.assertIn('--commit "$GITHUB_SHA" --run-id "$GITHUB_RUN_ID"', publish_job)
        self.assertIn("if: github.ref == 'refs/heads/main'", publisher)
        self.assertLess(publisher.index("build-regional-contract.mjs --check"),
                        publisher.index("aws-actions/configure-aws-credentials@"))
        self.assertLess(publisher.index("regional_payload_delivery.py publish"),
                        publisher.index("node scripts/check-regional-models.mjs"))
        self.assertLess(publisher.index("node scripts/check-regional-models.mjs"),
                        publisher.index("regional_payload_delivery.py finalize"))
        self.assertIn("output-env-credentials: false", publisher)
        artifact = publisher.split("name: Preserve the nonsecret complete-readback receipt", 1)[1]
        self.assertNotIn("regional-models", artifact)
        self.assertIn("regional-model-smoke.json", artifact)
        self.assertNotIn("--road-only", publisher)


if __name__ == "__main__":
    unittest.main()
