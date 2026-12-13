-- TarifKern schema. Authoritative; DESIGN.md Stage 3 explains the choices.
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Tariff catalogue (simulated carriers, fictional names)
CREATE TABLE carrier_tariffs (
    tariff_id             text PRIMARY KEY,
    carrier_code          text NOT NULL,
    carrier_name          text NOT NULL,
    product_line          text NOT NULL CHECK (product_line IN ('hausrat', 'wohngebaeude', 'privathaftpflicht')),
    tier                  text NOT NULL CHECK (tier IN ('basis', 'komfort', 'premium')),
    tax_regime            text NOT NULL CHECK (tax_regime IN ('standard', 'hausrat', 'gebaeude', 'feuer')),
    -- hausrat, wohngebaeude: per m² living area and year; privathaftpflicht: per year
    base_rate_cents       bigint NOT NULL CHECK (base_rate_cents > 0),
    deductible_menu_cents bigint[] NOT NULL CHECK (cardinality(deductible_menu_cents) > 0),
    -- premium factor per menu entry, in basis points; never rises with the deductible (INV-03)
    deductible_factor_bp  integer[] NOT NULL CHECK (cardinality(deductible_factor_bp) = cardinality(deductible_menu_cents)),
    -- sum insured per m² from which the carrier waives the underinsurance objection (§ 75 VVG)
    underinsurance_waiver_cents_per_sqm bigint NOT NULL DEFAULT 65000 CHECK (underinsurance_waiver_cents_per_sqm > 0),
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

-- 4. Binding attempts: idempotency, retries, failures (ADR 0003). Each row carries what the
--    outbox worker needs to bind, so a failed attempt never has to touch the ledger.
CREATE SEQUENCE binding_fencing_seq;

CREATE TABLE policy_binding_attempts (
    attempt_id         uuid PRIMARY KEY DEFAULT uuidv7(),
    idempotency_key    uuid NOT NULL UNIQUE,
    payload_hash       bytea NOT NULL,
    snapshot_id        uuid NOT NULL REFERENCES quote_snapshots (snapshot_id),
    policyholder_id    uuid NOT NULL,
    tariff_id          text NOT NULL REFERENCES carrier_tariffs (tariff_id),
    coverage_line      text NOT NULL CHECK (coverage_line IN ('hausrat', 'wohngebaeude', 'privathaftpflicht')),
    valid_period       daterange NOT NULL CHECK (NOT isempty(valid_period)),
    risk_location_hash bytea NOT NULL CHECK (octet_length(risk_location_hash) = 32),
    status             text NOT NULL CHECK (status IN ('INITIATED', 'CARRIER_PENDING', 'BOUND', 'FAILED')),
    failure_reason     text,
    carrier_reference  text,
    fencing_token      bigint NOT NULL DEFAULT 0,
    version            integer NOT NULL DEFAULT 1,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    CHECK ((status = 'FAILED') = (failure_reason IS NOT NULL))
);
CREATE INDEX idx_attempts_holder ON policy_binding_attempts (policyholder_id, created_at DESC);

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
-- The wallet finds the record of the session a contract was taken out in.
CREATE INDEX advisory_bind_decisions ON advisory_audit_events ((payload_json->'data'->>'attemptId'))
    WHERE event_type = 'BIND_DECISION';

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
-- A rule is data: a condition over the facts of a claim, an effect, and the
-- clauses it rests on. `citations` is [{clauseId, anchor}]; the anchor is a
-- short phrase that must occur in the clause (checked for every verdict, INV-10).
CREATE TABLE sbvr_rules (
    rule_id       text PRIMARY KEY,
    tariff_id     text NOT NULL REFERENCES carrier_tariffs (tariff_id),
    peril_code    text NOT NULL,
    kind          text NOT NULL CHECK (kind IN ('COVER', 'EXCLUSION', 'SUBLIMIT', 'REDUCTION')),
    condition_ast jsonb NOT NULL,
    effect        jsonb NOT NULL,
    citations     jsonb NOT NULL CHECK (jsonb_typeof(citations) = 'array' AND jsonb_array_length(citations) > 0)
);
CREATE INDEX idx_sbvr_tariff_peril ON sbvr_rules (tariff_id, peril_code);

-- What a tariff agrees beyond the model wording (limits, waivers, extra perils).
CREATE TABLE tariff_clauses (
    clause_id     text PRIMARY KEY,
    tariff_id     text NOT NULL REFERENCES carrier_tariffs (tariff_id),
    product_line  text NOT NULL CHECK (product_line IN ('hausrat', 'wohngebaeude', 'privathaftpflicht')),
    document      text NOT NULL,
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

-- 9. Public reference data (loaded from seed/out/*.sql; sources in scripts/data_manifest.toml)
CREATE TABLE public_reference_bafin_complaints (
    year         smallint NOT NULL,
    line         text NOT NULL CHECK (line IN ('hausrat', 'wohngebaeude', 'privathaftpflicht')),
    insurer_no   text NOT NULL,
    insurer_name text NOT NULL,
    contracts    bigint CHECK (contracts >= 0),          -- NULL where BaFin states "k.A."
    complaints   integer NOT NULL CHECK (complaints >= 0),
    PRIMARY KEY (year, line, insurer_no)
);

CREATE TABLE public_reference_burglary (
    year           smallint NOT NULL,
    district_key   char(5) NOT NULL,
    district_name  text NOT NULL,
    district_type  text NOT NULL,
    cases          integer NOT NULL CHECK (cases >= 0),
    cases_per_100k numeric(10, 2) NOT NULL CHECK (cases_per_100k >= 0),
    PRIMARY KEY (year, district_key)
);

-- Relative heavy-rain class from KOSTRA-DWD-2020. Not a ZÜRS zone.
CREATE TABLE public_reference_plz_rain (
    plz           char(5) PRIMARY KEY CHECK (plz ~ '^[0-9]{5}$'),
    kostra_index  integer NOT NULL,
    mm_60min_100y numeric(6, 1) NOT NULL CHECK (mm_60min_100y > 0),
    rain_class    smallint NOT NULL CHECK (rain_class BETWEEN 1 AND 4)
);

-- One row per PLZ: district (GeoNames vote), burglary rate (BKA, by district), Zensus 2022 aggregates
-- from the 1 km cells whose centre lies in the PLZ polygon. Zensus columns are NULL where no cell matched.
CREATE TABLE public_reference_plz_profile (
    plz               char(5) PRIMARY KEY CHECK (plz ~ '^[0-9]{5}$'),
    district_key      char(5) NOT NULL,
    rain_class        smallint NOT NULL CHECK (rain_class BETWEEN 1 AND 4),
    burglary_per_100k numeric(10, 2) NOT NULL CHECK (burglary_per_100k >= 0),
    burglary_quintile smallint NOT NULL CHECK (burglary_quintile BETWEEN 1 AND 5),
    share_pre1949     numeric(4, 3) CHECK (share_pre1949 BETWEEN 0 AND 1),
    dominant_heating  text,
    mean_rent_sqm     numeric(6, 2) CHECK (mean_rent_sqm > 0)
);

-- Model wordings in sub-section chunks. `lexemes_extra` holds the parts of
-- German compounds and the question the section answers (ADR 0006, 0008).
CREATE TABLE public_reference_gdv_clauses (
    clause_id     text PRIMARY KEY,
    document      text NOT NULL,
    product_line  text NOT NULL CHECK (product_line IN ('hausrat', 'wohngebaeude', 'privathaftpflicht')),
    section_ref   text NOT NULL,
    verbatim_text text NOT NULL,
    lexemes_extra text NOT NULL DEFAULT '',
    search_vector tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('german', verbatim_text), 'B') ||
        setweight(to_tsvector('german', lexemes_extra), 'C')
    ) STORED,
    embedding     halfvec(384)
);
CREATE INDEX idx_gdv_clauses_fts ON public_reference_gdv_clauses USING gin (search_vector);

-- Statute text the rules cite (official works, § 5 UrhG). Applies to every line.
CREATE TABLE public_reference_statutes (
    clause_id     text PRIMARY KEY,
    document      text NOT NULL,
    section_ref   text NOT NULL,
    verbatim_text text NOT NULL,
    source_url    text NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS (setweight(to_tsvector('german', verbatim_text), 'B')) STORED
);

-- Everything a verdict may cite and a search may find. `tariff_id` is NULL for
-- text that applies to every tariff of the line, `product_line` is NULL for statutes.
CREATE VIEW clause_corpus AS
    SELECT clause_id, NULL::text AS tariff_id, product_line, document, section_ref, verbatim_text, search_vector, embedding
    FROM public_reference_gdv_clauses
    UNION ALL
    SELECT clause_id, NULL, NULL, document, section_ref, verbatim_text, search_vector, NULL::halfvec(384)
    FROM public_reference_statutes
    UNION ALL
    SELECT clause_id, tariff_id, product_line, document, section_ref, verbatim_text, search_vector, embedding
    FROM tariff_clauses;

-- In how many clauses each word stem occurs: rare words weigh more in a search,
-- and a typed compound is matched against the stems it starts or ends with.
-- Refreshed by `make seed`.
CREATE MATERIALIZED VIEW clause_lexicon AS
    SELECT word AS lexeme, ndoc FROM ts_stat('SELECT search_vector FROM public.clause_corpus')
    WITH NO DATA;
CREATE UNIQUE INDEX idx_clause_lexicon ON clause_lexicon (lexeme);

CREATE TABLE public_reference_building_index (
    year               smallint PRIMARY KEY,
    anpassungsfaktor   numeric(6, 2) NOT NULL,
    neuwertfaktor      numeric(6, 1) NOT NULL,
    baupreisindex_1914 numeric(8, 1) NOT NULL,
    source_quality     text NOT NULL CHECK (source_quality IN ('primary', 'secondary')),
    source_url         text NOT NULL
);
