import { usesVariantStock } from "./productTypes";

export function getAvailableStock(item) {
  return Math.max(0, Number(item.stock || 0) - Number(item.reserved_stock || 0));
}

export function getInventoryRows(products) {
  return products.flatMap((product) => {
    const colors = product.product_colors || [];
    if (usesVariantStock(product.type) && colors.length) {
      return colors.map((color) => {
        const onHand = Number(color.stock || 0);
        const reserved = Number(color.reserved_stock || 0);
        const available = getAvailableStock(color);
        const ownThreshold = color.low_stock_threshold;
        const threshold = ownThreshold ?? product.low_stock_threshold;
        return {
          id: `color-${color.id}`,
          product,
          color,
          onHand,
          reserved,
          available,
          threshold,
          thresholdSource: ownThreshold !== null && ownThreshold !== undefined
            ? "Variant set"
            : product.low_stock_threshold !== null && product.low_stock_threshold !== undefined
              ? "Inherited from product"
              : "Not set",
          status: available <= 0 ? "out" : threshold !== null && threshold !== undefined && available <= Number(threshold) ? "low" : "available",
        };
      });
    }

    const onHand = Number(product.stock || 0);
    const reserved = Number(product.reserved_stock || 0);
    const available = getAvailableStock(product);
    const threshold = product.low_stock_threshold;
    return [{
      id: `product-${product.id}`,
      product,
      color: null,
      onHand,
      reserved,
      available,
      threshold,
      thresholdSource: threshold === null || threshold === undefined ? "Not set" : "Product threshold",
      status: available <= 0 ? "out" : threshold !== null && threshold !== undefined && available <= Number(threshold) ? "low" : "available",
    }];
  });
}
