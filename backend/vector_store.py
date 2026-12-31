"""Index the current JSON snapshot and search it using PostgreSQL + pgvector."""

import json
from hashlib import sha256

from local_postgres import database
from process_documents import OUTPUT
from semantic import Encoder, FILES, QUERY_PREFIX

MODEL_ID = ":".join(FILES.values())
RANK_SQL = """
    SELECT source, page, number, body, 1 - (embedding <=> %s) AS similarity
    FROM passages
    ORDER BY embedding <=> %s
    LIMIT %s
"""


def sync(db, chunks, encoder):
    """Replace the collection atomically, reusing unchanged embeddings."""
    if not isinstance(chunks, list) or not chunks:
        raise ValueError("Empty or invalid snapshot. Existing index kept.")
    current = {}
    for c in chunks:
        key = (c["source"], c["page"], c["number"])
        body = c["text"]
        if key in current or not body.strip():
            raise ValueError("Duplicate passage key or blank text. Existing index kept.")
        current[key] = (body, sha256(body.encode()).hexdigest())

    with db.transaction():
        db.execute("""
            CREATE TABLE IF NOT EXISTS passages (
                source text NOT NULL, page int CHECK (page > 0),
                number int CHECK (number > 0), body text NOT NULL,
                digest text NOT NULL, encoder text NOT NULL,
                embedding vector(384) NOT NULL,
                PRIMARY KEY (source, page, number)
            )
        """)
        saved = {(s,p,n): (digest, model) for s,p,n,digest,model in db.execute(
            "SELECT source,page,number,digest,encoder FROM passages")}
        stale = saved.keys() - current.keys()
        changed = [key for key, (_, digest) in current.items()
                   if saved.get(key) != (digest, MODEL_ID)]
        with db.cursor() as cur:
            cur.executemany("DELETE FROM passages WHERE source=%s AND page=%s AND number=%s", stale)
            for start in range(0, len(changed), 64):
                keys = changed[start:start + 64]
                vectors = encoder.encode([current[key][0] for key in keys])
                cur.executemany("""
                    INSERT INTO passages VALUES (%s,%s,%s,%s,%s,%s,%s)
                    ON CONFLICT (source,page,number) DO UPDATE SET
                        body=excluded.body, digest=excluded.digest,
                        encoder=excluded.encoder, embedding=excluded.embedding
                """, [(*key, *current[key], MODEL_ID, vec)
                      for key, vec in zip(keys, vectors, strict=True)])
        db.execute("""CREATE INDEX IF NOT EXISTS passages_cosine
                      ON passages USING hnsw (embedding vector_cosine_ops)""")
        if changed or stale:
            db.execute("ANALYZE passages")
    return len(changed), len(current) - len(changed), len(stale)


class VectorSearch:
    def __init__(self, db, encoder):
        self.db = db
        self.encoder = encoder
        if not db.execute("SELECT to_regclass('passages')").fetchone()[0]:
            raise ValueError("No index yet. Run vector_store.py first.")
        self.count, compatible = db.execute(
            "SELECT count(*), bool_and(encoder=%s) FROM passages", (MODEL_ID,)
        ).fetchone()
        if not compatible:
            raise ValueError("Rebuild the index with vector_store.py.")

    def passages(self):
        rows = self.db.execute("SELECT source,page,number,body FROM passages ORDER BY source,page,number")
        return [dict(source=s, page=p, number=n, text=t) for s, p, n, t in rows]

    def rank(self, question, limit=3, *, sources=None):
        if not question.strip():
            return []
        query = self.encoder.encode([QUERY_PREFIX + question])[0]
        if sources is None:
            rows = self.db.execute(RANK_SQL, (query, query, limit))
        else:
            # Rank the subset exactly. Filtering global HNSW hits after LIMIT
            # can lose every relevant passage in a small document.
            rows = self.db.execute("""
                WITH chosen AS MATERIALIZED (
                    SELECT source, page, number, body, embedding
                    FROM passages WHERE source = ANY(%s)
                )
                SELECT source, page, number, body, 1 - (embedding <=> %s) AS similarity
                FROM chosen ORDER BY similarity DESC, source, page, number LIMIT %s
            """, (list(sources), query, limit))
        return [(score, {"source": source, "page": page, "number": number, "text": text})
                for source, page, number, text, score in rows]


if __name__ == "__main__":
    if not OUTPUT.is_file():
        raise SystemExit("Run process_documents.py first.")
    snapshot = json.loads(OUTPUT.read_text(encoding="utf-8"))
    with database() as db:
        updated, reused, removed = sync(db, snapshot, Encoder())
    print(f"Embedded {updated} | Reused {reused} | Removed {removed}")
