import json
import subprocess
import unittest


class PublicSocketGeometryTests(unittest.TestCase):
    def test_socket_links_use_configured_wall_height(self):
        graph = json.loads(subprocess.check_output(
            ['node', 'solve-continuous.mjs', '--config', 'configs/figure11-public.yaml', '--graph-only'],
            text=True))
        vertices = {v['id']: v for v in graph['vertices']}
        links = [e for e in graph['edges'] if e['kind'] == 'socket-link']
        self.assertEqual([(e['i'], e['j']) for e in links], [(69, 6), (70, 32), (70, 38), (71, 68)])
        for edge in links:
            source, end = vertices[edge['i']], vertices[edge['j']]
            self.assertEqual(source['y'], end['y'] - 50)
            self.assertAlmostEqual(edge['length'] * 1000,
                                   abs(source['x'] - end['x']) + abs(source['y'] - end['y']))


if __name__ == '__main__':
    unittest.main()
