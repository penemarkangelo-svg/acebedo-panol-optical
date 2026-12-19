import { getAvailableStock } from "./productInventory";

export function cartStockKey(productId, colorId) {
  return `${productId}:${colorId || ""}`;
}

export function cartItemStockKey(item) {
  return cartStockKey(item.id, item.selectedOptions?.productColorId);
}

export function getCartStockTotals(items) {
  const totals = new Map();
  for (const item of items) {
    const key = cartItemStockKey(item);
    totals.set(key, (totals.get(key) || 0) + Number(item.quantity));
  }
  return totals;
}

export function getCartStockLimits(products) {
  const limits = new Map();
  for (const product of products) {
    if (product.product_colors?.length) {
      for (const color of product.product_colors) {
        limits.set(cartStockKey(product.id, color.id), getAvailableStock(color));
      }
    } else {
      limits.set(cartStockKey(product.id), getAvailableStock(product));
    }
  }
  return limits;
}

export function cartExceedsStock(totals, limits) {
  return Array.from(totals).some(([key, quantity]) => quantity > (limits.get(key) ?? 0));
}

export function cartStockMessage(quantity) {
  if (quantity === 0) return "Out of stock.";
  return `Only ${quantity} available.`;
}
