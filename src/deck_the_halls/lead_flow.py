"""Continuous splitter positions and vertex-constrained clear leads.

The same physical arcs carry power and branch lead flow. Socket links are
outgoing only. Slack is the unused cable length, which may sit at either end.
"""
from collections import defaultdict
import heapq


class LeadFlow:
    def __init__(self, edges, vertices, source, floor, power, var, row, combine):
        self.edges, self.vertices = edges, vertices
        self.var, self.row, self.combine = var, row, combine
        sockets = {e['i'] for e in edges if e.get('kind') == 'socket-link'}
        if sockets:
            matches = [v for v in sockets if vertices[v]['x'] == source]
        else:
            # Small graphs may represent the socket by an ordinary vertex.
            matches = [v for v, p in vertices.items() if p['x'] == source and p['y'] == floor]
        if len(matches) != 1:
            raise ValueError('Each socket must have one declared network vertex')
        self.socket = matches[0]
        self.arcs = []
        for e in edges:
            u, v, d = e['i'], e['j'], e['d']
            if e.get('kind') == 'socket-link':
                if u == self.socket:
                    self.arcs.append((u, v, d))
            else:
                if v not in sockets:
                    self.arcs.append((u, v, d))
                if u not in sockets:
                    self.arcs.append((v, u, d))

        # The splitter rests on a floor-level edge, with a continuous offset.
        # Controllers occupy declared floor vertices. All clear-lead
        # segments follow graph edges, with no interior shortcuts.
        floor_vertices = sorted(v for v,p in vertices.items() if p['y'] == floor)
        self.edges_on_floor = [dict(i=v,j=v,d=0,kind='vertex-position') for v in floor_vertices]
        if not self.edges_on_floor:
            raise ValueError('No floor vertices available for the shared controller')
        self.positions = []
        self.power = power
        for e in self.edges_on_floor:
            selected, offset = var(), var(0, e['d'], integer=False)
            row({offset: 1, selected: -e['d']}, -float('inf'), 0)
            self.positions.append((e, selected, offset))
        row({z: 1 for _, z, _ in self.positions}, 1, 1)
        self.coordinate = var(min(p['x'] for p in vertices.values()),
                              max(p['x'] for p in vertices.values()), integer=False)
        terms = {self.coordinate: 1}
        for e, z, h in self.positions:
            terms[z] = -vertices[e['i']]['x']
            terms[h] = -(vertices[e['j']]['x'] - vertices[e['i']]['x']) / e['d'] if e['d'] else 0
        row(terms)
        arrival, partial = self.endpoints(power=True)
        unit = var(1, 1, integer=False)
        self.power_slack = self.flow({self.socket: {unit: 1}}, arrival, partial, power)
        self.branch_slacks = []
        self.starts = []

    def endpoints(self, power=False):
        """Choose which endpoint connects to the selected splitter position."""
        ends, lengths = defaultdict(dict), {}
        for e, z, h in self.positions:
            a, b = self.var(), self.var()
            ha, hb = self.var(0, e['d'], integer=False), self.var(0, e['d'], integer=False)
            self.row({a: 1, b: 1, z: -1})
            self.row({ha: 1, hb: 1, h: -1})
            self.row({ha: 1, a: -e['d']}, -float('inf'), 0)
            self.row({hb: 1, b: -e['d']}, -float('inf'), 0)
            if e.get('kind') == 'socket-link':
                if power:
                    self.row({b: 1}, 0, 0)
                else:
                    # The separate socket-position option covers departure at
                    # the socket itself. Interior positions depart towards the room.
                    self.row({a: 1}, 0, 0)
            ends[e['i']][a] = 1
            ends[e['j']][b] = 1
            lengths.update({ha: 1, b: e['d'], hb: -1})
        return ends, lengths

    def flow(self, source, sink, partial, budget):
        """Unit flow plus the two partial lengths and unused cable equals budget."""
        outgoing, incoming = defaultdict(dict), defaultdict(dict)
        length = dict(partial)
        for u, v, d in self.arcs:
            g = self.var(0, 1, integer=False)
            outgoing[u][g] = 1
            incoming[v][g] = -1
            length[g] = d
        for v in self.vertices:
            src = {k: -n for k, n in source.get(v, {}).items()}
            self.row(self.combine(outgoing[v], incoming[v], src, sink.get(v, {})))
        slack = self.var(0, budget, integer=False)
        length[slack] = 1
        self.row(length, budget, budget)
        return slack

    def branch(self, arcs, edges, first, first_length, enabled, budget):
        source, lengths = self.endpoints()
        sink = defaultdict(dict)
        for a, (i, u, v) in enumerate(arcs):
            if not enabled[a]: continue
            # Enter the first LED edge at u, travel to the partial start,
            # then follow the selected arc towards v. Never approach from v.
            d = edges[i]['d']
            sink[u][first[a]] = 1
            lengths[first[a]] = lengths.get(first[a], 0) + d
            lengths[first_length[a]] = lengths.get(first_length[a], 0) - 1
        slack = self.flow(source, sink, lengths, budget)
        self.branch_slacks.append(slack)
        self.starts.append((arcs, edges, first, first_length, enabled, budget))
        return slack

    def penalise_splitter_slack(self, weight):
        """Penalise the smallest branch slack, leaving other slack unrestricted.

        Bound flow length by every vertex path so a detour cannot artificially
        remove slack. The flow equations already give the reverse inequality.
        """
        if len(self.branch_slacks) < 2: return
        adj = defaultdict(list)
        for u, v, d in self.arcs: adj[u].append((v, d))
        distances = {}
        for start in self.vertices:
            dist, queue = {start: 0}, [(0, start)]
            while queue:
                cost, u = heapq.heappop(queue)
                if cost != dist[u]: continue
                for v, d in adj[u]:
                    if cost+d < dist.get(v, float('inf')):
                        dist[v]=cost+d; heapq.heappush(queue,(cost+d,v))
            distances[start]=dist
        for slack, (arcs, edges, first, lengths, enabled, budget) in zip(self.branch_slacks,self.starts):
            bound = 4 * (budget + sum(e['d'] for e in self.edges) + 1)
            for e, selected, offset in self.positions:
                for a, (_, u, v) in enumerate(arcs):
                    if not enabled[a]: continue
                    d = edges[arcs[a][0]]['d']; p = lengths[a]
                    # Each expression is a possible path via a splitter
                    # endpoint and a first-edge endpoint.
                    for side, vertex in ((0,e['i']),(1,e['j'])):
                        if e.get('kind')=='socket-link' and side==0: continue
                        for entry, p_sign, constant in ((u,1,d),(v,-1,0)):
                            distance=distances[vertex].get(entry)
                            if distance is None: continue
                            # budget-slack <= (h or d_edge-h) + distance
                            #                  + (d-p or p).
                            self.row({slack:-1, offset:1 if side else -1,
                                      p:p_sign, selected:bound, first[a]:bound},
                                     -float('inf'), distance+constant+(e['d'] if side else 0)-budget+2*bound)
        maximum=max(budget for *_,budget in self.starts)
        smallest=self.var(0,maximum,cost=weight,integer=False)
        choices=[]
        for slack in self.branch_slacks:
            choice=self.var();choices.append(choice)
            self.row({smallest:1,slack:-1},-float('inf'),0)
            self.row({smallest:1,slack:-1,choice:-maximum},-maximum,float('inf'))
        self.row({c:1 for c in choices},1,1)

    def describe(self, values):
        """Report shortest vertex paths for the selected continuous positions.

        Flow can contain harmless cycles. Reporting shortest paths gives a
        canonical placement of the unused cable at the ends of each lead.
        """
        e, _, offset = next(item for item in self.positions if values[item[1]] > .5)
        h = min(e['d'], max(0, float(values[offset])))
        def point(u, v, fraction):
            a, b = self.vertices[u], self.vertices[v]
            return {k: a[k] + fraction * (b[k] - a[k]) for k in ('x', 'y')}
        split = point(e['i'], e['j'], h / e['d'] if e['d'] else 0)
        adj = defaultdict(list)
        for u, v, d in self.arcs:
            adj[u].append((v, d))
        def shortest(start, end):
            queue, dist, prev = [(0, start)], {start: 0}, {}
            while queue:
                cost, u = heapq.heappop(queue)
                if cost != dist[u]: continue
                if u == end:
                    path = [u]
                    while u in prev:
                        u = prev[u]; path.append(u)
                    return cost, list(reversed(path))
                for v, d in adj[u]:
                    if cost + d < dist.get(v, float('inf')):
                        dist[v] = cost + d; prev[v] = u
                        heapq.heappush(queue, (cost + d, v))
            return float('inf'), []
        def coords(v):
            return {k: self.vertices[v][k] for k in ('x', 'y')}
        power_cost, power_path = shortest(self.socket, e['i'])
        power_cost += h
        if e.get('kind') != 'socket-link':
            d, path = shortest(self.socket, e['j'])
            if d + e['d'] - h < power_cost:
                power_cost, power_path = d + e['d'] - h, path
        exits = [(e['j'], e['d'] - h)]
        if e.get('kind') != 'socket-link' or h < 1e-6:
            exits.append((e['i'], h))
        branches = []
        for (arcs, edges, first, lengths, enabled, budget) in self.starts:
            a = next(i for i, j in enumerate(first) if values[j] > .5)
            edge, u, v = arcs[a]; d = edges[edge]['d']
            p = min(d, max(0, float(values[lengths[a]])))
            start = point(u, v, 1 - p / d)
            choices = []
            for exit_vertex, exit_length in exits:
                for entry, partial in ((u, d - p),):
                    distance, path = shortest(exit_vertex, entry)
                    choices.append((exit_length + distance + partial, path))
            distance, path = min(choices, key=lambda x: x[0])
            branches.append(dict(lengthMm=distance, slackMm=max(0,budget-distance), points=[split, *map(coords, path), start]))
        return dict(split=split, powerLengthMm=power_cost, powerSlackMm=max(0, self.power-power_cost),
                    powerPoints=[*map(coords, power_path), split], branches=branches)

