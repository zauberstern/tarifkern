# Glossary

| Term | Meaning in this codebase |
|---|---|
| Hausrat | Household contents insurance |
| Wohngebäude | Residential building insurance |
| Privathaftpflicht (PHV) | Personal liability insurance |
| VersSt / FeuerschSt | Insurance tax / fire protection tax; together they form the statutory tax on a premium |
| Tax regime | One of `standard`, `hausrat`, `gebaeude`, `feuer`: fixes total rate and the split |
| Cents | Integer euro-cent amount; the only money type |
| Tariff | One carrier product at one tier (basis / komfort / premium) |
| Deductible menu | The discrete Selbstbeteiligung options a tariff actually sells |
| Unterversicherung (§ 75 VVG) | Sum insured below value; payouts are reduced proportionally |
| Unterversicherungsverzicht | Carrier waives that reduction if a minimum sum per m² is insured |
| Mehrfachversicherung (§ 78 VVG) | The same risk insured twice for the same period |
| Quote token | HMAC-signed, expiring representation of one priced quote |
| Binding attempt | One idempotent try to conclude a policy |
| Active policy | A bound contract with a validity period |
| Advisory chain | Hash-chained record of advice steps, modelled on § 61 VVG documentation |
| Skyline | Set of tariffs not dominated on all objectives |
| Rain class | Heavy-rain class per PLZ derived from KOSTRA-DWD-2020 (not ZÜRS) |
| Carrier | A simulated insurer with a fictional name |
| Visitor | An opaque random id in the `tk_visitor` cookie; owns its chaos switches, says nothing about the person |
| Chaos profile | The fault switches (carrier → slow / dirty / flaky) one visitor has on, carried with their searches; empty means a normal, shareable search |
