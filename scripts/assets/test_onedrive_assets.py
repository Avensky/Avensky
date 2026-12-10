import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError

import onedrive_assets as od


class Reply(io.BytesIO):
    def __init__(self, data, status=200, **headers):
        super().__init__(data)
        self.status = status
        self.headers = {"Content-Length": str(len(data)), **headers}


class Cloud(unittest.TestCase):
    def setUp(self):
        self.stack = contextlib.ExitStack()
        self.addCleanup(self.stack.close)
        self.root = Path(self.stack.enter_context(tempfile.TemporaryDirectory()))
        self.log = self.stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
        self.http = Mock()
        self.drive = od.Drive(lambda: "test-secret", self.http)
        self.item = dict(id="a", name="test.blend", file={}, eTag="tag", size=8,
                         parentReference={"id": "folder", "driveId": "drive"})
        self.item["@microsoft.graph.downloadUrl"] = "https://files.1drv.com/file?private"
        self.folder = dict(id="folder", name="Assets", folder={}, parentReference={"driveId": "drive"})
        self.record = (8, "a", "tag", "folder", "drive")

    def test_pagination_and_inventory_only(self):
        self.http.open.side_effect = [Reply(json.dumps(i).encode()) for i in (
            self.folder, {"value": [], "@odata.nextLink": od.GRAPH + "/items/folder/children?next"},
            {"value": [self.item]})]
        with patch.object(od.tree, "ticket_sender") as sender:
            od.run(self.drive, "Assets")
            sender.assert_not_called()
        self.assertEqual(self.http.open.call_count, 3)
        self.assertIn("1 files", self.log.getvalue())
        self.assertNotIn("private", self.log.getvalue())

    def test_wrong_scope_and_remote_shortcuts(self):
        for bad in ("Pictures", "Assets/../private", "Assets2", "Assets//etc", "Assets/../../"):
            with self.assertRaises((od.Stop, ValueError)):
                self.drive.list_files(bad)
        self.http.open.assert_not_called()
        for extra in ({"remoteItem": {}}, {"name": "../a"}, {"parentReference": {"driveId": "other", "id":"folder"}}):
            with patch.object(self.drive, "metadata", side_effect=[self.folder, {"value":[self.item | extra]}]):
                with self.assertRaises((ValueError, od.Stop)):
                    self.drive.list_files("Assets")

    def test_untrusted_links_are_never_requested(self):
        for url in ("https://graph.microsoft.com.fake/v1.0/x", "https://me@graph.microsoft.com/v1.0/x",
                    "http://graph.microsoft.com/v1.0/items", "https://graph.microsoft.com:444/v1.0/x"):
            with self.assertRaises(od.Stop):
                self.drive.metadata(url)
        with self.assertRaises(od.Stop):
            self.drive.request("https://files.1drv.com.fake/file", graph=False)
        self.http.open.assert_not_called()

    def test_partial_content_no_bearer_on_cdn(self):
        self.http.open.side_effect = [Reply(json.dumps(self.item).encode()),
                                      Reply(b"data", 206, **{"Content-Range":"bytes 2-5/8"})]
        self.assertEqual(b"".join(self.drive.blocks("test.blend", self.record, 2, 4)), b"data")
        meta, cdn = [call.args[0] for call in self.http.open.call_args_list]
        self.assertEqual(meta.get_header("Authorization"), "Bearer test-secret")
        self.assertIsNone(cdn.get_header("Authorization"))
        self.assertEqual(cdn.get_header("Range"), "bytes=2-5")

    def test_changed_version_wrong_range_or_short_read(self):
        with patch.object(self.drive, "metadata", return_value=self.item | {"eTag":"other"}):
            with self.assertRaises(od.Stop):
                list(self.drive.blocks("test.blend", self.record, 2, 4))
        self.http.open.assert_not_called()
        for response in (Reply(b"1234"), Reply(b"1234", 206, **{"Content-Range":"bytes 0-3/8"}),
                         Reply(b"12",206, **{"Content-Range":"bytes 2-5/8","Content-Length":"4"})):
            self.http.open.side_effect = [Reply(json.dumps(self.item).encode()), response]
            with self.assertRaises(od.Stop):
                list(self.drive.blocks("test.blend", self.record, 2, 4))

    def test_throttle_and_no_login_in_ci(self):
        with patch.dict(os.environ, {"GITHUB_ACTIONS":"true"}), self.assertRaises(od.Stop):
            od.login("bad")
        self.http.open.side_effect = [HTTPError("url",429,"retry",{"Retry-After":"4"},None), Reply(b"{}")]
        with patch.object(od.time, "sleep") as sleep:
            self.assertEqual(self.drive.metadata(od.GRAPH), {})
            sleep.assert_called_once_with(4)

    def test_snapshot_change_never_commits_index(self):
        records = {"Assets/test.blend":self.record}
        drive = Mock()
        drive.list_files.return_value = records
        _, stamp = od.snapshot(drive, "Assets")
        drive.blocks.return_value = [b"12345678"]
        with patch.object(od.tree, "ticket_sender") as sender, patch.object(od.tree, "finish") as finish:
            with self.assertRaises(od.Stop):
                od.run(drive, "Assets", "github", "wrong")
            sender.assert_not_called()
            drive.list_files.side_effect = [records, {}]
            with self.assertRaises(od.Stop):
                od.run(drive, "Assets", "github", stamp)
            finish.assert_not_called()

    def test_stream_to_private_objects_and_restore(self):
        paths = {"Assets/Lisenced/Rainy/1k.blend": b"111", "Assets/Lisenced/Rainy/2k.blend": b"22",
                 "Assets/Lisenced/Rainy/4k.blend": b"44", "Assets/Lisenced/Cities/all.zip": bytes(range(90))}
        server = {}
        def aws(cmd, **kw):
            key = cmd[cmd.index("--key")+1]
            if "put-object" in cmd:
                self.assertEqual(cmd[cmd.index("--if-none-match")+1],"*")
                data = Path(cmd[cmd.index("--body")+1]).read_bytes()
                self.assertIn(hashlib.sha256(data).hexdigest(),key)
                server[key] = data
            else:
                Path(cmd[-1]).write_bytes(server[key])
            return subprocess.CompletedProcess(cmd, 0)
        drive = Mock()
        drive.list_files.return_value = {p:(len(data),p,"tag","parent","drive") for p,data in paths.items()}
        drive.blocks.side_effect = lambda p,r,start,n: [paths[p][start:start+n]]
        _, stamp = od.snapshot(drive, "Assets")
        with patch.object(od.tree,"PART",32), patch.object(od.tree,"SMALL",8), patch.object(od.tree,"DIRECT_ZIP",32), \
                patch.object(od.shutil, "which", return_value="aws"), patch.object(subprocess, "run", aws):
            od.run(drive, "Assets", "operator", stamp)
            index_id = self.log.getvalue().split()[-1]
            od.tree.recover(index_id, self.root / "restore")
        for p,data in paths.items():
            self.assertEqual((self.root/"restore"/p).read_bytes(),data)
        self.assertEqual(len(server),5)

    def test_selected_subfolder_must_belong_to_assets(self):
        sub = dict(id="child", name="City Pack", folder={}, parentReference={"driveId":"drive","id":"other"})
        with patch.object(self.drive, "metadata", side_effect=[self.folder, sub]) as read:
            with self.assertRaises(od.Stop):
                self.drive.list_files("Assets/City Pack")
            read.assert_called_with(od.GRAPH + "/root:/Assets/City%20Pack")

    def test_decline_never_starts_delivery(self):
        drive = Mock()
        drive.list_files.return_value = {"Assets/test.blend":self.record}
        with patch.object(od.sys.stdin, "isatty", return_value=True), patch("builtins.input", return_value=""), \
                patch.object(od.tree, "ticket_sender") as sender:
            od.run(drive, "Assets", "github")
            sender.assert_not_called()
            drive.blocks.assert_not_called()

    def test_personal_device_login_renews_without_persisting(self):
        sdk = Mock()
        app = sdk.PublicClientApplication.return_value
        app.initiate_device_flow.return_value = {"user_code":"temporary"}
        app.acquire_token_by_device_flow.return_value = {"access_token":"initial-secret"}
        app.get_accounts.return_value = ["personal"]
        app.acquire_token_silent.side_effect = [{"access_token":"fresh-secret"}, None]
        with patch.dict(os.environ, {}, clear=True), patch.dict(od.sys.modules, {"msal":sdk}), \
                patch.object(od.sys.stdout, "isatty", return_value=True):
            token = od.login("00000000-0000-0000-0000-000000000001")
            app.initiate_device_flow.assert_called_once_with(scopes=["Files.Read"])
            self.assertEqual(token(), "fresh-secret")
            with self.assertRaises(od.Stop):
                token()
            self.assertNotIn("secret", self.log.getvalue())
