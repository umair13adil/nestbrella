import { newId } from "@nestbrella/vault";
import { useState } from "react";
import { useApp, useVault } from "../app-state";
import { Button, Field, Note, Screen } from "../components";
import { t } from "../i18n";
import { labelText, Qr } from "./Around";

export function Labels() {
  const vault = useVault();
  const { update, say } = useApp();
  const [name, setName] = useState("");
  return (
    <Screen title={t("Boxes and labels")} backTo="/supplies" sub={t("Print these, cut them out and stick one on each box.")}>
      <form className="row end no-print" onSubmit={(e) => {
        e.preventDefault();
        const label = name.trim();
        if (!label) return;
        update((v) => ({ ...v, containers: [...v.containers, { id: newId(), label, markerId: newId() }] }));
        setName("");
      }}>
        <Field label={t("New box")}><input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder={t("Hall cupboard")} /></Field>
        <Button kind="outline" type="submit">{t("Add")}</Button>
      </form>
      {vault.containers.length > 0 && <Button className="no-print" onClick={() => window.print()}>{t("Print labels")}</Button>}
      <div className="labels">
        {vault.containers.map((b) => (
          <div className="label-card" key={b.id}>
            <Qr text={labelText(b)} /><strong>{b.label}</strong>
            <button type="button" className="link no-print" aria-label={t("Remove {what}", { what: b.label })} onClick={() => {
              update((v) => ({ ...v, containers: v.containers.filter((c) => c.id !== b.id),
                inventory: v.inventory.map((i) => (i.containerId === b.id ? { ...i, containerId: undefined } : i)) }));
              say(t("Box removed. Its items are still on your shelf."));
            }}>{t("Remove")}</button>
          </div>
        ))}
      </div>
      <Note>{t("The code is a random number. A stranger who scans it learns nothing.")}</Note>
    </Screen>
  );
}
