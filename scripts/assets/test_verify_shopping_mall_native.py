import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest

from verify_shopping_mall_native import (BUCKET, PREFIX, Release, VerificationError,
                                        download_collision, published_collision, read_policy)


class MallNativeVerificationTest(unittest.TestCase):
    def fixture(self, root):
        payload = b"synthetic private collider"
        row = {"url": PREFIX + "shopping-mall-colliders.v1.bin", "sha256": hashlib.sha256(payload).hexdigest(), "size": len(payload)}
        shell = {"url": PREFIX + "shell.v1.glb", "sha256": "a" * 64, "size": 100}
        catalog = [row, shell]
        receipt = {"schemaVersion": 1, "collection": "shopping-mall", "status": "verified", "verified": True,
                   "objects": [{**item, "verified": True, "key": "staging/objects/" + item["sha256"]} for item in catalog]}
        descriptor = {"format": "avensky-shopping-mall-catalog", "version": 1, "ready": False,
                      "assets": [{"id": "shopping-mall-galleria"}], "collision": row}
        paths = [root / name for name in ("catalog.json", "descriptor.json", "publication.json")]
        for path, data in zip(paths, (catalog, descriptor, receipt)):
            path.write_text(json.dumps(data))
        return payload, row, paths, receipt

    def test_only_full_verified_publication_union_authorizes_the_exact_collision_read(self):
        with tempfile.TemporaryDirectory() as temp:
            _, row, paths, receipt = self.fixture(Path(temp))
            release = published_collision(*paths)
            self.assertEqual((release.sha256, release.size), (row["sha256"], row["size"]))
            self.assertEqual(read_policy(release)["Statement"], [{"Effect": "Allow", "Action": "s3:GetObject",
                "Resource": f"arn:aws:s3:::{BUCKET}/staging/objects/{row['sha256']}"}])
            for change in (lambda value: value.update(verified=False),
                           lambda value: value["objects"].pop(),
                           lambda value: value["objects"][0].update(sha256="f" * 64),
                           lambda value: value["objects"][0].update(key="staging/other-object")):
                invalid = json.loads(json.dumps(receipt))
                change(invalid)
                paths[2].write_text(json.dumps(invalid))
                with self.assertRaises(VerificationError):
                    published_collision(*paths)

    def test_pending_local_metadata_does_not_count_as_publication(self):
        with tempfile.TemporaryDirectory() as temp:
            _, _, paths, _ = self.fixture(Path(temp))
            paths[2].unlink()
            with self.assertRaises(VerificationError):
                published_collision(*paths)

    def test_complete_get_is_verified_and_partial_or_corrupt_bytes_never_remain(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            payload, row, _, _ = self.fixture(root)
            release = Release(row["sha256"], row["size"])
            requests = []
            class Client:
                def __init__(self, data, *, status=200, length=release.size):
                    self.body, self.status, self.length = io.BytesIO(data), status, length
                def get_object(self, **kwargs):
                    requests.append(kwargs)
                    return {"Body": self.body, "ContentLength": self.length, "ResponseMetadata": {"HTTPStatusCode": self.status}}
            destination = root / "collision.bin"
            client = Client(payload)
            self.assertEqual(download_collision(client, release, destination), {"size": len(payload), "sha256": row["sha256"]})
            self.assertEqual(requests, [{"Bucket": BUCKET, "Key": release.key}])
            self.assertEqual(destination.read_bytes(), payload)
            self.assertTrue(client.body.closed)
            destination.unlink()
            for client in (Client(b"X" + payload[1:]), Client(payload[:-1]), Client(payload + b"X"),
                           Client(payload, status=206), Client(payload, length=len(payload)-1)):
                with self.assertRaises(VerificationError):
                    download_collision(client, release, destination)
                self.assertFalse(destination.exists())
                self.assertFalse(list(root.glob(".mall-native-*")))


if __name__ == "__main__":
    unittest.main()
