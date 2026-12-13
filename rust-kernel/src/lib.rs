//! Household loss simulation.
//!
//! One year of claims is a compound Poisson process: the number of claims is
//! Poisson(`claims_per_year`), each claim size is exponential with mean
//! `mean_claim_cents`. The household pays `min(claim, deductible)` per claim.
//! The kernel simulates many years and reports what the household retains.
//!
//! Determinism contract (DESIGN INV-04): integer PRNG, `libm` for logarithms,
//! total ordering for the sort. The same seed and input give the same bits on
//! every target.

mod rng;

pub use rng::SplitMix64;

/// What one simulated household faces.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Household {
    pub claims_per_year: f64,
    pub mean_claim_cents: f64,
    pub deductible_cents: f64,
}

/// Retained annual loss in whole cents.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RetainedLoss {
    pub mean_cents: u64,
    /// 95th percentile of annual retained loss.
    pub var95_cents: u64,
    /// Mean of the worst 5% of years.
    pub cvar95_cents: u64,
}

/// Simulates `paths` independent years. `paths` of zero yields all zeros.
#[must_use]
pub fn simulate(seed: u64, household: Household, paths: u32) -> RetainedLoss {
    if paths == 0 {
        return RetainedLoss {
            mean_cents: 0,
            var95_cents: 0,
            cvar95_cents: 0,
        };
    }
    let mut rng = SplitMix64::new(seed);
    let mut years: Vec<f64> = (0..paths)
        .map(|_| retained_in_one_year(&mut rng, household))
        .collect();
    years.sort_unstable_by(f64::total_cmp);

    let n = years.len();
    let tail_start = (n * 95) / 100;
    let tail = &years[tail_start.min(n - 1)..];

    RetainedLoss {
        mean_cents: to_cents(mean(&years)),
        var95_cents: to_cents(tail[0]),
        cvar95_cents: to_cents(mean(tail)),
    }
}

fn retained_in_one_year(rng: &mut SplitMix64, household: Household) -> f64 {
    // Claim arrivals: exponential gaps at rate `claims_per_year` until the year is over.
    let mut elapsed = 0.0;
    let mut retained = 0.0;
    loop {
        elapsed += exponential(rng) / household.claims_per_year;
        if elapsed > 1.0 || !elapsed.is_finite() {
            return retained;
        }
        let claim = exponential(rng) * household.mean_claim_cents;
        retained += claim.min(household.deductible_cents);
    }
}

/// Exponential variate with mean 1.
fn exponential(rng: &mut SplitMix64) -> f64 {
    -libm::log(rng.next_open01())
}

#[allow(clippy::cast_precision_loss)] // path counts are far below 2^53
fn mean(values: &[f64]) -> f64 {
    values.iter().sum::<f64>() / values.len() as f64
}

#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // input is finite and non-negative
fn to_cents(value: f64) -> u64 {
    libm::round(value.max(0.0)) as u64
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use wasm_bindgen::prelude::wasm_bindgen;

    /// Browser entry point. Returns `[mean, var95, cvar95]` in cents.
    #[wasm_bindgen(js_name = simulate)]
    #[must_use]
    pub fn simulate_js(
        seed: u64,
        claims_per_year: f64,
        mean_claim_cents: f64,
        deductible_cents: f64,
        paths: u32,
    ) -> Vec<u64> {
        let household = super::Household {
            claims_per_year,
            mean_claim_cents,
            deductible_cents,
        };
        let loss = super::simulate(seed, household, paths);
        vec![loss.mean_cents, loss.var95_cents, loss.cvar95_cents]
    }
}
