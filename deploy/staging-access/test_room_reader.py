"""Offline regression tests for the standalone, read-only regional installers."""
import hashlib
import importlib.util
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent


def installer(directory):
    spec = importlib.util.spec_from_file_location("fetch_install", HERE / directory / "fetch_install.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


ROOMS = [installer(name) for name in ("ib-coronado-room", "point-loma-room")]
ACCOUNT = SimpleNamespace(pw_name="avensky-assets", pw_dir="/srv/test-reader")


class RoomReader(unittest.TestCase):
    def test_reader_runs_outside_root_with_fixed_profile_and_exact_object(self):
        for m in ROOMS:
            with self.subTest(m._FETCH_ROOM), tempfile.TemporaryFile() as out, \
                    patch.object(m.pwd, "getpwnam", return_value=ACCOUNT) as user, \
                    patch.object(m.subprocess, "run", return_value=SimpleNamespace(returncode=0)) as run:
                m._fetch_archive_into(out, None)
                user.assert_called_once_with("avensky-assets")
                argv = run.call_args.args[0]
                opts = run.call_args.kwargs
                self.assertEqual(argv[:6], ["/usr/sbin/runuser", "-u", ACCOUNT.pw_name, "--", "/usr/bin/env", "-i"])
                self.assertIn("HOME=" + ACCOUNT.pw_dir, argv)
                self.assertIn("PATH=/usr/local/bin:/usr/bin:/bin", argv)
                self.assertIn("AWS_PROFILE=avensky-staging-reader", argv)
                self.assertEqual(argv[-9:], [str(m._FETCH_ZIP_SIZE), "aws", "s3", "cp",
                                 "s3://caring-vegan/staging/objects/" + m._FETCH_ZIP_SHA,
                                 "-", "--region", "us-west-2", "--only-show-errors"])
                self.assertEqual(opts["cwd"], "/")
                self.assertIs(opts["stdout"], out)
                self.assertEqual(opts["stderr"], subprocess.DEVNULL)
                self.assertEqual(opts["timeout"], 240)

    def test_bounded_download_via_executable_in_nonstandard_bin(self):
        for m in ROOMS:
            with self.subTest(m._FETCH_ROOM), tempfile.TemporaryDirectory() as folder:
                fake = Path(folder) / "aws"
                fake.write_text("#!/bin/sh\nprintf %s \"$1\"\n")
                fake.chmod(0o700)
                for payload in ("abcd", "abcde"):
                    with tempfile.TemporaryFile() as out:
                        proc = subprocess.run(["/usr/bin/python3", "-I", "-S", "-c", m._FETCH_EXEC,
                                               "4", "aws", payload], env={"PATH": folder}, cwd="/",
                                              stdout=out, stderr=subprocess.DEVNULL, timeout=5)
                        out.seek(0)
                        self.assertEqual(out.read(), b"abcd")
                        self.assertEqual(proc.returncode == 0, len(payload) == 4)

    def test_safe_failure_messages_and_local_archive_checks(self):
        for m in ROOMS:
            with self.subTest(m._FETCH_ROOM), tempfile.TemporaryDirectory() as temp, \
                    patch.object(m.pwd, "getpwnam", return_value=ACCOUNT), \
                    patch.object(m.subprocess, "run") as run:
                for code, message in [(127, "AWS CLI"), (1, "exit 1")]:
                    run.return_value = SimpleNamespace(returncode=code, stderr=b"private")
                    with self.assertRaisesRegex(RuntimeError, message) as err:
                        m.fetch_install(verify_only=True)
                    self.assertNotIn("private", str(err.exception))
                run.side_effect = subprocess.TimeoutExpired(["private"], 240)
                with self.assertRaisesRegex(RuntimeError, "timed out"):
                    m.fetch_install(verify_only=True)
                run.reset_mock()
                path = Path(temp) / "bad.zip"
                path.write_bytes(b"wrong")
                with patch.object(m, "_FETCH_ZIP_SIZE", 5), \
                        patch.object(m, "_FETCH_ZIP_SHA", hashlib.sha256(b"right").hexdigest()):
                    with self.assertRaisesRegex(RuntimeError, "SHA-256"):
                        m.fetch_install(local_zip=path, verify_only=True)
                run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
