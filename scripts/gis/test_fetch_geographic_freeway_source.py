import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("fetch",Path(__file__).with_name("fetch-geographic-freeway-source.py"))
f=importlib.util.module_from_spec(spec); spec.loader.exec_module(f)


def source(params, *, missing=False, changed=False):
    if params.get("returnCountOnly"):
        return {"count":2}
    if params.get("returnIdsOnly"):
        return {"objectIds":[11,12]}
    return {"type":"FeatureCollection","features":[{"properties":{"objectid":i}} for i in
        ([11] if missing else [11,13] if changed else [11,12])]}


class Tests(unittest.TestCase):
    def test_complete(self):
        got=f.fetch("test","test",lambda url,p:source(p))
        self.assertEqual(len(got["features"]),2)

    def test_missing_or_wrong_id(self):
        for kwargs in ({"missing":True},{"changed":True}):
            with self.assertRaises(ValueError):
                f.fetch("test","test",lambda url,p:source(p,**kwargs))

    def test_provider_ids_change_during_acquisition(self):
        queries=0
        def query(url,params):
            nonlocal queries
            if params.get("returnIdsOnly"):
                queries+=1
                if queries==2:
                    return {"objectIds":[11,13]}
            return source(params)
        with self.assertRaises(ValueError):
            f.fetch("test","test",query)

if __name__=="__main__":
    unittest.main()
