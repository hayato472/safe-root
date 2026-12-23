"""人工データだけで実行できる接続点と災害適合のテスト。"""
import unittest

import numpy as np
import pandas as pd
import shapely as sh

from prepare import eligible, permitted, attach, TO_M


class PrepareTests(unittest.TestCase):
    def test_refuge_requires_three_agreements(self):
        props=dict(role="emergency",review_required=False,flood=True,city_flood=True,pref_flood=True)
        self.assertTrue(eligible(props,"flood"))
        for change in [dict(role="shelter"),dict(flood=False),dict(city_flood=None),dict(pref_flood=1),
                       dict(restriction="条件あり"),dict(review_required=True),dict(eligible_group="指定あり")]:
            self.assertFalse(eligible({**props,**change},"flood"))
        self.assertFalse(eligible(props,"slide"))

    def test_walk_tags(self):
        tags=pd.DataFrame({"foot":["no","yes",None,"private",None],
                           "access":["yes","private",None,None,"customers"]})
        self.assertEqual(permitted(tags).tolist(),[False,True,True,False,False])

    def test_connection(self):
        p=[139.38,35.44]
        x,y=TO_M.transform(*p)
        def trial(distance,edit=None):
            t=dict(id="X",point=p)
            attach([t],{"nodes":[901]},np.array([sh.Point(x+distance,y)]),
                   {} if edit is None else {"X":edit})
            return t
        self.assertEqual(trial(49)["status"],"provisional")
        self.assertFalse(trial(49)["checked"])
        self.assertIsNone(trial(51)["node"])
        self.assertIsNone(trial(1,dict(disabled=True))["node"])
        manual=dict(osm_node=901,evidence="人工データ")
        self.assertTrue(trial(120,manual)["checked"])
        for d,entry in [(151,manual),(20,dict(osm_node=901)),(20,dict(osm_node=999,evidence="test"))]:
            with self.assertRaises(ValueError):
                trial(d,entry)


if __name__=="__main__":
    unittest.main()
