import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import publish_fleet as fleet


class Missing(Exception):
    response = {'Error': {'Code': 'NoSuchKey'}}


class Store:
    def __init__(self):
        self.objects = {}
        self.puts = []

    def get_object(self, Bucket, Key):
        if Key not in self.objects:
            raise Missing()
        data = self.objects[Key]
        return dict(ContentLength=len(data), Body=io.BytesIO(data),
                    ResponseMetadata={'HTTPStatusCode': 200})

    def put_object(self, **kw):
        assert kw['IfNoneMatch'] == '*' and kw['ACL'] == 'bucket-owner-full-control'
        assert kw['Key'] not in self.objects
        self.objects[kw['Key']] = kw['Body']
        self.puts.append(kw['Key'])


class Tests(unittest.TestCase):
    def test_exact_scope(self):
        keys = set()
        for i in range(4):
            items = fleet.batch(i)
            keys.update(r.key for r in items)
            for write in [True, False]:
                policy = fleet.scope(items, write, i)
                self.assertEqual(fleet.source_key(i) in policy, write)
                self.assertNotIn(fleet.source_key(3-i), policy)
                self.assertLess(len(policy), 2048)
                self.assertNotIn('*', policy)
                self.assertEqual('PutObject' in policy, write)
        self.assertEqual(len(keys), 37)

    def test_download_refuses_redirect(self):
        with self.assertRaises(ValueError):
            fleet.NoRedirect().redirect_request(None)

    @patch.dict(os.environ, GITHUB_SHA='a'*40, FLEET_SOURCE='https://private.invalid/')
    def test_readonly_then_put_then_keep(self):
        data = b'glTF'+(2).to_bytes(4,'little')+(12).to_bytes(4,'little')
        item = fleet.Release(fleet.hashlib.sha256(data).hexdigest(), len(data))
        def source(index, dest):
            with zipfile.ZipFile(dest, 'w') as z:
                z.writestr('objects/'+item.sha256, data)
        store = Store()
        with tempfile.TemporaryDirectory() as tmp, patch.object(fleet,'batch',return_value=[item]), \
                patch.object(fleet,'download',side_effect=source) as download:
            path = Path(tmp)/'receipt.json'
            self.assertFalse(fleet.run(store,0,False,path))
            download.assert_not_called()
            self.assertTrue(fleet.run(store,0,True,path))
            self.assertTrue(fleet.run(store,0,True,path))
            self.assertEqual(json.loads(path.read_text())['verified'], 1)
            store.objects[item.key] = data[:-1]+b'x'
            self.assertFalse(fleet.run(store,0,True,path))
            self.assertEqual(len(store.puts), 1)
            self.assertEqual(download.call_count, 1)

    @patch.dict(os.environ, GITHUB_SHA='a'*40, FLEET_SOURCE='https://private.invalid/')
    def test_source_error_redacted(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(fleet,'download',side_effect=ValueError('sensitive')):
            path = Path(tmp)/'receipt.json'
            self.assertFalse(fleet.run(Store(),3,True,path))
            self.assertNotIn('sensitive',path.read_text())

    @patch.dict(os.environ, GITHUB_SHA='a'*40, FLEET_SOURCE='')
    def test_private_source(self):
        data = b'glTF'+(2).to_bytes(4,'little')+(12).to_bytes(4,'little')
        item = fleet.Release(fleet.hashlib.sha256(data).hexdigest(), len(data))
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w') as z:
            z.writestr('objects/'+item.sha256, data)
        raw = buf.getvalue()
        store = Store()
        with tempfile.TemporaryDirectory() as tmp, patch.object(fleet,'batch',return_value=[item]), \
                patch.object(fleet,'PACKS',[(len(raw), fleet.hashlib.sha256(raw).hexdigest())]):
            path = Path(tmp)/'receipt.json'
            key = fleet.source_key(0)
            store.objects[key] = b'x'+raw[1:]
            self.assertFalse(fleet.run(store,0,True,path))
            self.assertFalse(store.puts)
            store.objects[key] = raw
            self.assertTrue(fleet.run(store,0,True,path))
            self.assertEqual(store.puts,[item.key])
            self.assertEqual(store.objects[key],raw)
