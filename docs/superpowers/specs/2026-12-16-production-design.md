# TarifKern in production: design

## Intent
Put TarifKern on the public internet with a CI/CD pipeline that an experienced engineering reviewer would read and respect: every gate runs on every push, the image that ships is the image that was tested, it is signed and traceable to its commit, a bad deploy rolls itself back, and the whole thing is one workflow file a reviewer can read in five minutes.

**Goals**
- Public repository `zauberstern/tarifkern`; the pipeline is visible in the Actions tab.
- One push to `main` → verified → image built once → signed → deployed → checked live → rolled back if the check fails.
- The live site at `https://<host>` with real TLS, the full app incl. streamed quotes, the 3D house and the chaos drawer.
- Visitors cannot affect each other: chaos switches are per visitor.

**Non-goals**: Kubernetes, Terraform, multiple environments, autoscaling, a second region, a managed database, observability stacks. One server is the right size for a showcase.

**Anti-goals** (failure even if it works): a pipeline longer than the app's own Makefile; secrets in the repository or in workflow logs; a deploy that can leave the site down without anyone noticing; one visitor's chaos switch breaking the demo for everyone else.

## Approaches considered
1. **One VM, Docker Compose, deploy over SSH (chosen).** The production stack already exists as `compose.prod.yaml` and `prod.Dockerfile`; CI builds the image once, pushes it to GHCR, and the server pulls that exact digest. Cheap (~€8/month), transparent, and every step is readable.
2. **Managed platform (Fly.io / Render).** Less server work, but six cooperating processes (app, carriers, 4 workers, outbox, Postgres, Valkey, Mercure inside FrankenPHP) map poorly onto them, and the image would be rebuilt by the platform rather than shipped as tested.
3. **Kubernetes (k3s) on the VM.** Impressive on paper, but it is infrastructure for its own sake and contradicts "streamlined".

## Pipeline (`.github/workflows/pipeline.yml`, replaces `verify.yml`)
Triggers: push to `main`, pull requests. Deploy only on `main`.

| Job | Runs | Needs |
|---|---|---|
| `static` | `make arch static audit invariants` | — |
| `test` | `make test gates` (PHP unit + PostgreSQL integration, vitest, cargo) | — |
| `mutation` | `make mutation` (Domain MSI ≥ 95) | — |
| `e2e` | `make e2e` (Playwright at 390/768/1440, one worker: the 3D scene renders in software on runners) | — |
| `image` | WASM + frontend build, `prod.Dockerfile` → `ghcr.io/zauberstern/tarifkern:<sha>`, SBOM and SLSA provenance, `actions/attest-build-provenance` (keyless Sigstore) | static, test, mutation, e2e |
| `deploy` | environment `production` (URL shown on the run): SSH to the server, pull `<sha>` by digest, `docker compose up -d --wait`, live smoke test, roll back to the previous digest on failure | image, main only |

- The four check jobs run in parallel; shared setup (toolchains, data cache, `make data seed`) is one composite action so the workflow stays short.
- Actions are pinned to commit SHAs; Dependabot keeps them and the three package ecosystems current (weekly, grouped).
- Workflow permissions are least privilege per job (`packages: write` only for `image`, `id-token: write` + `attestations: write` for signing).

**Live smoke test** (`ops/smoke.sh`, also runnable by hand): health endpoint answers; a quote search for PLZ 60311 streams at least one quote and `quote_complete` through Mercure within 10 s; the home page and the house assets return 200 with the CSP header. Failure → previous digest is brought back up and the job fails red.

## Server
- Hetzner Cloud CPX21 (3 vCPU, 4 GB), Nuremberg, Ubuntu 24.04. Hetzner Cloud firewall: 22, 80, 443 in.
- Prepared once by `ops/server-setup.sh` (idempotent, run over SSH): Docker Engine + Compose plugin, a `deploy` user in the docker group with only the CI key, password SSH off, unattended security upgrades, swap file, `/srv/tarifkern` holding `compose.prod.yaml`, `init.sql` and `.env.prod`.
- Secrets are generated **on the server** (`make prod-secrets` logic) and never leave it. GitHub holds only: the deploy SSH key, the host, and the host key fingerprint.
- Images come from public GHCR; no registry credentials on the server.

## Changes to the production stack
- **TLS edge**: a `caddy` service in `compose.prod.yaml` terminates TLS for `${PUBLIC_HOST}` (automatic Let's Encrypt), adds HSTS, and proxies to `app:80`; only it publishes ports 80/443. `PUBLIC_ORIGIN=https://${PUBLIC_HOST}`, `MERCURE_COOKIE_NAME=__Secure-mercure_access_token`. Long-lived Mercure streams must not be buffered or timed out by the edge.
- **Hostname**: until a domain is bought, `PUBLIC_HOST=<ipv4-with-dashes>.sslip.io` (a public wildcard DNS that resolves to the IP, so Let's Encrypt works). Switching to a real domain later is one value in `.env.prod` plus an A record.
- **Valkey** requires a password; **resource limits** on every service so a runaway worker cannot starve Postgres; `restart: unless-stopped` stays.
- **Image tag** comes from `IMAGE` in `.env.prod`/the deploy step instead of the local `tarifkern-backend:prod`, so local `make prod-up` keeps working.
- **Seed data**: the `image` job's data step produces `seed/out/*.sql`; deploy loads the catalogue and public data only when their digest differs from the one recorded in the database (first deploy, or a changed pipeline). Raw downloaded data never leaves CI.

## Per-visitor chaos (`APP_CHAOS=1` in production)
- A visitor gets an opaque random id in an HttpOnly, Secure, SameSite=Strict cookie the first time they open the chaos drawer; no personal data.
- Switches are stored per visitor and carrier with a 30-minute TTL; the drawer and `PUT /api/v1/chaos/{carrier}` act only on the caller's own switches.
- A visitor's quote searches and binds carry their switches to the simulated carriers; a search with any switch on bypasses the shared quote cache and singleflight, so a chaotic result is never served to someone else.
- Rate limits on the chaos endpoint like the other POST routes.
- Tests: two visitors, one sets `flaky` on a carrier, the other still gets that carrier's quotes; switches expire; the existing chaos e2e still passes.

## Left to the builder
Exact job splitting of `make` targets if a target needs the stack differently; Caddy edge config details; how the deploy step records the previous digest (file on the server is fine); smoke-test tooling (bash + curl is fine).

## Verification
`make verify` green locally; the first pipeline run green on GitHub; the live URL serves the five-minute walkthrough from the README end to end, incl. chaos in two browsers at once; a deliberately broken deploy (smoke test pointed at a wrong path on a branch run) rolls back.
