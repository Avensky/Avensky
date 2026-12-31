import contextlib
import copy
import io
import json
import os
from pathlib import Path
import struct
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import switch as sw


BASE = b"""name: avensky-staging
services:
  game:
    image: test
    environment:
      AVENLAB_ENV: staging
      OPERATOR_VALUE: private-placeholder
      AVENLAB_STAGING_STRAND_DIR: /data/previous-strand
    volumes:
      - data:/data
  worker:
    environment:
      AVENLAB_STAGING_STRAND_DIR: elsewhere
volumes:
  data:
"""
TAG = "avensky-staging-game:" + "d"*64
IMAGE = "sha256:" + "b"*64
HASH = "c"*64


def plan(env):
    return {"name":sw.PROJECT,"services":{"game":{"environment":env,"image":TAG,
            "ports":[{"host_ip":"127.0.0.1","published":"9002","target":9001,"protocol":"tcp"}],
            "volumes":[{"target":"/data","source":"data","type":"volume"}]},
            "worker":{"environment":{"UNRELATED":"yes"}}}, "volumes":{"data":{"name":sw.VOLUME}}}


class Editing(unittest.TestCase):
    def test_json_environment_shapes_preserve_raw_operator_inputs(self):
        for env in ({"UNCHANGED": "${VALUE:-fallback}", sw.LEGACY: "old"},
                    ["UNCHANGED=${VALUE:-fallback}", "PASSTHROUGH", "VALUE=a=b", sw.LEGACY], None):
            with self.subTest(env=env):
                game = {"env_file": "./staging.env", "command": ["${SERVICE}", "$$LITERAL"]}
                if env is not None:
                    game["environment"] = env
                original = {"name": "stage", "services": {"game": game, "worker": {"environment": {"PRIOR": "value"}}}}
                raw = json.dumps(original, indent=2).replace("\n", "\r\n").encode("utf-8-sig")
                changed = sw.edited(raw)
                self.assertEqual(changed, sw.edited(changed))
                self.assertTrue(changed.startswith(b"\xef\xbb\xbf"))
                parsed = json.loads(changed)
                values = parsed["services"]["game"].pop("environment")
                self.assertEqual(parsed["services"]["game"], {k:v for k,v in game.items() if k != "environment"})
                self.assertEqual(parsed["services"]["worker"], original["services"]["worker"])
                if isinstance(env, list):
                    self.assertEqual(values[:3], env[:3])
                    self.assertEqual(sw.environment(values) | {}, sw.environment(env[:3]) | sw.WANTED)
                else:
                    self.assertEqual(values, {**{k:v for k,v in (env or {}).items() if k != sw.LEGACY}, **sw.WANTED})
        with self.assertRaisesRegex(sw.SwitchError, "Duplicate"):
            sw.edited(b'{"services":{},"services":{}}')

    def test_quoted_indented_yaml_and_document_marker(self):
        source = b"---\n  'services' :\n    \"game\":\n      'environment':\n        'OPERATOR_VALUE': '${PASS}' # retained\n..."
        raw = b"\xef\xbb\xbf" + source.replace(b"\n", b"\r\n")
        changed = sw.edited(raw)
        self.assertTrue(changed.startswith(b"\xef\xbb\xbf---\r\n"))
        self.assertIn(b"'OPERATOR_VALUE': '${PASS}' # retained\r\n", changed)
        self.assertEqual(changed, sw.edited(changed))

    def test_flow_yaml_preserves_comments_other_services_and_anchors(self):
        import yaml
        for env in ("{KEEP: '${VALUE:-a,b}', # retained comment\n OLD: keep, " + sw.LEGACY + ": old}",
                    "['KEEP=${VALUE:-a,b}', # retained comment\n PASSTHROUGH, " + sw.LEGACY + "=old]"):
            text = "defaults: &x {x: y}\nservices: {game: {environment: " + env + ", env_file: .env}, worker: *x}\n"
            changed = sw.edited(text.encode())
            self.assertEqual(changed, sw.edited(changed))
            self.assertIn(b"# retained comment", changed)
            self.assertIn(b"worker: *x", changed)
            values = yaml.safe_load(changed)["services"]["game"]["environment"]
            values = sw.environment(values) if isinstance(values, list) else values
            self.assertEqual({k:v for k,v in values.items() if k in sw.KEYS}, sw.WANTED)
            self.assertEqual(values["KEEP"], "${VALUE:-a,b}")
        inherited = b"defs: &shared {K: V}\nservices: {game: {environment: *shared}, worker: {environment: *shared}}"
        with self.assertRaisesRegex(sw.SwitchError, "Shared"):
            sw.edited(inherited)
        with self.assertRaisesRegex(sw.SwitchError, "tagged"):
            sw.edited(b"services: {game: {environment: !reset []}}")

    def test_edit_map_and_list_with_comments_preserves_other_service(self):
        result = sw.edited(BASE)
        self.assertEqual(result,sw.edited(result))
        self.assertIn(b"OPERATOR_VALUE: private-placeholder",result)
        self.assertEqual(result.count(sw.LEGACY.encode()),1)
        self.assertIn(b"AVENLAB_STAGING_STRAND_DIR: elsewhere",result)
        seq=BASE.replace(b"AVENLAB_ENV: staging",b"- AVENLAB_ENV=staging").replace(
            b"OPERATOR_VALUE: private-placeholder",b"- OPERATOR_VALUE=private-placeholder").replace(
            b"AVENLAB_STAGING_STRAND_DIR: /data/previous-strand",b"- AVENLAB_STAGING_STRAND_DIR=/data/previous-strand")
        changed=sw.edited(seq)
        self.assertIn(b"- AVENLAB_STAGING_RACE_SHA256=",changed)
        self.assertIn(b"- OPERATOR_VALUE=private-placeholder",changed)
        self.assertEqual(sw.edited(changed),changed)
        self.assertIn(b"AVENLAB_STAGING_MIXED_DIR:",sw.edited(b"services:\n  game:\n    env_file: ./private.env\n"))
        with self.assertRaises(sw.SwitchError):
            sw.edited(BASE.replace(b"AVENLAB_ENV: staging",b"<<: *inherited"))

    def test_rejects_other_changes_volume_port_or_nonstaging(self):
        for target in ("volume","nested","port","mode","sidecar"):
            with self.subTest(target=target):
                before=plan({"AVENLAB_ENV":"staging"})
                after=copy.deepcopy(before)
                after["services"]["game"]["environment"].update(sw.WANTED)
                if target=="volume":
                    after["volumes"]["data"]["name"]="live"
                if target=="port":
                    after["services"]["game"]["ports"][0]["host_ip"]="0.0.0.0"
                if target=="nested":
                    after["services"]["game"]["volumes"].append({"target":"/data/staging","source":"other","type":"volume"})
                if target=="mode":
                    before["services"]["game"]["environment"]["AVENLAB_ENV"]="production"
                    after["services"]["game"]["environment"]["AVENLAB_ENV"]="production"
                if target=="sidecar":
                    after["services"]["worker"]["environment"]["UNRELATED"]="no"
                with self.assertRaises(sw.SwitchError):
                    sw.check_plan(before,after)


