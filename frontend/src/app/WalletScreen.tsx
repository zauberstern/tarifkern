import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { erasePerson, fetchWallet, type Wallet } from "../transport/binding";
import { PageTitle } from "../ui/Shell";
import { WalletView } from "../ui/WalletView";

const POLL_MS = 700;

export function WalletScreen() {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [erasing, setErasing] = useState(false);
  const reload = useRef<() => void>(() => undefined);

  // Reload until every attempt has reached BOUND or FAILED.
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (): void => {
      clearTimeout(timer);
      fetchWallet().then(
        (next) => {
          if (!live) {
            return;
          }
          setWallet(next);
          if (next.attempts.some((a) => a.status === "INITIATED" || a.status === "CARRIER_PENDING")) {
            timer = setTimeout(load, POLL_MS);
          }
        },
        () => {
          if (live) {
            timer = setTimeout(load, 3 * POLL_MS);
          }
        },
      );
    };
    reload.current = load;
    load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  const erase = () => {
    setErasing(true);
    erasePerson().then(
      () => {
        setErasing(false);
        reload.current();
      },
      () => setErasing(false),
    );
  };

  return (
    <>
      <PageTitle
        eyebrow={t("Verträge")}
        title={t("Ihre Verträge")}
        lead={t("Dieser Browser ist Ihr Zugang. Es gibt kein Konto und kein Passwort.")}
      />
      <WalletView
        loading={wallet === null}
        policies={(wallet?.policies ?? []).map((p) => ({
          ...p,
          receiptPath: p.advisorySession === null ? null : `/beleg/${p.advisorySession}`,
        }))}
        open={(wallet?.attempts ?? []).filter((a) => a.status !== "BOUND")}
        personOnFile={wallet?.personOnFile ?? false}
        erasing={erasing}
        onErase={erase}
      />
    </>
  );
}
