import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { getCartStockLimits } from "../utils/cartStock";

async function fetchCartStockLimits(productIds) {
  const { data, error } = await supabase
    .from("products")
    .select("id, stock, reserved_stock, product_colors!product_colors_product_id_fkey(id, stock, reserved_stock)")
    .in("id", productIds);
  if (error) throw error;
  return getCartStockLimits(data || []);
}

export function useCartStock(items, enabled = true) {
  const productIds = enabled ? [...new Set(items.map((item) => String(item.id)))].sort().join(",") : "";
  const [result, setResult] = useState(null);
  const requestRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!productIds) return null;
    const request = ++requestRef.current;
    try {
      const limits = await fetchCartStockLimits(productIds.split(","));
      if (request === requestRef.current) setResult({ productIds, status: "ready", limits });
      return limits;
    } catch {
      if (request === requestRef.current) setResult({ productIds, status: "error" });
      return null;
    }
  }, [productIds]);

  useEffect(() => {
    if (!productIds) return undefined;
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      ++requestRef.current;
      window.removeEventListener("focus", refresh);
    };
  }, [productIds, refresh]);

  return { ...(result?.productIds === productIds ? result : { status: "loading" }), refresh };
}
