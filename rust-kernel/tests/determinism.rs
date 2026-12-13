use tarifkern_core::{Peril, RetainedLoss, SplitMix64, simulate_menu};

const BURGLARY: Peril = Peril {
    claims_per_year: 0.02,
    mean_claim_cents: 450_000.0,
    shape: 0.7,
};
const WATER: Peril = Peril {
    claims_per_year: 0.05,
    mean_claim_cents: 220_000.0,
    shape: 1.2,
};
const NOTHING: RetainedLoss = RetainedLoss {
    mean_cents: 0,
    var95_cents: 0,
    cvar95_cents: 0,
};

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
        let perils: Vec<Peril> = case["perils"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| Peril {
                claims_per_year: p[0].as_f64().unwrap(),
                mean_claim_cents: p[1].as_f64().unwrap(),
                shape: p[2].as_f64().unwrap(),
            })
            .collect();
        let deductibles: Vec<f64> = case["deductibles"]
            .as_array()
            .unwrap()
            .iter()
            .map(|d| d.as_f64().unwrap())
            .collect();
        let paths = u32::try_from(case["paths"].as_u64().unwrap()).unwrap();
        let got = simulate_menu(case["seed"].as_u64().unwrap(), &perils, &deductibles, paths);
        let want: Vec<RetainedLoss> = case["expected"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| RetainedLoss {
                mean_cents: e[0].as_u64().unwrap(),
                var95_cents: e[1].as_u64().unwrap(),
                cvar95_cents: e[2].as_u64().unwrap(),
            })
            .collect();
        assert!(got.len() >= 3, "a golden case should cover a menu");
        assert_eq!(got, want, "case {case}");
    }
}

#[test]
fn the_same_seed_gives_the_same_result_and_another_seed_a_different_one() {
    let menu = [15_000.0, 50_000.0];
    let run = |seed| simulate_menu(seed, &[BURGLARY, WATER], &menu, 20_000);
    assert_eq!(run(5), run(5));
    assert_ne!(run(5), run(6));
}

/// Every option of a menu sees the same simulated years, so options differ
/// only by the deductible and never by luck.
#[test]
fn an_option_is_valued_the_same_alone_or_as_part_of_a_menu() {
    let menu = [0.0, 15_000.0, 30_000.0, 50_000.0];
    let together = simulate_menu(11, &[BURGLARY, WATER], &menu, 20_000);
    for (i, deductible) in menu.iter().enumerate() {
        let alone = simulate_menu(11, &[BURGLARY, WATER], &[*deductible], 20_000);
        assert_eq!(alone, [together[i]]);
    }
}

#[test]
fn a_higher_deductible_never_lowers_what_the_household_retains() {
    let menu = [0.0, 15_000.0, 30_000.0, 50_000.0, 250_000.0];
    let losses = simulate_menu(7, &[BURGLARY, WATER], &menu, 20_000);
    assert_eq!(losses[0], NOTHING);
    for pair in losses.windows(2) {
        assert!(pair[1].mean_cents >= pair[0].mean_cents);
        assert!(pair[1].var95_cents >= pair[0].var95_cents);
        assert!(pair[1].cvar95_cents >= pair[0].cvar95_cents);
    }
    for loss in &losses {
        assert!(loss.cvar95_cents >= loss.var95_cents);
        assert!(loss.cvar95_cents >= loss.mean_cents);
    }
}

#[test]
fn nothing_to_simulate_retains_nothing() {
    assert_eq!(simulate_menu(1, &[WATER], &[50_000.0], 0), [NOTHING]);
    assert_eq!(simulate_menu(1, &[], &[50_000.0], 1_000), [NOTHING]);
    assert_eq!(simulate_menu(1, &[WATER], &[], 1_000), []);
}

/// Input from a browser can be anything: such perils and deductibles count
/// as absent instead of looping forever or producing NaN.
#[test]
fn unusable_input_counts_as_absent() {
    let broken = [
        Peril {
            claims_per_year: f64::NAN,
            ..WATER
        },
        Peril {
            claims_per_year: -1.0,
            ..WATER
        },
        Peril {
            claims_per_year: 0.0,
            ..WATER
        },
        Peril {
            mean_claim_cents: f64::INFINITY,
            ..WATER
        },
        Peril {
            mean_claim_cents: 0.0,
            ..WATER
        },
        Peril {
            shape: 0.0,
            ..WATER
        },
        Peril {
            shape: f64::NAN,
            ..WATER
        },
    ];
    assert_eq!(simulate_menu(3, &broken, &[50_000.0], 2_000), [NOTHING]);
    assert_eq!(
        simulate_menu(3, &[WATER], &[f64::NAN, -5.0], 2_000),
        [NOTHING, NOTHING]
    );
    // A rate beyond the cap is simulated at the cap, so it ends.
    let capped = Peril {
        claims_per_year: 1e12,
        ..WATER
    };
    let at_cap = Peril {
        claims_per_year: 50.0,
        ..WATER
    };
    assert_eq!(
        simulate_menu(3, &[capped], &[1_000.0], 200),
        simulate_menu(3, &[at_cap], &[1_000.0], 200)
    );
}
