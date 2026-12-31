import json
import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

from api import create_app
from hosted import generate


class HostingTests(unittest.TestCase):
    @patch("api.HOSTED", True)
    @patch.dict(os.environ, WEB_ORIGIN="https://web.example", RENDER_EXTERNAL_HOSTNAME="api.example",
                WORKSPACE_PASSWORD="x"*32)
    def test_access(self):
        client = TestClient(create_app(), base_url="https://api.example")
        self.assertEqual(client.get("/health").status_code, 200)
        self.assertEqual(client.get("/api/documents").status_code, 401)
        client.auth = ("owner", "x"*32)
        self.assertEqual(client.get("/openapi.json").status_code, 200)
        self.assertEqual(client.post("/api/search", json={}).status_code, 403)
        self.assertEqual(client.post("/api/search", json={}, headers={"Origin":"https://web.example"}).status_code, 422)

    @patch.dict(os.environ, GROQ_API_KEY="fixture")
    @patch("hosted.httpx.stream")
    def test_stream(self, stream):
        def event(word, finish=None):
            return "data: " + json.dumps({"choices":[{"delta":{"content":word}, "finish_reason":finish}]})
        response = stream.return_value.__enter__.return_value
        response.iter_lines.return_value = [event("5 "), event("books", "stop"), "data: [DONE]"]
        self.assertEqual("".join(generate("Books?", [{"text":"5 books"}], lambda:False)), "5 books")
        response.iter_lines.return_value = [event("5 "), "data: [DONE]"]
        with self.assertRaises(HTTPException):
            list(generate("Books?", [], lambda:False))
        response.status_code = 429
        with self.assertRaises(HTTPException) as error:
            list(generate("Books?", [], lambda:False))
        self.assertEqual(error.exception.status_code, 429)