class DirectoryAccess(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(dir="."))).resolve()
        self.stage = self.root / "staging"
        self.releases = self.stage / "regional-releases"
        (self.releases / sw.PIN).mkdir(parents=True)
        self.stage.chmod(0o700)
        self.releases.chmod(0o700)
        self.enterContext(patch.object(sw, "inspect_one", return_value={"Mountpoint": str(self.root)}))
        self.enterContext(patch.object(sw, "host_game_uid", return_value=os.getuid() or 10001))
        self.enterContext(patch.object(sw, "game_can_search", side_effect=self.can_search))
        # CI also runs unprivileged. Preserve real mode/device while simulating host-root ownership.
        real_stat = os.fstat
        def owner(fd):
            info = real_stat(fd)
            return SimpleNamespace(st_mode=info.st_mode, st_dev=info.st_dev, st_gid=0, st_uid=0)
        self.enterContext(patch.object(sw.os, "fstat", side_effect=owner))

    def can_search(self, cid, path):
        if path == "/data":
            return True
        return "system.posix_acl_access" in os.listxattr(self.root / path.removeprefix("/data/"))

    def test_read_only_then_apply_then_repeat(self):
        with self.assertRaisesRegex(sw.SwitchError, "cannot traverse /data/staging"):
            sw.check_room_access("game", False)
        self.assertEqual(self.stage.stat().st_mode & 0o777, 0o700)
        sw.check_room_access("game", True)
        uid = os.getuid() or 10001
        for directory in (self.stage, self.releases):
            acl = os.getxattr(directory, "system.posix_acl_access")
            entries = list(struct.iter_unpack("<HHI", acl[4:]))
            # Linux ACL_USER, ACL_GROUP_OBJ, ACL_MASK, ACL_OTHER
            self.assertIn((2, 1, uid), entries)
            self.assertEqual([perms for tag, perms, _ in entries if tag in (4, 16, 32)], [0, 1, 0])
            self.assertNotIn("system.posix_acl_default", os.listxattr(directory))
        with patch.object(sw, "grant_game_search") as grant:
            sw.check_room_access("game", True)
            sw.check_room_access("game", False)
            grant.assert_not_called()

    def test_unexpected_shared_data_or_modes_stop(self):
        extra = self.stage / "existing-private-release"
        extra.mkdir()
        with self.assertRaisesRegex(sw.SwitchError, "Unexpected contents"):
            sw.check_room_access("game", True)
        extra.rmdir()
        self.stage.chmod(0o750)
        with self.assertRaisesRegex(sw.SwitchError, "Unexpected owner, mode or ACL"):
            sw.check_room_access("game", True)
        self.assertNotIn("system.posix_acl_access", os.listxattr(self.stage))


