//! Household loss simulation.
//!
//! One year of claims is a sum of independent compound Poisson processes,
//! one per peril: the number of claims is Poisson(`claims_per_year`), each
//! claim size is Gamma with mean `mean_claim_cents` and the given `shape`
//! (shape 1 is exponential; below 1 means many small claims and a few very
//! large ones). The household pays `min(claim, deductible)` per claim. The
//! kernel simulates many years and reports what the household retains under
//! each deductible of a menu, on the same simulated years.
//!
//! Determinism contract (DESIGN INV-04): integer PRNG, `libm` for every
//! transcendental function, total ordering for the sort. The same seed and
//! input give the same bits on every target.

mod rng;
mod sample;

pub use rng::SplitMix64;
pub use sample::gamma_variate;

/// More claims per year than this are simulated as this many, so no input
/// can make a run endless.
pub const MAX_CLAIMS_PER_YEAR: f64 = 50.0;

/// One cause of loss.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Peril {
    pub claims_per_year: f64,
    pub mean_claim_cents: f64,
    /// Gamma shape of the claim size; the coefficient of variation is `1/sqrt(shape)`.
    pub shape: f64,
}

impl Peril {
    fn is_usable(&self) -> bool {
        let positive = |x: f64| x.is_finite() && x > 0.0;
        positive(self.claims_per_year) && positive(self.mean_claim_cents) && positive(self.shape)
    }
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

/// Simulates `paths` independent years and values every deductible of the
/// menu on those same years. Returns one result per deductible, in order.
///
/// Perils with a rate, mean or shape that is not a positive finite number
/// are ignored; a deductible that is not positive retains nothing;
/// `f64::INFINITY` as a deductible means no cover at all.
#[must_use]
pub fn simulate_menu(
    seed: u64,
    perils: &[Peril],
    deductibles_cents: &[f64],
    paths: u32,
) -> Vec<RetainedLoss> {
    let perils: Vec<Peril> = perils.iter().copied().filter(Peril::is_usable).collect();
    let caps: Vec<f64> = deductibles_cents
        .iter()
        .map(|&d| if d > 0.0 { d } else { 0.0 })
        .collect();

    let mut rng = SplitMix64::new(seed);
    let mut years: Vec<Vec<f64>> = caps
        .iter()
        .map(|_| Vec::with_capacity(paths as usize))
        .collect();
    let mut retained = vec![0.0; caps.len()];
    for _ in 0..paths {
        retained.fill(0.0);
        for peril in &perils {
            one_year_of(&mut rng, *peril, &caps, &mut retained);
        }
        for (option, amount) in years.iter_mut().zip(&retained) {
            option.push(*amount);
        }
    }

    years.into_iter().map(summarise).collect()
}

/// One simulated claim, for playing years back event by event.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ClaimEvent {
    /// 0-based year of the run.
    pub year: u32,
    /// 0-based day of that year, 0 to 364.
    pub day: u32,
    /// Index of the peril in the input list.
    pub peril: u32,
    /// Claim size in whole cents, at least 1.
    pub claim_cents: u64,
}

/// Every claim of `years` simulated years, ordered by year, day and peril.
/// Same arrival process and claim sizes as [`simulate_menu`]; an unusable
/// peril produces nothing but keeps its index.
#[must_use]
pub fn simulate_years(seed: u64, perils: &[Peril], years: u32) -> Vec<ClaimEvent> {
    let mut rng = SplitMix64::new(seed);
    let mut events = Vec::new();
    for year in 0..years {
        let first = events.len();
        for (index, peril) in perils.iter().enumerate() {
            if !peril.is_usable() {
                continue;
            }
            let rate = peril.claims_per_year.min(MAX_CLAIMS_PER_YEAR);
            let scale = peril.mean_claim_cents / peril.shape;
            let mut elapsed = 0.0;
            loop {
                elapsed += sample::exponential(&mut rng) / rate;
                if elapsed > 1.0 {
                    break;
                }
                let claim = gamma_variate(&mut rng, peril.shape) * scale;
                events.push(ClaimEvent {
                    year,
                    day: day_of(elapsed),
                    peril: u32::try_from(index).unwrap_or(u32::MAX),
                    claim_cents: to_cents(claim).max(1),
                });
            }
        }
        events[first..].sort_unstable_by_key(|e| (e.day, e.peril, e.claim_cents));
    }
    events
}

