import unittest

from atlas_contracts import matches, operations


class ContractTests(unittest.TestCase):
    def pair(self, writer, reader, **files):
        features = {}
        result = matches([{'id': 'a', 'files': {'out.py': writer}},
                          {'id': 'b', 'files': {'in.py': reader, **files}}], features)
        self.assertNotIn('secret_value', repr([features, result]))
        return [row[-1] for row in result]

    def test_real_destination_required(self):
        files = {'sample.py': 'scenario.to_json()\ndf.to_csv(None)\nwrite_csv(data)\ndf.to_csv(path_or_buf=None)',
                 'tests/example.py': 'df.to_csv(path)',
                 'bad.py': 'if :'}
        self.assertEqual(list(operations(files)), [])
        self.assertEqual(self.pair('df.to_csv(path)', 'read_csv(path)'), [])
        self.assertEqual(self.pair('df.write_parquet(path)', 'pl.scan_parquet(path)'), ['Format only'])

    def test_receiver_types_and_read_columns(self):
        writer = "frame=pd.DataFrame({'secret_value':[1]})\nframe.to_csv(target)"
        for dtype, expected in [('int64', ['Fields and types']), ('float32', ['Fields and types']), ('string', [])]:
            self.assertEqual(self.pair(writer, "pd.read_csv(x,dtype={'secret_value':'%s'})" % dtype), expected)
        self.assertEqual(self.pair(writer, "read_csv(x,usecols=['secret_value'])"), ['Field names'])
        self.assertEqual(self.pair(writer, "read_csv(x,usecols=['missing'])"), [])
        self.assertEqual(self.pair(writer.replace('frame.to_csv', 'other.to_csv'),
                                   "read_csv(x,usecols=['secret_value'])"), [])

    def test_model_and_schema_are_local(self):
        writer = 'class Model(BaseModel):\n    secret_value: int\ndef send(v:Model):\n    json.dump(v.model_dump(),fp)'
        reader = "read_json(path,schema='sample.schema.json')"
        schema = '{"properties":{"secret_value":{"type":"integer"}}}'
        self.assertEqual(self.pair(writer, reader, **{'sample.schema.json': schema}), ['Fields and types'])
        self.assertEqual(self.pair(writer, reader, **{'sample.schema.json': '{'}), [])

    def test_route_and_method_must_match(self):
        server = "@router.get('/api/secret_value')\ndef route(): pass"
        self.assertEqual(self.pair("requests.get('/api/secret_value')", server), ['Method and path'])
        self.assertEqual(self.pair("requests.post('/api/secret_value')", server), [])
        self.assertEqual(self.pair("requests.get('/api/different')", server), [])