class Transaction(unittest.TestCase):
    def setUp(self):
        root=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.config=root/"compose.yaml"
        self.config.write_bytes(BASE)
        self.record=root/"state"
        self.record.mkdir()
        self.active=self.read_plan(self.config,TAG)["services"]["game"]["environment"]
        self.starts=0
        self.fail_once=False
        self.config_hash=HASH
        self.enterContext(patch.multiple(sw,CONFIG=self.config,RECORD=self.record,
            current=self.current,up=self.up,check_release=lambda *args:None,safe_path=lambda *args:None,
            inspect_one=lambda args:{"Id":IMAGE,"Config":{"Env":[]}},
            resolved=self.read_plan,compose=self.compose))
        self.messages=self.enterContext(contextlib.redirect_stdout(io.StringIO()))

    def compose(self,_cfg,args,tag=None):
        return "game "+HASH+"\n" if "--hash" in args else "a"*64

    def read_plan(self,path,tag):
        lines=path.read_text().split("    environment:\n",1)[1].split("    volumes:",1)[0].splitlines()
        return plan({k:v.strip('"') for line in lines if line.strip() for k,v in [line.strip().split(": ",1)]})

    def current(self):
        return "a"*64,TAG,IMAGE,self.active.copy(),"d"*64,{},self.config_hash

    def up(self,tag,ident):
        self.assertEqual((tag,ident),(TAG,IMAGE))
        self.starts+=1
        self.active=self.read_plan(self.config,tag)["services"]["game"]["environment"]
        if self.fail_once:
            self.fail_once=False
            raise sw.SwitchError("Restart failed")

    def test_check_apply_repeat_rollback_repeat(self):
        health=lambda:None
        sw.switch("check",health)
        self.assertEqual(self.config.read_bytes(),BASE)
        sw.switch("apply",health)
        self.assertEqual(self.starts,1)
        self.assertNotIn(sw.LEGACY,self.active)
        self.assertEqual(self.active["OPERATOR_VALUE"],"private-placeholder")
        sw.switch("apply",health)
        self.assertEqual(self.starts,1)
        sw.switch("rollback",health)
        sw.switch("rollback",health)
        self.assertEqual(self.starts,2)
        self.assertEqual(self.config.read_bytes(),BASE)
        self.assertIn(sw.LEGACY,self.active)
        self.assertNotIn("private-placeholder",self.messages.getvalue())

    def test_failure_restores_running_environment(self):
        self.fail_once=True
        with self.assertRaisesRegex(sw.SwitchError,"restored"):
            sw.switch("apply",lambda:None)
        self.assertEqual(self.starts,2)
        self.assertEqual(self.config.read_bytes(),BASE)
        self.assertFalse((self.record/"pending.json").exists())
        self.assertIn(sw.LEGACY,self.active)

    def test_operator_changes_are_preserved(self):
        self.config_hash="e"*64
        with self.assertRaisesRegex(sw.SwitchError,"differs"):
            sw.switch("apply",lambda:None)
        self.assertEqual(self.starts,0)
        self.config_hash=HASH
        sw.switch("apply",lambda:None)
        edited=self.config.read_bytes()+b"# unrelated operator change\n"
        self.config.write_bytes(edited)
        with self.assertRaisesRegex(sw.SwitchError,"changed"):
            sw.switch("rollback",lambda:None)
        self.assertEqual(self.config.read_bytes(),edited)

    def test_interruption_has_a_durable_recovery_record(self):
        class PowerFailure(BaseException):
            pass
        with patch.object(sw,"up",side_effect=PowerFailure()):
            with self.assertRaises(PowerFailure):
                sw.switch("apply",lambda:None)
        self.assertTrue((self.record/"pending.json").exists())
        with self.assertRaises(sw.SwitchError):
            sw.switch("check",lambda:None)
        sw.switch("rollback",lambda:None)
        self.assertEqual(self.config.read_bytes(),BASE)


if __name__=="__main__":
    unittest.main()