#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // 0 < elapsed <= 1
fn day_of(elapsed: f64) -> u32 {
    (libm::floor(elapsed * 365.0) as u32).min(364)
}

/// Adds one year of a peril's claims to what is retained under each cap.
fn one_year_of(rng: &mut SplitMix64, peril: Peril, caps: &[f64], retained: &mut [f64]) {
    let rate = peril.claims_per_year.min(MAX_CLAIMS_PER_YEAR);
    let scale = peril.mean_claim_cents / peril.shape;
    // Claim arrivals: exponential gaps at `rate` until the year is over.
    let mut elapsed = 0.0;
    loop {
        elapsed += sample::exponential(rng) / rate;
        if elapsed > 1.0 {
            return;
        }
        let claim = gamma_variate(rng, peril.shape) * scale;
        for (amount, cap) in retained.iter_mut().zip(caps) {
            *amount += claim.min(*cap);
        }
    }
}

fn summarise(mut years: Vec<f64>) -> RetainedLoss {
    if years.is_empty() {
        return RetainedLoss {
            mean_cents: 0,
            var95_cents: 0,
            cvar95_cents: 0,
        };
    }
    years.sort_unstable_by(f64::total_cmp);
    let n = years.len();
    let tail = &years[((n * 95) / 100).min(n - 1)..];

    RetainedLoss {
        mean_cents: to_cents(mean(&years)),
        var95_cents: to_cents(tail[0]),
        cvar95_cents: to_cents(mean(tail)),
    }
}

#[allow(clippy::cast_precision_loss)] // path counts are far below 2^53
fn mean(values: &[f64]) -> f64 {
    values.iter().sum::<f64>() / values.len() as f64
}

#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // input is non-negative; `as` saturates
fn to_cents(value: f64) -> u64 {
    libm::round(value.max(0.0)) as u64
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use wasm_bindgen::prelude::wasm_bindgen;

    fn perils_of(flat: &[f64]) -> Vec<super::Peril> {
        flat.chunks_exact(3)
            .map(|p| super::Peril {
                claims_per_year: p[0],
                mean_claim_cents: p[1],
                shape: p[2],
            })
            .collect()
    }

    /// Browser entry point. Returns a flat list of `[year, day, peril, claim_cents]`.
    #[wasm_bindgen(js_name = simulateYears)]
    #[must_use]
    pub fn simulate_years_js(seed: u64, perils: &[f64], years: u32) -> Vec<u64> {
        super::simulate_years(seed, &perils_of(perils), years)
            .iter()
            .flat_map(|e| {
                [
                    u64::from(e.year),
                    u64::from(e.day),
                    u64::from(e.peril),
                    e.claim_cents,
                ]
            })
            .collect()
    }

    /// Browser entry point. `perils` is a flat list of
    /// `[claims_per_year, mean_claim_cents, shape]` triples. Returns a flat
    /// list of `[mean, var95, cvar95]` in cents, one triple per deductible.
    #[wasm_bindgen(js_name = simulateMenu)]
    #[must_use]
    pub fn simulate_menu_js(
        seed: u64,
        perils: &[f64],
        deductibles_cents: &[f64],
        paths: u32,
    ) -> Vec<u64> {
        super::simulate_menu(seed, &perils_of(perils), deductibles_cents, paths)
            .iter()
            .flat_map(|loss| [loss.mean_cents, loss.var95_cents, loss.cvar95_cents])
            .collect()
    }
}
