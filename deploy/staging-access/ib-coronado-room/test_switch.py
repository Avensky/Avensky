import contextlib
import copy
import io
import json
from pathlib import Path
import tempfile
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
