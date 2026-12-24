import { useEffect, useState } from "react";
import { registerSW } from "virtual:pwa-register";
import { t } from "./i18n";

/** The old version keeps running until the person accepts the new one. */
export function UpdateNotice() {
  const [apply, setApply] = useState<() => void>();
  useEffect(() => {
    const update = registerSW({ onNeedRefresh: () => setApply(() => () => void update(true)) });
  }, []);
  if (!apply) return null;
  return <div className="update" role="status">{t("A new version is ready.")} <button type="button" className="link" onClick={apply}>{t("Update now")}</button></div>;
}
