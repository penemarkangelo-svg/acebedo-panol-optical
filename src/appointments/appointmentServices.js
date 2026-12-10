import { supabase } from "../lib/supabaseClient";

export const APPOINTMENT_SERVICES = {
  consultation: "Consultation only",
  eyewear: "Consultation with eyewear purchase",
};

export async function getBookedAppointmentService(appointmentId) {
  const { data, error } = await supabase
    .from("appointment_service_choices")
    .select("service")
    .eq("appointment_id", appointmentId)
    .maybeSingle();
  // Bookings created before the service migration have no saved choice.
  const tableMissing = error?.code === "PGRST205" || error?.code === "42P01";
  return { service: data?.service ?? null, error: tableMissing ? null : error };
}
