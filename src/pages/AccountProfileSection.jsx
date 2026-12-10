import AccountMessage from "../components/AccountMessage";
import AccountSectionHeading from "../components/AccountSectionHeading";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { supabase } from "../lib/supabaseClient";
import { AccountSkeleton } from "../components/AccountLoading";
import AccountDeliveryAddress from "./AccountDeliveryAddress";

const splitName = (value = "") => {
  const [first_name = "", ...rest] = value.trim().split(/\s+/);
  return { first_name, last_name: rest.join(" ") };
};

function ProfileField({ title, loading, skeletonWidth, ...inputProps }) {
  return (
    <label>
      {title}
      {loading ? (
        <span className="account-skeleton-field">
          <AccountSkeleton width={skeletonWidth} />
        </span>
      ) : <input {...inputProps} />}
    </label>
  );
}

function OpticalRecordsCard({ recordCount, loading }) {
  return <section className="account-panel-card account-profile-subcard">
    <div className="account-subcard-heading"><div><h2>Optical records</h2><p>Your saved prescriptions, together in one place.</p></div></div>
    <div className="account-optical-row"><span className="account-optical-mark">Rx</span><div>{loading ? <AccountSkeleton width="9rem" /> : <strong>{recordCount === null ? "Prescription count unavailable" : recordCount ? `${recordCount} saved ${recordCount === 1 ? "record" : "records"}` : "No saved prescriptions"}</strong>}<span>Prescription records saved to your account</span></div></div>
    <Link to="/account/prescriptions" className="account-text-action account-optical-link">View records →</Link>
  </section>;
}

export default function AccountProfileSection({ user }) {
  const fallbackName = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "";
  const [form, setForm] = useState({ ...splitName(fallbackName), phone_number: "" });
  const [profileStatus, setProfileStatus] = useState("loading");
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [recordCount, setRecordCount] = useState(0);
  const [profileExists, setProfileExists] = useState(false);
  const profileLoading = !user || profileStatus === "loading";

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      setProfileStatus("loading");
      const [profileResult, recordsResult] = await Promise.allSettled([
        supabase.from("customer_profiles").select("first_name, last_name, phone_number").eq("user_id", user.id).maybeSingle(),
        supabase.from("prescription_records").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      ]);
      if (!active) return;
      if (profileResult.status === "rejected" || profileResult.value.error) {
        setProfileStatus("error");
        return;
      }
      const profile = profileResult.value.data;
      setProfileExists(Boolean(profile));
      if (profile) setForm({ first_name: profile.first_name || "", last_name: profile.last_name || "", phone_number: profile.phone_number || "" });
      const count = recordsResult.status === "fulfilled" && !recordsResult.value.error ? recordsResult.value.count : null;
      setRecordCount(count);
      setProfileStatus("ready");
    }
    if (user?.id) loadProfile();
    return () => { active = false; };
  }, [user?.id, retry]);

  const fullName = `${form.first_name} ${form.last_name}`.trim();
  const setField = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  const saveProfile = async (event) => {
    event.preventDefault();
    if (profileStatus !== "ready" || !user || saving) return;
    if (!form.first_name.trim() || !form.last_name.trim()) return toast.error("Enter your first and last name.");
    setSaving(true);
    const fields = {
      first_name: form.first_name.trim(), last_name: form.last_name.trim(), phone_number: form.phone_number.trim() || null,
    };
    if (!profileExists) {
      const { error: profileError } = await supabase.rpc("ensure_customer_profile", {
        p_first_name: fields.first_name, p_last_name: fields.last_name, p_phone_number: fields.phone_number,
      });
      if (profileError) {
        toast.error("Could not set up your customer profile. Try again.");
        setSaving(false);
        return;
      }
    }
    const { data: savedProfile, error } = await supabase.from("customer_profiles").update(fields)
      .eq("user_id", user.id).select("user_id").maybeSingle();
    if (error || !savedProfile) {
      toast.error(error?.message || "Your customer profile isn’t ready to update yet.");
      setSaving(false);
      return;
    }
    setProfileExists(true);
    const { error: authError } = await supabase.auth.updateUser({ data: { ...user.user_metadata, full_name: fullName } });
    if (authError) toast.error("Profile saved, but the account display name could not be refreshed.");
    else toast.success("Profile details saved.");
    setSaving(false);
  };

  return <>
    <AccountSectionHeading title="Personal details" description="Manage your name and contact details." />
    {profileStatus === "error" ? (
      <AccountMessage title="Could not load your profile" onRetry={() => setRetry((count) => count + 1)} />
    ) : (
      <div className="account-profile-content">
        {profileLoading && <p className="sr-only" role="status">Loading your profile…</p>}
        <form className="account-panel-card account-profile-details" onSubmit={saveProfile} aria-busy={profileLoading}>
          <div className="account-profile-fields">
            <ProfileField title="First name" name="first_name" value={form.first_name} onChange={setField} loading={profileLoading} skeletonWidth="6rem" required />
            <ProfileField title="Last name" name="last_name" value={form.last_name} onChange={setField} loading={profileLoading} skeletonWidth="8rem" required />
            <ProfileField title="Email address" value={user?.email || ""} loading={profileLoading} skeletonWidth="12rem" readOnly />
            <ProfileField title="Phone number" name="phone_number" type="tel" value={form.phone_number} onChange={setField} loading={profileLoading} skeletonWidth="9rem" placeholder="Add phone number" />
          </div>
          <div className="account-profile-form-footer"><button type="submit" className="account-save-button" disabled={saving || profileLoading}>{saving ? "Saving…" : "Save changes"}</button></div>
        </form>
        <OpticalRecordsCard recordCount={recordCount} loading={profileLoading} />
        {profileLoading || profileExists ? (
          <AccountDeliveryAddress key={user?.id} userId={profileLoading ? undefined : user?.id} />
        ) : (
          <section className="account-panel-card account-address-card">
            <div><h2>Delivery address</h2><p>Save your first and last name above to add a delivery address.</p></div>
          </section>
        )}
      </div>
    )}
  </>;
}
