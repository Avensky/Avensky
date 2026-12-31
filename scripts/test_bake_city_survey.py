"""Regression tests for baking and reusing regional raster sources, all offline."""
import base64
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
from osgeo import gdal, osr
from PIL import Image

from bake_city_survey import bake, checksum, marine_fraction


def geotiff(path, array, bounds):
    bands = np.atleast_3d(array).transpose(2, 0, 1)
    count, height, width = bands.shape
    dtype = gdal.GDT_Byte if array.dtype == np.uint8 else gdal.GDT_Float32
    west, south, east, north = bounds
    with gdal.GetDriverByName("GTiff").Create(str(path), width, height, count, dtype) as ds:
        ds.SetGeoTransform((west, (east-west)/width, 0, north, 0, (south-north)/height))
        srs = osr.SpatialReference()
        srs.ImportFromEPSG(4326)
        ds.SetProjection(srs.ExportToWkt())
        for i, band in enumerate(bands, 1):
            dst = ds.GetRasterBand(i)
            dst.WriteArray(band)
            dst.SetNoDataValue(0 if dtype == gdal.GDT_Byte else -9999)


def unpack(survey, key, dtype):
    return np.array([np.frombuffer(base64.b64decode(row), dtype=dtype) for row in survey[key]])


class CitySurvey(unittest.TestCase):
    def setUp(self):
        gdal.UseExceptions()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.bounds = [-117.20, 32.90, -117.08, 32.96]
        self.heights = np.arange(35, dtype=np.float32).reshape(5, 7) + 70
        self.classes = np.full((5, 7), 50, np.uint8)
        self.classes[:, -1] = 80
        self.classes[2, 2] = 80  # An inland lake.
        self.classes[2, 3] = 95
        self.frame = self.base / "frame.json"
        self.frame.write_text(json.dumps({"bounds": self.bounds}))
        self.config = {
            "frame": self.frame.name,
            "survey": {"output": "district.json", "size": [7, 5], "marineEdges": ["east"]},
            "imagery": {"output": "base.webp", "size": [14, 10], "credit": "Test RGB source",
                        "description": "Second district", "rasters": ["rgb.tif"]},
        }
        self.sources()
        rgb = np.full((10, 14, 3), [50, 130, 90], dtype=np.uint8)
        geotiff(self.base / "rgb.tif", rgb, self.bounds)

    def sources(self):
        for layer, values in [("elevation", self.heights), ("worldCover", self.classes)]:
            path = self.base / (layer + ".tif")
            geotiff(path, values, self.bounds)
            self.config["survey"][layer] = {"credit": "Local fixture",
                "rasters": [{"uri": path.name, "sha256": checksum(path)}]}

    def run_bake(self, only=None):
        manifest = self.base / "city.json"
        manifest.write_text(json.dumps(self.config))
        bake(manifest, self.base / "cache", only)
        return json.loads((self.base / "district.json").read_text())

    def test_second_region_and_dry_inland(self):
        data = self.run_bake()
        self.assertEqual((data["bounds"], data["columns"], data["rows"]), (self.bounds, 7, 5))
        np.testing.assert_array_equal(unpack(data, "elevationMetresInt16LE", "<i2"), self.heights)
        packed = unpack(data, "marineFractionAndCover", "u1")
        self.assertTrue(np.all(packed[:, -1] == 0xf8))
        self.assertEqual(packed[2, 2], 8)
        self.assertEqual(packed[2, 3], 15)
        with Image.open(self.base / "base.webp") as im:
            self.assertEqual(im.size, (14, 10))
            self.assertEqual(im.getexif()[33432], "Test RGB source")
            self.assertIn("-117.2, 32.9, -117.08, 32.96", im.getexif()[270])
        self.config["survey"]["marineEdges"] = []
        packed = unpack(self.run_bake("survey"), "marineFractionAndCover", "u1")
        self.assertTrue(np.all(packed[:, -1] == 8))

    def test_north_south_and_multiple_edges(self):
        cells = np.full((5, 7), 50, np.uint8)
        cells[0, 2] = cells[-1, 4] = cells[2, 0] = cells[2, -1] = 80
        classes = np.repeat(np.repeat(cells, 4, axis=0), 4, axis=1)
        for side, rc in [("north", (0, 2)), ("south", (4, 4)), ("west", (2, 0)), ("east", (2, 6))]:
            coverage = marine_fraction(classes, 7, 5, [side])
            self.assertEqual(coverage[rc], 1)
            self.assertEqual(coverage.sum(), 1)
        self.assertEqual(marine_fraction(classes, 7, 5, ["north", "west"]).sum(), 2)

    def test_material_coverage_follows_survey_size_and_ocean_edges(self):
        self.config["survey"]["materialCoverage"] = "coverage.webp"
        self.config["survey"]["marineEdges"] = []
        self.run_bake("survey")
        with Image.open(self.base / "coverage.webp") as image:
            self.assertEqual(image.size, tuple(self.config["survey"]["size"]))
            red, green, _ = image.convert("RGB").split()
            self.assertGreater(red.getextrema()[1], red.getextrema()[0])
            self.assertEqual(green.getextrema(), (0, 0))
        self.config["survey"]["marineEdges"] = ["east"]
        self.run_bake("survey")
        with Image.open(self.base / "coverage.webp") as image:
            self.assertGreater(image.getchannel("G").getextrema()[1], 0)

    def test_missing_measurements_and_classification(self):
        self.heights[:, -1] = -9999
        self.sources()
        self.assertTrue(np.all(unpack(self.run_bake("survey"), "elevationMetresInt16LE", "<i2")[:, -1] == 0))
        self.heights[1, 1] = -9999
        self.sources()
        with self.assertRaisesRegex(ValueError, "Missing inland"):
            self.run_bake("survey")
        self.classes[2, 4] = 0
        self.sources()
        with self.assertRaisesRegex(ValueError, "Missing or unknown WorldCover"):
            self.run_bake("survey")

    def test_uncovered_imagery_does_not_replace_existing_survey(self):
        output = self.base / "district.json"
        output.write_text("previous good revision")
        bounds = self.bounds.copy()
        bounds[2] -= .05
        geotiff(self.base / "rgb.tif", np.full((10, 14, 3), 110, np.uint8), bounds)
        with self.assertRaisesRegex(ValueError, "imagery does not cover"):
            self.run_bake()
        self.assertEqual(output.read_text(), "previous good revision")
        self.assertFalse((self.base / "base.webp").exists())

    def test_coverage_digest_and_parameters(self):
        self.frame.write_text(json.dumps({"bounds": [-117.25, *self.bounds[1:]]}))
        with self.assertRaisesRegex(ValueError, "WorldCover"):
            self.run_bake("survey")
        self.frame.write_text(json.dumps({"bounds": self.bounds}))
        self.config["survey"]["size"] = [0, 8]
        with self.assertRaisesRegex(ValueError, "positive integer"):
            self.run_bake("survey")
        self.config["survey"]["size"] = [7, 5]
        self.config["survey"]["elevation"]["rasters"][0]["sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "Unexpected source contents"):
            self.run_bake("survey")


class OffshoreGapTests(unittest.TestCase):
    def test_only_water_bounded_ocean_edge_gaps_are_filled(self):
        import numpy as np
        from bake_city_survey import fill_offshore_nodata
        sample = np.array([[0, 80, 30], [0, 80, 50], [80, 80, 50]])
        fill_offshore_nodata(sample, ["west"])
        self.assertEqual(list(sample[:, 0]), [80, 80, 80])
        for invalid in [np.array([[0, 80], [80, 30]]),
                        np.array([[80, 80, 80], [80, 0, 80], [80, 80, 80]])]:
            with self.assertRaises(ValueError):
                fill_offshore_nodata(invalid, ["west"])


if __name__ == "__main__":
    unittest.main()
