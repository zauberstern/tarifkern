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

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* The scaffold's self-check keeps its own full-width layout. */}
        <Route path="/status" element={<StatusScreen />} />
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
