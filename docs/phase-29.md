# Phase 29 · Access and reliability

Local mode listens on loopback, checks request origins and accepts trusted local users without a password. Never expose the local command directly to the internet.

Hosted mode requires a single owner password over HTTPS. The public health endpoint reports readiness without returning user data. Writes require the configured frontend origin. API responses disable caching and MIME sniffing. The workspace displays a hosted data notice. Use a dedicated browser profile because saved chats and exports retain excerpts independently of the server.

The tests exercise invalid credentials, missing origins, unsuccessful generation, model rate limits, restored uploads and a mobile citation flow. The external provider is mocked in automated tests. Hosted mode is a single-owner portfolio configuration. It does not isolate multiple users or provide a production security audit.
