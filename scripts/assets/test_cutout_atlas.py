import tempfile
import unittest
from pathlib import Path

from PIL import Image

from cutout_atlas import FOLIAGE, cutout_cost


class AtlasTest(unittest.TestCase):
    def test_public_foliage(self):
        report = cutout_cost(FOLIAGE)
        self.assertEqual(report["visible"] + report["discarded"], report["width"] * report["height"])
        self.assertGreater(report["visible"], 0)
        self.assertGreater(report["discarded"], 0)

    def test_cutoff_and_bad_images(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "atlas.png"
            with self.assertRaises(FileNotFoundError):
                cutout_cost(path)
            path.write_bytes(b"truncated")
            with self.assertRaises(OSError):
                cutout_cost(path)
            for mode, fill in [("RGB", "white"), ("RGBA", "white"), ("RGBA", (0, 0, 0, 0))]:
                Image.new(mode, (2, 1), fill).save(path)
                with self.assertRaises(ValueError):
                    cutout_cost(path)
            image = Image.new("RGBA", (2, 1))
            image.putalpha(Image.frombytes("L", (2, 1), bytes([76, 77])))
            image.save(path)
            self.assertEqual(cutout_cost(path)["visible"], 1)
            self.assertEqual(cutout_cost(path)["rgba8BaseBytes"], 8)
            with self.assertRaises(ValueError):
                cutout_cost(path, float("nan"))


if __name__ == "__main__":
    unittest.main()
