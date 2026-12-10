import tempfile, unittest, json
from pathlib import Path
from workflow import selected, optimize, inventories, ROOT
from visualise import load_rooms
from route_audit import audit_routes
class WorkflowTests(unittest.TestCase):
    def test_username_scope_and_yaml_priority(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for p in ['community/rooms/alice-bedroom.yaml','community/submissions/alice-bedroom.json','community/submissions/alice-hall.json','community/submissions/bob-hall.json']:
                p=root/p;p.parent.mkdir(parents=True,exist_ok=True);p.touch()
            self.assertEqual([p.name for p in selected({'username':'alice'},root)],['alice-bedroom.yaml','alice-hall.json'])
            self.assertEqual([p.name for p in selected({'rooms':['community/submissions/bob-*.json']},root)],['bob-hall.json'])
            with self.assertRaises(ValueError):selected({'username':'nobody'},root)
    def test_supported_synthetic(self):
        d=json.loads((ROOT/'community/examples/single-window.json').read_text())
        d.pop('baseline')
        d['vertices'].append({'id':'s','x':0,'y':2.2})
        d['segments'].append({'id':'lead','from':'s','to':'d','length':.2,'target':'connection'})
        d['outlets']=[{'vertex':'s','receptacles':2}]
        d['products']=[{'id':'dots200','quantity':1,'powerLead':.9,'branches':[{'litLength':9.95,'lead':1.4}]}]
        result=optimize(d,{'inventories':{'one-dots200':{'dots200':1}},'beam_width':2})
        self.assertTrue(all(a['valid'] for a in audit_routes(result,result['alternatives'][0]['layout'])))
    def test_unsupported_product(self):
        d=json.loads((ROOT/'community/examples/single-window.json').read_text())
        with self.assertRaisesRegex(ValueError,'Unsupported product'):inventories(d,{})
    def test_five_room_recorded_routes(self):
        rooms=load_rooms(sorted((ROOT/'community/submissions').glob('tungufoss-*.json')))
        self.assertEqual(len(rooms),5)
        for room in rooms:
            self.assertTrue(room['data']['alternatives'])
            for audits in room['routeAudits'].values():
                self.assertTrue(all(a['valid'] for a in audits))
