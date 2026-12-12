import base64
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import zipfile

spec = importlib.util.spec_from_file_location("archives", Path(__file__).with_name("original_archives.py"))
archives = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archives)


class OriginalArchivesTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / "Private vendor.ZIP"
        with zipfile.ZipFile(self.source, "w") as z:
            z.writestr("building.glb", b"test model")
        (self.root / "district").mkdir()
        (self.root / "district/second.zip").write_bytes(self.source.read_bytes())
        (self.root / "other.txt").write_text("do not upload")
        self.args = ["--source", str(self.root)]
        self.remote = {}
        self.commands = []
        self.output = io.StringIO()
        for mocker in (patch("sys.stdout", self.output), patch.object(subprocess, "run", self.aws)):
            mocker.start()
            self.addCleanup(mocker.stop)

    def aws(self, command, **kwargs):
        self.commands.append(command)
        arg = lambda flag: command[command.index(flag) + 1]
        self.assertEqual(arg("--bucket"), "caring-vegan")
        key = arg("--key")
        self.assertTrue(key.startswith("staging/objects/originals/"))
        if "put-object" in command:
            self.assertEqual(arg("--if-none-match"), "*")
            self.assertEqual(arg("--acl"), "bucket-owner-full-control")
            raw = Path(arg("--body")).read_bytes()
            digest = hashlib.sha256(raw)
            self.assertIn(digest.hexdigest(), key)
            self.assertEqual(arg("--checksum-sha256"), base64.b64encode(digest.digest()).decode("ascii"))
            if key in self.remote:
                return subprocess.CompletedProcess(command, 1, stderr="(PreconditionFailed)")
            self.remote[key] = raw
        else:
            self.assertIn("get-object", command)
            Path(command[-1]).write_bytes(self.remote[key])
        return subprocess.CompletedProcess(command, 0)

    def test_dry_run_then_upload_then_verify_existing_and_restore(self):
        archives.main(self.args)
        self.assertFalse(self.commands)
        idx = self.output.getvalue().split()[-1]
        archives.main([*self.args, "--upload", "--profile", "operator"])
        self.assertEqual(len(self.remote), 2)
        self.assertEqual(len(self.commands), 4)
        self.assertIn("operator", self.commands[0])
        self.assertNotIn("Private vendor", self.output.getvalue())
        index = json.loads(self.remote[archives.PREFIX + f"indexes/{idx}.json"])
        self.assertEqual([f["path"] for f in index["files"]], [self.source.name, "district/second.zip"])
        archives.main([*self.args, "--upload"])
        self.assertEqual(len(self.commands), 8)
        self.source.unlink()
        archives.main(["--verify-index", idx])
        self.assertEqual(len(self.commands), 10)
        self.assertTrue(all("get-object" in cmd for cmd in self.commands[-2:]))
        self.assertEqual(self.output.getvalue().count("Full readback passed"), 3)

    def test_bad_archive_readback_withholds_index(self):
        self.remote[archives.PREFIX + "sha256/" + archives.fingerprint(self.source)[0] + ".zip"] = b"bad"
        with self.assertRaisesRegex(ValueError, "mismatch"):
            archives.main([*self.args, "--upload"])
        self.assertEqual(len(self.remote), 1)
        self.assertNotIn("Full readback passed", self.output.getvalue())

    def test_restores_all_aliases_and_refuses_overwrite(self):
        archives.main([*self.args, "--upload"])
        idx = self.output.getvalue().split()[-1]
        folder = self.root / "restored"
        folder.mkdir()
        args = ["--verify-index", idx, "--restore", str(folder), "--show-files"]
        archives.main(args)
        self.assertIn("Private vendor.ZIP", self.output.getvalue())
        for name in ("Private vendor.ZIP", "district/second.zip"):
            self.assertEqual((folder / name).read_bytes(), self.source.read_bytes())
        with self.assertRaisesRegex(ValueError, "empty folder"):
            archives.main(args)

    def test_no_install_on_corrupt_archive_or_symlink_destination(self):
        archives.main([*self.args, "--upload"])
        idx = self.output.getvalue().split()[-1]
        folder = self.root / "restored"
        folder.symlink_to(self.root, target_is_directory=True)
        args = ["--verify-index", idx, "--restore", str(folder)]
        with self.assertRaisesRegex(ValueError, "without links"):
            archives.main(args)
        folder.unlink()
        self.remote[archives.PREFIX + "sha256/" + archives.fingerprint(self.source)[0] + ".zip"] = b"corrupt"
        with self.assertRaisesRegex(ValueError, "mismatch"):
            archives.main(args)
        self.assertFalse(folder.exists())

    def test_bad_index_readback_fails(self):
        idx = "0" * 64
        self.remote[archives.PREFIX + f"indexes/{idx}.json"] = b"{}"
        with self.assertRaisesRegex(ValueError, "mismatch"):
            archives.main(["--verify-index", idx])

    def test_oversize_link_and_invalid_zip_fail_before_upload(self):
        with patch.object(archives, "MAX_BYTES", 5), self.assertRaisesRegex(ValueError, "Multipart"):
            archives.main([*self.args, "--upload"])
        self.source.unlink()
        self.source.symlink_to(self.root / "other.txt")
        with self.assertRaisesRegex(ValueError, "linked"):
            archives.main([*self.args, "--upload"])
        self.source.unlink()
        self.source.write_bytes(b"broken archive")
        with self.assertRaises(zipfile.BadZipFile):
            archives.main([*self.args, "--upload"])
        self.assertFalse(self.commands)

    def test_access_error_is_sanitized_and_stops(self):
        denied = subprocess.CompletedProcess([], 1, stderr="(AccessDenied) private error text")
        with patch.object(subprocess, "run", return_value=denied), self.assertRaisesRegex(ValueError, "AccessDenied") as caught:
            archives.main([*self.args, "--upload"])
        self.assertNotIn("private error text", str(caught.exception))
        self.assertFalse(self.remote)

    def test_empty_or_unsafe_index_rejected(self):
        for name in ("../other.zip", "/other.zip", "C:/other.zip", "not-zip.png", "NUL.zip", "bad./other.zip"):
            item = {"path": name, "sha256": "a" * 64, "size": 1}
            with self.assertRaises(ValueError):
                archives.validate({"version": 1, "files": [item]})
        with self.assertRaises(ValueError):
            archives.validate({"version": 1, "files": []})


if __name__ == "__main__":
    unittest.main()
