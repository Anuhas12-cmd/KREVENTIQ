"""Run against a fresh isolated cluster, never the user's index."""

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock

import numpy as np

from local_postgres import database
from process_documents import DOCUMENTS, FOLDER, process_pdf
from semantic import SemanticSearch
from vector_store import RANK_SQL, VectorSearch, sync


class DatabaseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        cls.root = Path(cls.temp.name)
        cls.chunks = process_pdf(DOCUMENTS / "moonleaf.pdf") + process_pdf(DOCUMENTS / "digital_guide.pdf")
        cls.reference = SemanticSearch(cls.chunks)
        cls.encoder = cls.reference.encoder
        with database(cls.root) as db:
            sync(db, cls.chunks, cls.encoder)

    def test_restart_and_incremental_updates(self):
        with database(self.root) as db:
            sync(db, self.chunks, self.encoder)
            self.assertEqual(sync(db, self.chunks, None), (0, 5, 0))
            updated = [dict(self.chunks[0], text="New opening hours"), *self.chunks[1:-1]]
            self.assertEqual(sync(db, updated, self.encoder), (1, 3, 1))
            self.assertEqual(VectorSearch(db, self.encoder).count, 4)
            self.assertEqual(sync(db, self.chunks, self.encoder), (2, 3, 0))

    def test_failed_update_rolls_back(self):
        with database(self.root) as db:
            sync(db, self.chunks, self.encoder)
            encoder = Mock()
            encoder.encode.side_effect = ValueError("encoder failure")
            with self.assertRaises(ValueError):
                sync(db, [dict(self.chunks[0], text="changed")], encoder)
            with self.assertRaises(ValueError):
                sync(db, [], encoder)
            self.assertEqual(sync(db, self.chunks, None), (0, 5, 0))

    def test_hnsw_ranking(self):
        with database(self.root) as db:
            search = VectorSearch(db, self.encoder)
            # A tiny table normally favors a scan. Exercise the index explicitly.
            db.execute("SET enable_seqscan = off")
            q = self.reference.vectors[0]
            plan = db.execute("EXPLAIN " + RANK_SQL, (q, q, 3)).fetchall()
            self.assertIn("passages_cosine", str(plan))
            for line in (FOLDER / "docs/questions.txt").read_text(encoding="utf-8").splitlines():
                question = line.split("|", 1)[1]
                expected = self.reference.rank(question)[:3]
                actual = search.rank(question)
                self.assertEqual([c for _, c in actual], [c for _, c in expected])
                np.testing.assert_allclose([s for s, _ in actual], [s for s, _ in expected], atol=1e-5)
