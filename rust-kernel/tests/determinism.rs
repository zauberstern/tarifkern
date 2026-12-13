use tarifkern_core::{Household, RetainedLoss, SplitMix64, simulate};

/// Published reference outputs for seed 1234567.
#[test]
fn splitmix64_matches_the_reference_vectors() {
    let mut rng = SplitMix64::new(1_234_567);
    let got: Vec<u64> = (0..5).map(|_| rng.next_u64()).collect();
    assert_eq!(
        got,
        [
            6_457_827_717_110_365_317,
            3_203_168_211_198_807_973,
            9_817_491_932_198_370_423,
            4_593_380_528_125_082_431,
            16_408_922_859_458_223_821,
        ]
    );
}

#[test]
fn uniform_stays_strictly_inside_the_unit_interval() {
    let mut rng = SplitMix64::new(0);
    assert!(
        (0..100_000)
            .map(|_| rng.next_open01())
            .all(|u| u > 0.0 && u < 1.0)
    );
}

/// The golden file is also checked by the browser build, which is how we know
/// wasm32 and native agree bit for bit.
#[test]
fn simulation_matches_the_shared_golden_values() {
    let golden: serde_json::Value = serde_json::from_str(include_str!("../golden.json")).unwrap();
    let cases = golden["cases"].as_array().unwrap();
    assert!(cases.len() >= 3, "golden.json lost its cases");
    for case in cases {
        let household = Household {
            claims_per_year: case["claimsPerYear"].as_f64().unwrap(),
            mean_claim_cents: case["meanClaimCents"].as_f64().unwrap(),
            deductible_cents: case["deductibleCents"].as_f64().unwrap(),
        };
        let paths = u32::try_from(case["paths"].as_u64().unwrap()).unwrap();
        let got = simulate(case["seed"].as_u64().unwrap(), household, paths);
        let want = RetainedLoss {
            mean_cents: case["expected"][0].as_u64().unwrap(),
            var95_cents: case["expected"][1].as_u64().unwrap(),
            cvar95_cents: case["expected"][2].as_u64().unwrap(),
        };
        assert_eq!(got, want, "case {case}");
    }
}

#[test]
fn a_higher_deductible_never_lowers_what_the_household_retains() {
    let at = |deductible_cents| {
        simulate(
            7,
            Household {
                claims_per_year: 0.3,
                mean_claim_cents: 180_000.0,
                deductible_cents,
            },
            10_000,
        )
    };
    let (low, high) = (at(15_000.0), at(50_000.0));
    assert!(high.mean_cents >= low.mean_cents);
    assert!(high.cvar95_cents >= low.cvar95_cents);
}

#[test]
fn zero_deductible_and_zero_paths_retain_nothing() {
    let household = Household {
        claims_per_year: 0.3,
        mean_claim_cents: 180_000.0,
        deductible_cents: 0.0,
    };
    let nothing = RetainedLoss {
        mean_cents: 0,
        var95_cents: 0,
        cvar95_cents: 0,
    };
    assert_eq!(simulate(7, household, 10_000), nothing);
    assert_eq!(
        simulate(
            7,
            Household {
                deductible_cents: 50_000.0,
                ..household
            },
            0
        ),
        nothing
    );
}

#[test]
fn mean_retained_loss_is_close_to_the_closed_form() {
    // E[min(X, d)] = m (1 - e^(-d/m)) per claim, times the claim rate.
    let (rate, m, d) = (0.3_f64, 180_000.0_f64, 50_000.0_f64);
    let expected = rate * m * (1.0 - (-d / m).exp());
    let got = simulate(
        42,
        Household {
            claims_per_year: rate,
            mean_claim_cents: m,
            deductible_cents: d,
        },
        200_000,
    );
    #[allow(clippy::cast_precision_loss)]
    let relative_error = ((got.mean_cents as f64) - expected).abs() / expected;
    assert!(
        relative_error < 0.02,
        "mean {} vs {expected}",
        got.mean_cents
    );
}
