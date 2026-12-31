# Phase 30 · Hosting the workspace

The local app remains the default. The optional hosted configuration uses a Vercel frontend, one Render Docker worker, a dedicated Neon PostgreSQL database with pgvector, and Groq for streamed model responses. The cloud build converts the two retrieval models to int8. Ranking and generated wording may differ from local Qwen.

## Free plans only

Check [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Render Free](https://render.com/docs/free), [Neon Free](https://neon.com/pricing) and [Groq Free](https://console.groq.com/docs/rate-limits) before provisioning. Use personal projects without billable overages. Stop if a checkout, paid upgrade or payment method is required. Sleep, cold starts, resource limits and rate limits can interrupt availability. The free configuration has no uptime guarantee.

## Data boundary

Only the two bundled library PDFs and version fixtures enter the Docker build. Keep sensitive information out of the hosted workspace. Render processes uploaded documents and requests. Neon stores originals, passages and embeddings. Groq receives the resolved question and retrieved text during generation. Browser history and downloaded reports persist separately. Render's local telemetry and feedback log can disappear on restart.

## Provisioning order

1. Create a dedicated empty Neon database and use its direct TLS connection string. Never point the deployment at the local development database or another application's tables.
2. Create a Groq Free API key for the hosted backend. The configured model is `openai/gpt-oss-20b`. Keep the key in Render's secret settings.
3. Import [render.yaml](../render.yaml) as a free blueprint. Set `DATABASE_URL`, `GROQ_API_KEY` and `WEB_ORIGIN`. Use the intended Vercel production HTTPS origin, without a path. Render generates `WORKSPACE_PASSWORD` and supplies `RENDER_EXTERNAL_HOSTNAME`. Use one replica and one worker. Wait for `/health` and verify that anonymous requests to `/api/documents` return 401.
4. Verify the assigned Render hostname. Run `node scripts/configure-host.mjs https://YOUR-SERVICE.onrender.com` from the repository root with the actual hostname. Review and commit the generated `frontend/vercel.json`. This proxies the same-origin API to that service. Never include credentials in the routing file, Git or Vite variables.
5. Import the repository on Vercel Hobby with `frontend` as its root and Vite as the framework. Confirm that the exact production origin matches `WEB_ORIGIN` on Render. Sign in to the API as `owner` with the generated password. Use a private browser session on shared devices and close the session when finished.
6. Verify the browser can list the sample library, stream a cited answer and open its PDF. Test the [multi-tool question](phase-26.md), then upload a public test document and check it after a restart. Remove it when finished. If a free limit blocks a check, pause the rollout.

For a new checkout use the [local quick start](../README.md#quick-start). For an existing pre-30 checkout, stop both servers and move the ignored `model.gguf` to `.models/model.gguf` and `chunks.json` to `data/chunks.json` if those destinations are empty. Keep the checkout path unchanged to reuse the existing Windows database.
