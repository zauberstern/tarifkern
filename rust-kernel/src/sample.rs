//! Random variates built only from `SplitMix64` and `libm`, so every target
//! computes the same bits.
use crate::rng::SplitMix64;

/// Exponential variate with mean 1.
pub fn exponential(rng: &mut SplitMix64) -> f64 {
    -libm::log(rng.next_open01())
}

/// Standard normal variate (Box–Muller, cosine branch).
fn normal(rng: &mut SplitMix64) -> f64 {
    let radius = libm::sqrt(-2.0 * libm::log(rng.next_open01()));
    radius * libm::cos(core::f64::consts::TAU * rng.next_open01())
}

/// Gamma variate with the given shape and scale 1 (mean = shape).
/// Marsaglia and Tsang (2000); for shape below 1 their boost
/// `Gamma(k) = Gamma(k + 1) × U^(1/k)`. `shape` must be positive and finite.
pub fn gamma_variate(rng: &mut SplitMix64, shape: f64) -> f64 {
    if shape < 1.0 {
        let boost = libm::pow(rng.next_open01(), 1.0 / shape);
        return boost * gamma_from_one(rng, shape + 1.0);
    }
    gamma_from_one(rng, shape)
}

fn gamma_from_one(rng: &mut SplitMix64, shape: f64) -> f64 {
    let centre = shape - 1.0 / 3.0;
    let spread = 1.0 / libm::sqrt(9.0 * centre);
    loop {
        let z = normal(rng);
        let root = 1.0 + spread * z;
        if root <= 0.0 {
            continue;
        }
        let cube = root * root * root;
        let accept = libm::log(rng.next_open01());
        if accept < 0.5 * z * z + centre - centre * cube + centre * libm::log(cube) {
            return centre * cube;
        }
    }
}
