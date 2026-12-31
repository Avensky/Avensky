from contextlib import redirect_stdout
from io import BytesIO, StringIO
import unittest
from unittest.mock import Mock, patch
import hashlib
import json

import boxer_audio_delivery as audio
from staging_upload import AssetError


class BoxerAudioDeliveryTests(unittest.TestCase):
    def test_exact_key_scope(self):
        for read_only in (False, True):
            statement, = audio.policy(read_only)["Statement"]
            root = "arn:aws:s3:::caring-vegan/staging/objects/"
            self.assertEqual(statement["Resource"], [
                root + audio.DIGEST, root + "audio/vehicle-engines/brz--a7e3ee4455cc.wav",
            ])
            self.assertEqual(statement["Action"], ["s3:GetObject"] if read_only else
                             ["s3:GetObject", "s3:PutObject", "s3:PutObjectAcl"])

    def test_verify_checks_both_objects_and_rejects_corruption(self):
        s3 = Mock()
        data = b"audio fixture"
        with patch.object(audio, "DIGEST", hashlib.sha256(data).hexdigest()), \
                patch.dict(audio.ROW, size=len(data)), redirect_stdout(StringIO()) as output:
            s3.get_object.side_effect = lambda **kwargs: {"Body": BytesIO(data)}
            audio.verify(s3)
            self.assertEqual([c.kwargs["Key"] for c in s3.get_object.call_args_list], audio.keys(audio.ROW))
            self.assertEqual([json.loads(line)["verified"] for line in output.getvalue().splitlines()], [True, True])
            for bad in (data[:-1], data + b"?", data[::-1]):
                s3.get_object.side_effect = [{"Body": BytesIO(data)}, {"Body": BytesIO(bad)}]
                with self.assertRaises(AssetError):
                    audio.verify(s3)
