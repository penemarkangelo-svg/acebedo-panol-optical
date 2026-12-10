import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { DELIVERY_ADDRESS_FIELDS, loadDeliveryAddress, saveDeliveryAddress } from "../lib/deliveryAddress";

export default function AccountDeliveryAddress({ userId }) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!userId) return;
    let active = true;
    loadDeliveryAddress(userId).then(
      (address) => { if (active) setResult({ address }); },
      () => { if (active) setResult({ error: true }); },
    );
    return () => { active = false; };
  }, [userId, retry]);

  async function save(event) {
    event.preventDefault();
    if (!userId || saving || !draft) return;
    const address = Object.fromEntries(DELIVERY_ADDRESS_FIELDS.map(({ name }) => [name, (draft[name] || "").trim()]));
    if (DELIVERY_ADDRESS_FIELDS.some(({ name, maxLength }) => !address[name] || address[name].length > maxLength)) {
      setFormError("Complete all address fields before saving.");
      return;
    }

    setSaving(true);
    setFormError("");
    try {
      await saveDeliveryAddress(userId, address);
      setResult({ address });
      setDraft(null);
      toast.success("Delivery address saved.");
    } catch {
      setFormError("Could not save your delivery address. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const address = result?.address;

  return (
    <section className={`account-panel-card account-address-card${draft ? " account-address-card--editing" : ""}`}>
      <div>
        <h2>Delivery address</h2>
        <p>Your saved address fills in the delivery details at checkout.</p>
        {!draft && (result?.error ? <p role="alert">Could not load your delivery address.</p>
          : !result ? <p role="status">Loading delivery address…</p>
          : <span>{address ? DELIVERY_ADDRESS_FIELDS.map(({ name }) => address[name]).join(", ") : "No saved delivery address"}</span>)}
      </div>
      {result?.error ? (
        <button type="button" className="account-secondary-action" onClick={() => {
          setResult(null);
          setRetry((value) => value + 1);
        }}>Retry</button>
      ) : draft ? (
        <form onSubmit={save}>
          <div className="account-profile-fields">
            {DELIVERY_ADDRESS_FIELDS.map(({ name, label, maxLength, autoComplete }) => (
              <label key={name}>{label}
                <input name={name} value={draft[name] || ""} required disabled={saving}
                  maxLength={maxLength} autoComplete={autoComplete}
                  onChange={(event) => setDraft({ ...draft, [name]: event.target.value })} />
              </label>
            ))}
          </div>
          {formError && <p role="alert">{formError}</p>}
          <div className="account-form-actions">
            <button type="button" className="account-secondary-action" disabled={saving} onClick={() => {
              setDraft(null);
              setFormError("");
            }}>Cancel</button>
            <button type="submit" className="account-save-button" disabled={saving}>{saving ? "Saving…" : "Save address"}</button>
          </div>
        </form>
      ) : (
        <button type="button" className="account-secondary-action" disabled={!result} onClick={() => setDraft(address || {})}>
          {address ? "Edit address" : "Add address +"}
        </button>
      )}
    </section>
  );
}
