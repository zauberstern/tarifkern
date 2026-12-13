//! The samplers against closed-form moments. Tolerances are several standard
//! errors wide at these sample sizes, and the seeds are fixed, so the tests
//! cannot flake.
use tarifkern_core::{Peril, SplitMix64, gamma_variate, simulate_menu};

fn close(got: f64, want: f64, relative: f64) -> bool {
    (got - want).abs() <= want.abs() * relative
}

/// Gamma(k, 1) has mean k and variance k.
#[test]
fn gamma_samples_have_the_mean_and_variance_of_the_distribution() {
    const N: u32 = 400_000;
    for shape in [0.3, 0.7, 1.0, 2.5, 9.0, 40.0] {
        let mut rng = SplitMix64::new(42);
        let draws: Vec<f64> = (0..N).map(|_| gamma_variate(&mut rng, shape)).collect();
        assert!(draws.iter().all(|x| x.is_finite() && *x >= 0.0));
        let mean = draws.iter().sum::<f64>() / f64::from(N);
        let variance = draws.iter().map(|x| (x - mean) * (x - mean)).sum::<f64>() / f64::from(N);
        assert!(close(mean, shape, 0.01), "shape {shape}: mean {mean}");
        assert!(
            close(variance, shape, 0.03),
            "shape {shape}: variance {variance}"
        );
    }
}

/// Without a cap the household retains the whole loss: E = Σ rate × mean.
#[test]
fn uncapped_retained_loss_has_the_compound_poisson_mean() {
    let perils = [
        Peril {
            claims_per_year: 0.4,
            mean_claim_cents: 120_000.0,
            shape: 0.7,
        },
        Peril {
            claims_per_year: 0.1,
            mean_claim_cents: 600_000.0,
            shape: 2.0,
        },
    ];
    let loss = simulate_menu(9, &perils, &[f64::INFINITY], 400_000)[0];
    let want = 0.4 * 120_000.0 + 0.1 * 600_000.0;
    #[allow(clippy::cast_precision_loss)]
    let got = loss.mean_cents as f64;
    assert!(close(got, want, 0.02), "mean {got}, expected {want}");
}

/// For exponential claims (shape 1): E[min(X, d)] = mean × (1 − e^(−d/mean)).
#[test]
fn capped_retained_loss_matches_the_closed_form_for_exponential_claims() {
    let peril = Peril {
        claims_per_year: 0.5,
        mean_claim_cents: 180_000.0,
        shape: 1.0,
    };
    let menu = [15_000.0, 50_000.0, 180_000.0];
    let losses = simulate_menu(4, &[peril], &menu, 400_000);
    for (loss, deductible) in losses.iter().zip(menu) {
        let want = 0.5 * 180_000.0 * (1.0 - (-deductible / 180_000.0_f64).exp());
        #[allow(clippy::cast_precision_loss)]
        let got = loss.mean_cents as f64;
        assert!(
            close(got, want, 0.02),
            "deductible {deductible}: {got} vs {want}"
        );
    }
}

/// With one claim at most mattering, the 95th percentile year is the full
/// deductible once more than 5 % of years have a claim above it.
#[test]
fn the_bad_year_quantile_is_the_deductible_when_claims_are_frequent_enough() {
    let peril = Peril {
        claims_per_year: 0.3,
        mean_claim_cents: 500_000.0,
        shape: 1.0,
    };
    let loss = simulate_menu(2, &[peril], &[15_000.0], 100_000)[0];
    assert_eq!(loss.var95_cents, 15_000);
    assert!(loss.cvar95_cents > 15_000, "some years have two claims");
}
