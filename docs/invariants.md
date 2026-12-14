# Invariants and the tests that hold them

Each line names a test file and a test in it. `scripts/tests/test_invariants_map.py` fails if a named test no longer exists, so this list cannot rot silently.

| Invariant | Test |
|---|---|
| INV-01 Money | `backend/tests/Unit/Domain/Shared/CentsTest.php::testNegativeAmountsCannotExist` |
| INV-01 Money | `backend/tests/Unit/Domain/Shared/CentsTest.php::testPlusRefusesToOverflow` |
| INV-02 Split-tax conservation | `backend/tests/Unit/Domain/Pricing/PremiumTaxTest.php::testNoCentIsCreatedOrLostForAnyPremium` |
| INV-02 Split-tax conservation | `backend/tests/Unit/Domain/Pricing/PremiumTaxTest.php::testMatchesHandComputedExamples` |
| INV-03 Deductible monotonicity | `backend/tests/Unit/Domain/Pricing/TariffSpecTest.php::testAMenuThatChargesMoreForAHigherDeductibleCannotExist` |
| INV-03 Deductible monotonicity | `backend/tests/Unit/Domain/Pricing/PricingKernelTest.php::testAHigherDeductibleNeverRaisesTheNetPremium` |
| INV-03 Deductible advice | `frontend/tests/deductibleAdvice.test.ts::claim-free years the higher deductible has paid for itself` |
| INV-04 Kernel determinism | `rust-kernel/tests/determinism.rs::simulation_matches_the_shared_golden_values` |
| INV-04 Kernel determinism | `rust-kernel/tests/statistics.rs::gamma_samples_have_the_mean_and_variance_of_the_distribution` |
| INV-04 Kernel determinism | `frontend/tests/kernel.test.ts::golden cases` |
| INV-05 Statutory trap flags | `backend/tests/Unit/Domain/Pricing/TrapAuditorTest.php::testFlagsExactlyTheTrapsThatApply` |
| INV-05 Renewal | `backend/tests/Integration/RenewalTest.php::testThe2027PremiumFollowsTheAdjustmentFactorAndCitesTheWording` |
| INV-06 Pareto soundness | `backend/tests/Unit/Domain/Advisory/ParetoSkylineRankerTest.php::testOnRandomMarketsTheFrontierIsSoundAndComplete` |
| INV-06 Pareto soundness | `backend/tests/Unit/Domain/Advisory/ParetoSkylineRankerTest.php::testMatchesTheSharedFixture` |
| INV-07 Quote integrity | `backend/tests/Unit/Domain/Binding/TokensTest.php::testChangingAnyCharacterOfTheBodyBreaksTheSignature` |
| INV-07 Quote integrity | `backend/tests/Integration/BindingTest.php::testAQuoteThatWasChangedExpiredOrNoLongerAddsUpIsPriceDrift` |
| INV-07 § 78 guard | `backend/tests/Integration/StackTest.php::testOverlappingActivePoliciesAreRejectedByTheDatabase` |
| INV-07 § 78 guard | `backend/tests/Integration/BindingTest.php::testAnotherLineOrAnotherAddressIsNotDoubleInsurance` |
| INV-08 Exactly-once binding | `backend/tests/Integration/BindingTest.php::testTheSameKeyWithADifferentBodyIsAConflict` |
| INV-08 Exactly-once binding | `backend/tests/Integration/BindingTest.php::testWhenTwoAttemptsForTheSameRiskRaceTheLedgerLetsExactlyOneThrough` |
| INV-08 Exactly-once binding | `backend/tests/Integration/BindingTest.php::testAWorkerWhoseLeaseRanOutCannotOverwriteTheWorkerThatTookOver` |
| INV-08 Exactly-once binding | `backend/tests/Integration/BindingTest.php::testAfterFiveFailuresTheAttemptFailsAndANewAttemptForTheSameRiskStillWorks` |
| INV-09 Advisory hash chain | `backend/tests/Unit/Domain/Advisory/AdvisoryChainTest.php::testAnyChangeIsFoundAtTheEventWhereItWasMade` |
| INV-09 Advisory hash chain | `backend/tests/Integration/AdvisoryRecordTest.php::testAChangeMadeDirectlyInTheDatabaseIsReportedWhereItWasMade` |
| INV-09 Advisory hash chain | `frontend/tests/chainVerify.test.ts::finds a change in any field at the event where it was made` |
| INV-10 Grounded clause verdicts | `backend/tests/Unit/Domain/Rules/VerdictVerifierTest.php::testAnUnsoundVerdictIsRefused` |
| INV-10 Grounded clause verdicts | `backend/tests/Integration/ClauseProverTest.php::testGoldenCase` |
| INV-10 Grounded clause verdicts | `backend/tests/Integration/ClauseProverTest.php::testAVerdictIsRefusedWhenAClauseNoLongerSaysWhatTheRuleRestsOn` |
| INV-11 Input sanity | `backend/tests/Unit/Domain/Pricing/RiskProfileTest.php::testOutOfRangeInputsCannotBecomeARiskProfile` |
| INV-11 Input sanity | `backend/tests/Unit/Domain/Shared/PlzTest.php::testRejectsEverythingElse` |
| INV-11 Worker isolation | `backend/tests/Integration/WorkerIsolationTest.php::testTwoHundredRequestsThroughOneKernelShareNoState` |
| INV-12 Erasure | `backend/tests/Integration/BindingTest.php::testErasingThePersonLeavesContractsAndKeepsNoPersonalDataAnywhereElse` |
| INV-12 Erasure | `backend/tests/Integration/BindingTest.php::testTheBindDecisionGoesOnTheAdvisoryRecordAndSurvivesErasure` |

For TypeScript and Playwright files the name after `::` is a word that must occur in a test title.
