import io
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import fetch_install as installer


class ReaderEnvironmentTests(unittest.TestCase):
    def test_local_bin_is_visible_inside_the_isolated_reader(self):
        self.assertIn("/usr/local/bin", installer._FETCH_PATH.split(":"))
        with tempfile.TemporaryDirectory() as directory:
            binaries = Path(directory)
            for name in ("aws", "node"):
                executable = binaries / name
                executable.touch(mode=0o755)
            reader = binaries / "object-store.mjs"
            reader.touch()
            account = SimpleNamespace(pw_name="avensky-assets", pw_dir="/srv/assets")
            with patch.object(installer, "_FETCH_PATH", directory), \
                    patch.object(installer, "_FETCH_READER", reader), \
                    patch.object(installer.pwd, "getpwnam", return_value=account), \
                    patch.object(installer.subprocess, "run") as run:
                installer._fetch_archive_into(io.BytesIO(), None)
            args = run.call_args.args[0]
            self.assertEqual(args[1:6], ["-u", "avensky-assets", "--", "/usr/bin/env", "-i"])
            self.assertIn("PATH=" + directory, args)
            self.assertIn("AWS_PROFILE=avensky-staging-reader", args)
            self.assertIn(str(binaries / "node"), args)
            self.assertEqual(run.call_args.kwargs["stderr"], subprocess.DEVNULL)

    def test_missing_cli_has_an_actionable_error_before_network_access(self):
        with tempfile.TemporaryDirectory() as directory:
            reader = Path(directory) / "object-store.mjs"
            reader.touch()
            with patch.object(installer, "_FETCH_PATH", directory), \
                    patch.object(installer, "_FETCH_READER", reader), \
                    patch.object(installer.subprocess, "run") as run:
                with self.assertRaisesRegex(RuntimeError, "needs the AWS CLI"):
                    installer._fetch_archive_into(io.BytesIO(), None)
                run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
