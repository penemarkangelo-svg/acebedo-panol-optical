import { supabase } from "./supabaseClient";

export const DELIVERY_ADDRESS_FIELDS = [
  { name: "address", column: "delivery_street", label: "Address (house #, street)", maxLength: 200 },
  { name: "barangay", column: "delivery_barangay", label: "Barangay", maxLength: 80 },
  { name: "city", column: "delivery_city", label: "City / Municipality", maxLength: 80 },
  { name: "province", column: "delivery_province", label: "Province", maxLength: 80 },
  { name: "zip", column: "delivery_zip", label: "ZIP code", maxLength: 12, autoComplete: "postal-code" },
];

const columns = DELIVERY_ADDRESS_FIELDS.map(({ column }) => column).join(", ");

export async function loadDeliveryAddress(userId) {
  const { data, error } = await supabase.from("customer_profiles")
    .select(columns).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data?.delivery_street) return null;
  return Object.fromEntries(DELIVERY_ADDRESS_FIELDS.map(({ name, column }) => [name, data[column]]));
}

export async function saveDeliveryAddress(userId, address) {
  const values = Object.fromEntries(DELIVERY_ADDRESS_FIELDS.map(({ name, column }) => [column, address[name]]));
  const { data, error } = await supabase.from("customer_profiles")
    .update(values).eq("user_id", userId).select("user_id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("No customer profile was updated.");
}
