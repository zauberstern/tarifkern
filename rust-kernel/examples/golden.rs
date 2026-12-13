//! Regenerates `golden.json` from the native build: `cargo run --release --example golden > golden.json`.
//! Only run this when the simulation is changed on purpose.
use tarifkern_core::{Household, simulate};

fn main() {
    let cases = [
        (20_261_213_u64, 0.30, 180_000.0, 15_000.0, 10_000_u32),
        (20_261_213, 0.30, 180_000.0, 50_000.0, 10_000),
        (1, 1.75, 42_000.0, 100_000.0, 10_000),
    ];
    let rendered: Vec<String> = cases
        .iter()
        .map(|&(seed, claims_per_year, mean_claim_cents, deductible_cents, paths)| {
            let loss = simulate(seed, Household { claims_per_year, mean_claim_cents, deductible_cents }, paths);
            format!(
                "    {{\"seed\": {seed}, \"claimsPerYear\": {claims_per_year}, \"meanClaimCents\": {mean_claim_cents}, \"deductibleCents\": {deductible_cents}, \"paths\": {paths}, \"expected\": [{}, {}, {}]}}",
                loss.mean_cents, loss.var95_cents, loss.cvar95_cents
            )
        })
        .collect();
    println!("{{\n  \"cases\": [\n{}\n  ]\n}}", rendered.join(",\n"));
}
