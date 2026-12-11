"""Isolated synthetic samples for the historical bridge-deck source check."""
import unittest
from types import SimpleNamespace

import numpy as np

from review_deck_returns import STRUCTURES, markers, summarize


class DeckReturnsTest(unittest.TestCase):
    def test_filters_class_and_flags(self):
        p = SimpleNamespace(classification=np.array([2, 17, 17, 17, 17, 17]), z=np.array([2, 11, 13, 90, 91, 92]),
                            withheld=np.array([0, 0, 0, 1, 0, 0]), overlap=np.array([0, 0, 0, 0, 1, 0]),
                            synthetic=np.array([0, 0, 0, 0, 0, 1]))
        self.assertEqual(summarize(p), {"windowReturns": 6, "usableDeckReturns": 2, "excludedDeckReturns": 3,
                                         "minMedianMaxM": [11, 12, 13]})
        p.classification[:] = 2
        self.assertIsNone(summarize(p)["minMedianMaxM"])

    def test_marker_identity_and_crs(self):
        rows = [{"attributes": {"BRIDGE": i}, "geometry": {"x": 1, "y": 2}} for i in STRUCTURES]
        data = {"spatialReference": {"wkid": 102058, "latestWkid": 6340},
                "geometryType": "esriGeometryPoint", "features": rows}
        self.assertEqual(markers(data).keys(), STRUCTURES)
        for change in [{"features": rows[:-1]}, {"features": rows + [rows[0]]},
                       {"spatialReference": {"wkid": 4326}}, {"exceededTransferLimit": True}]:
            with self.assertRaises(ValueError):
                markers({**data, **change})
