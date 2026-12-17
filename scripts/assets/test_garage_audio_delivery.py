import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from garage_audio_delivery import CLIPS, audio_rows, send
from staging_upload import AssetError
from wardrobe_delivery import HOST, keys


class GarageAudioDeliveryTests(unittest.TestCase):
    def test_catalog_is_limited_to_the_exact_clips(self):
        rows = audio_rows()
        self.assertEqual(set(rows), {f"{clip}.mp3" for clip in CLIPS})
        self.assertEqual(len({key for row in rows.values() for key in keys(row)}), 14)

    def test_source_and_ticket_are_validated_before_transfer(self):
        data = b"fixture"
        row = {"sha256": hashlib.sha256(data).hexdigest(), "size": len(data),
               "browsePath": "audio/garage-departure/belt.mp3"}
        grants = {key: {method: f"https://{HOST}/{key}?test" for method in ("put", "get")}
                  for key in keys(row)}
        with TemporaryDirectory() as tmp, patch("garage_audio_delivery.open_ticket") as ticket, \
                patch("garage_audio_delivery.transfer") as transfer:
            source = Path(tmp)
            clip = source / "belt.mp3"
            clip.write_bytes(b"wrong bytes")
            args = source, "key", "ticket", {clip.name: row}
            with self.assertRaisesRegex(AssetError, "differs from the staging catalog"):
                send(*args)
            ticket.assert_not_called()
            clip.write_bytes(data)
            ticket.return_value = {}
            with self.assertRaisesRegex(AssetError, "ticket differs"):
                send(*args)
            transfer.assert_not_called()
            ticket.return_value = grants
            send(*args, opener=object())
            self.assertEqual([call.args[2] for call in transfer.call_args_list], keys(row))
