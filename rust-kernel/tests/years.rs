//! Claim events of simulated years, for playing them back on the house.

use tarifkern_core::{ClaimEvent, Peril, simulate_years};

const WATER: Peril = Peril {
    claims_per_year: 0.4,
    mean_claim_cents: 220_000.0,
    shape: 1.2,
};
const FIRE: Peril = Peril {
    claims_per_year: 0.1,
    mean_claim_cents: 2_500_000.0,
    shape: 0.5,
};

#[test]
fn the_same_seed_gives_the_same_events_and_another_seed_others() {
    let run = |seed| simulate_years(seed, &[WATER, FIRE], 50);
    assert_eq!(run(7), run(7));
    assert_ne!(run(7), run(8));
    assert_ne!(run(7).len(), 0);
}

#[test]
fn events_are_in_order_and_inside_the_years_asked_for() {
    let events = simulate_years(3, &[WATER, FIRE], 200);
    assert!(
        events
            .windows(2)
            .all(|w| (w[0].year, w[0].day, w[0].peril) <= (w[1].year, w[1].day, w[1].peril))
    );
    assert!(
        events
            .iter()
            .all(|e| e.year < 200 && e.day < 365 && e.peril < 2 && e.claim_cents > 0)
    );
}

#[test]
fn the_number_of_claims_follows_the_rate() {
    let years = 20_000;
    let events = simulate_years(11, &[WATER, FIRE], years);
    let count = |peril| {
        f64::from(u32::try_from(events.iter().filter(|e| e.peril == peril).count()).unwrap())
    };
    for (peril, rate) in [(0, WATER.claims_per_year), (1, FIRE.claims_per_year)] {
        let expected = rate * f64::from(years);
        // Poisson: the standard deviation is the square root of the mean; four of them is generous.
        assert!(
            (count(peril) - expected).abs() < 4.0 * expected.sqrt(),
            "peril {peril}: {} vs {expected}",
            count(peril)
        );
    }
}

#[test]
fn the_mean_claim_follows_the_model() {
    let events = simulate_years(13, &[WATER], 40_000);
    let mean = events
        .iter()
        .map(|e| f64::from(u32::try_from(e.claim_cents).unwrap()))
        .sum::<f64>()
        / f64::from(u32::try_from(events.len()).unwrap());
    // Gamma(1.2): coefficient of variation 1/sqrt(1.2); 16,000 claims give a standard error under 1 %.
    assert!(
        (mean / WATER.mean_claim_cents - 1.0).abs() < 0.04,
        "mean {mean}"
    );
}

#[test]
fn an_unusable_peril_gives_no_events_but_keeps_the_numbering() {
    let broken = Peril {
        claims_per_year: f64::NAN,
        ..WATER
    };
    let events = simulate_years(5, &[broken, FIRE], 500);
    assert_ne!(events.len(), 0);
    assert!(events.iter().all(|e: &ClaimEvent| e.peril == 1));
}

#[test]
fn no_years_no_events() {
    assert_eq!(simulate_years(1, &[WATER], 0), vec![]);
    assert_eq!(simulate_years(1, &[], 10), vec![]);
}

/// The same events in the browser build: `frontend/tests/kernel.test.ts` checks this file too.
#[test]
fn events_match_the_shared_golden_values() {
    let golden: serde_json::Value = serde_json::from_str(include_str!("../golden.json")).unwrap();
    let cases = golden["years"].as_array().unwrap();
    assert_eq!(cases.len(), 2, "golden.json lost its year cases");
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
        let years = u32::try_from(case["years"].as_u64().unwrap()).unwrap();
        let got: Vec<[u64; 4]> = simulate_years(case["seed"].as_u64().unwrap(), &perils, years)
            .iter()
            .map(|e| {
                [
                    u64::from(e.year),
                    u64::from(e.day),
                    u64::from(e.peril),
                    e.claim_cents,
                ]
            })
            .collect();
        let want: Vec<[u64; 4]> = case["expected"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| [0, 1, 2, 3].map(|i| e[i].as_u64().unwrap()))
            .collect();
        assert_ne!(want.len(), 0);
        assert_eq!(got, want, "seed {}", case["seed"]);
    }
}
