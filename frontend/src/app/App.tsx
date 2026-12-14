import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { Shell } from "../ui/Shell";
import { AssumptionsScreen } from "./AssumptionsScreen";
import { CheckoutScreen } from "./CheckoutScreen";
import { IntakeScreen } from "./IntakeScreen";
import { ReceiptScreen } from "./ReceiptScreen";
import { ResultsScreen } from "./ResultsScreen";
import { StatusScreen } from "./StatusScreen";
import { TariffScreen } from "./TariffScreen";
import { WalletScreen } from "./WalletScreen";

/** Development only: the house alone, to look at and to render stills from. Not in production builds. */
const HouseAtelier = import.meta.env.DEV ? lazy(() => import("./HouseAtelier")) : null;

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* The scaffold's self-check keeps its own full-width layout. */}
        <Route path="/status" element={<StatusScreen />} />
        {HouseAtelier === null ? null : (
          <Route
            path="/haus-atelier"
            element={
              <Suspense fallback={null}>
                <HouseAtelier />
              </Suspense>
            }
          />
        )}
        <Route
          path="*"
          element={
            <Shell>
              <Routes>
                <Route path="/" element={<IntakeScreen />} />
                <Route path="/vergleich" element={<ResultsScreen />} />
                <Route path="/tarif/:tariffId" element={<TariffScreen />} />
                <Route path="/abschluss" element={<CheckoutScreen />} />
                <Route path="/vertraege" element={<WalletScreen />} />
                <Route path="/beleg/:sessionId" element={<ReceiptScreen />} />
                <Route path="/annahmen" element={<AssumptionsScreen />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Shell>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
