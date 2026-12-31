# Phase 28 · Faster repeat retrieval

The API keeps the last 128 ranked queries in memory. The key combines the exact question and the set of selected documents. Reordering that set reuses the result. Changing the scope creates a separate entry.

On a cache hit the library skips embedding, vector search, keyword retrieval and reranking. Generation still runs for each chat answer. The API validates the requested sources before lookup and returns copies of passages. Successful uploads and removals clear the cache. Restarting the server also clears it.

The lexical index normalizes Unicode compatibility characters, including the nonbreaking hyphen in “e‑books”. This preserves the distinction between “books” and “e-books”.

Run `python -m unittest tests.test_api.ApiTests.test_rank_cache tests.test_grounding` with the virtual environment active. The cache test counts retrieval calls and verifies invalidation after both upload and removal.
