-- TarifKern schema. Authoritative; DESIGN.md Stage 3 explains the choices.
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Tariff catalogue (simulated carriers, fictional names)
CREATE TABLE carrier_tariffs (
    tariff_id             text PRIMARY KEY,
    carrier_code          text NOT NULL,
    product_line          text NOT NULL CHECK (product_line IN ('hausrat', 'wohngebaeude', 'privathaftpflicht')),
    tier                  text NOT NULL CHECK (tier IN ('basis', 'komfort', 'premium')),
    tax_regime            text NOT NULL CHECK (tax_regime IN ('standard', 'hausrat', 'gebaeude', 'feuer')),
    base_rate_cents       bigint NOT NULL CHECK (base_rate_cents > 0),
    deductible_menu_cents bigint[] NOT NULL CHECK (cardinality(deductible_menu_cents) > 0),
    coverage_json         jsonb NOT NULL,
    exclusions_json       jsonb NOT NULL,
    version               integer NOT NULL DEFAULT 1
);
CREATE INDEX idx_tariffs_line_carrier ON carrier_tariffs (product_line, carrier_code);

-- 2. Personal data lives here and nowhere else (ADR 0004)
CREATE TABLE policyholders (
    policyholder_id uuid PRIMARY KEY DEFAULT uuidv7(),
    pii_json        jsonb NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now()
);

-- 3. Quote snapshots: written only inside the bind transaction (ADR 0005)
CREATE TABLE quote_snapshots (
    snapshot_id       uuid PRIMARY KEY DEFAULT uuidv7(),
    quote_token_hash  bytea NOT NULL UNIQUE,
    tariff_id         text NOT NULL REFERENCES carrier_tariffs (tariff_id),
    risk_profile_json jsonb NOT NULL,
    net_cents         bigint NOT NULL CHECK (net_cents >= 0),
    vers_tax_cents    bigint NOT NULL CHECK (vers_tax_cents >= 0),
    fire_tax_cents    bigint NOT NULL CHECK (fire_tax_cents >= 0),
    gross_cents       bigint NOT NULL CHECK (gross_cents = net_cents + vers_tax_cents + fire_tax_cents),
    deductible_cents  bigint NOT NULL CHECK (deductible_cents >= 0),
    explain_tree_json jsonb NOT NULL,
    warnings_json     jsonb NOT NULL,
    created_at        timestamptz NOT NULL DEFAULT now()
);

-- 4. Binding attempts: idempotency, retries, failures (ADR 0003)
CREATE TABLE policy_binding_attempts (
    attempt_id      uuid PRIMARY KEY DEFAULT uuidv7(),
    idempotency_key uuid NOT NULL UNIQUE,
    payload_hash    bytea NOT NULL,
    snapshot_id     uuid NOT NULL REFERENCES quote_snapshots (snapshot_id),
    policyholder_id uuid NOT NULL,
    status          text NOT NULL CHECK (status IN ('INITIATED', 'CARRIER_PENDING', 'BOUND', 'FAILED')),
    failure_reason  text,
    fencing_token   bigint NOT NULL DEFAULT 0,
    version         integer NOT NULL DEFAULT 1,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

-- 5. Active policies: bound contracts only; temporal double-insurance guard (§ 78 VVG)
CREATE TABLE active_policies (
    policy_id          uuid PRIMARY KEY DEFAULT uuidv7(),
    attempt_id         uuid NOT NULL UNIQUE REFERENCES policy_binding_attempts (attempt_id),
    policyholder_id    uuid NOT NULL,
    risk_location_hash bytea NOT NULL,
    coverage_line      text NOT NULL CHECK (coverage_line IN ('hausrat', 'wohngebaeude', 'privathaftpflicht')),
    valid_period       daterange NOT NULL,
    policy_number      text NOT NULL UNIQUE,
    net_cents          bigint NOT NULL CHECK (net_cents >= 0),
    vers_tax_cents     bigint NOT NULL CHECK (vers_tax_cents >= 0),
    fire_tax_cents     bigint NOT NULL CHECK (fire_tax_cents >= 0),
    gross_cents        bigint NOT NULL CHECK (gross_cents = net_cents + vers_tax_cents + fire_tax_cents),
    created_at         timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_no_double_insurance
        UNIQUE (policyholder_id, risk_location_hash, coverage_line, valid_period WITHOUT OVERLAPS)
);

-- 6. Hash-chained advisory record; payloads hold references, never personal data
CREATE TABLE advisory_audit_events (
    event_id     uuid PRIMARY KEY DEFAULT uuidv7(),
    session_id   uuid NOT NULL,
    seq_no       integer NOT NULL CHECK (seq_no > 0),
    event_type   text NOT NULL,
    payload_json jsonb NOT NULL,
    prev_hash    bytea NOT NULL,
    event_hash   bytea NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (session_id, seq_no)
);

-- 7. Transactional outbox
CREATE TABLE outbox_events (
    outbox_id       uuid PRIMARY KEY DEFAULT uuidv7(),
    aggregate_id    uuid NOT NULL,
    event_type      text NOT NULL,
    payload_json    jsonb NOT NULL,
    status          text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSED', 'DEAD_LETTER')),
    attempts        smallint NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_outbox_pending ON outbox_events (next_attempt_at, outbox_id) WHERE status = 'PENDING';

-- 8. Rules and clauses. Exact vector scan, no HNSW yet (ADR 0006).
CREATE TABLE sbvr_rules (
    rule_id          text PRIMARY KEY,
    tariff_id        text NOT NULL REFERENCES carrier_tariffs (tariff_id),
    peril_code       text NOT NULL,
    condition_ast    jsonb NOT NULL,
    sublimit_cents   bigint,
    waiting_days     smallint NOT NULL DEFAULT 0,
    cited_clause_ids text[] NOT NULL
);
CREATE INDEX idx_sbvr_tariff_peril ON sbvr_rules (tariff_id, peril_code);

CREATE TABLE tariff_clauses (
    clause_id     text PRIMARY KEY,
    tariff_id     text NOT NULL REFERENCES carrier_tariffs (tariff_id),
    product_line  text NOT NULL CHECK (product_line IN ('hausrat', 'wohngebaeude', 'privathaftpflicht')),
    section_ref   text NOT NULL,
    verbatim_text text NOT NULL,
    lexemes_extra text NOT NULL DEFAULT '',
    search_vector tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('german', section_ref), 'A') ||
        setweight(to_tsvector('german', verbatim_text), 'B') ||
        setweight(to_tsvector('german', lexemes_extra), 'C')
    ) STORED,
    embedding     halfvec(384)
);
CREATE INDEX idx_clauses_tariff ON tariff_clauses (tariff_id);
CREATE INDEX idx_clauses_fts    ON tariff_clauses USING gin (search_vector);
CREATE INDEX idx_clauses_trgm   ON tariff_clauses USING gin (section_ref gin_trgm_ops);
