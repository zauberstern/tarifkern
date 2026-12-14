//! Regenerates `golden.json` from the native build: `cargo run --release --example golden > golden.json`.
//! Only run this when the simulation is changed on purpose.
use tarifkern_core::{Peril, simulate_menu, simulate_years};

type Perils = &'static [(f64, f64, f64)];
type Case = (u64, Perils, &'static [f64], u32);
type YearCase = (u64, Perils, u32);

fn main() {
    let cases: [Case; 3] = [
        // A Hausrat household: burglary, tap water, fire.
        (
            20_261_213,
            &[
                (0.02, 450_000.0, 0.7),
                (0.05, 220_000.0, 1.2),
                (0.004, 2_500_000.0, 0.5),
            ],
            &[0.0, 15_000.0, 30_000.0, 50_000.0],
            10_000,
        ),
        // Exponential claims, frequent.
        (
            1,
            &[(1.75, 42_000.0, 1.0)],
            &[10_000.0, 100_000.0, 1_000_000.0],
            10_000,
        ),
        // Heavy tail (shape well below 1) next to near-constant claims (large shape).
        (
            987_654_321,
            &[(0.3, 180_000.0, 0.25), (0.6, 30_000.0, 25.0)],
            &[25_000.0, 50_000.0, 100_000.0, 250_000.0],
            10_000,
        ),
    ];
    let list = |values: Vec<String>| format!("[{}]", values.join(", "));
    let rendered: Vec<String> = cases
        .iter()
        .map(|&(seed, perils, deductibles, paths)| {
            let typed: Vec<Peril> = perils
                .iter()
                .map(|&(claims_per_year, mean_claim_cents, shape)| Peril { claims_per_year, mean_claim_cents, shape })
                .collect();
            let losses = simulate_menu(seed, &typed, deductibles, paths);
            format!(
                "    {{\"seed\": {seed}, \"perils\": {}, \"deductibles\": {}, \"paths\": {paths}, \"expected\": {}}}",
                list(perils.iter().map(|(r, m, s)| format!("[{r}, {m}, {s}]")).collect()),
                list(deductibles.iter().map(f64::to_string).collect()),
                list(losses.iter().map(|l| format!("[{}, {}, {}]", l.mean_cents, l.var95_cents, l.cvar95_cents)).collect()),
            )
        })
        .collect();
    // Claim events, as played back on the house: a Hausrat household over ten and over 200 years.
    let year_cases: [YearCase; 2] = [
        (
            20_261_214,
            &[
                (0.02, 450_000.0, 0.7),
                (0.05, 220_000.0, 1.2),
                (0.004, 2_500_000.0, 0.5),
            ],
            10,
        ),
        (7, &[(0.3, 180_000.0, 0.25), (0.6, 30_000.0, 25.0)], 200),
    ];
    let years: Vec<String> = year_cases
        .iter()
        .map(|&(seed, perils, years)| {
            let typed: Vec<Peril> = perils
                .iter()
                .map(|&(claims_per_year, mean_claim_cents, shape)| Peril {
                    claims_per_year,
                    mean_claim_cents,
                    shape,
                })
                .collect();
            let events = simulate_years(seed, &typed, years);
            format!(
                "    {{\"seed\": {seed}, \"perils\": {}, \"years\": {years}, \"expected\": {}}}",
                list(
                    perils
                        .iter()
                        .map(|(r, m, s)| format!("[{r}, {m}, {s}]"))
                        .collect()
                ),
                list(
                    events
                        .iter()
                        .map(|e| format!("[{}, {}, {}, {}]", e.year, e.day, e.peril, e.claim_cents))
                        .collect()
                ),
            )
        })
        .collect();
    println!(
        "{{\n  \"cases\": [\n{}\n  ],\n  \"years\": [\n{}\n  ]\n}}",
        rendered.join(",\n"),
        years.join(",\n")
    );
}
