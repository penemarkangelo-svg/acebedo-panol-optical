const MODEL_BY_OVERLAY = {
  "557-cat-eye-elegance-blue": "557-cat-eye-elegance-blue",
  "gentleman-black": "gentleman-black",
  "gentleman-gray": "gentleman-gray",
  "model-violet": "model-violet",
  "nike-square-minimal-black": "nike-square-minimal-black",
  "nike-square-minimal-blue": "nike-square-minimal-blue",
  "paris-sample-rose-gold": "paris-sample-rose-gold",
  "starlight-aviator-black": "starlight-black",
};

const MODEL_BY_PRODUCT = {
  aviator: "starlight-black",
  cateyeelegance: "557-cat-eye-elegance-blue",
  ceaolise: "ce-aolise",
  coach: "coach",
  dior: "dior",
  fashion: "fashion",
  fashionlook: "fashion",
  gentlemonster: "gentle-monster",
  gucci: "gucci",
  hawkeye: "hawk-eye",
  maiershaeyewear: "maiersha-eyewear",
  maybach: "maybach",
  model: "model-violet",
  poloclub: "polo-club",
  qwerty: "starlight-black",
  rayban: "rayban",
  starlightqwerty: "starlight-black",
};

export const DEFAULT_TEMPLE_MODEL_PATH = "/ar/gentleman-black-demo.glb";

function normalizeName(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function catalogModelPath(product, color, overlayPath) {
  const overlayName = /^\/ar\/([a-z0-9-]+)-demo\.png$/.exec(overlayPath)?.[1];
  if (Object.hasOwn(MODEL_BY_OVERLAY, overlayName)) {
    return `/ar/${MODEL_BY_OVERLAY[overlayName]}-demo.glb`;
  }

  const name = normalizeName(product?.name);
  const shade = normalizeName(color?.color_name);
  let model = Object.hasOwn(MODEL_BY_PRODUCT, name) ? MODEL_BY_PRODUCT[name] : null;

  if (name === "gentleman") {
    model = /gray|grey|silver/.test(shade) ? "gentleman-gray" : "gentleman-black";
  } else if (name === "squareminimal") {
    model = shade.includes("blue") ? "nike-square-minimal-blue" : "nike-square-minimal-black";
  } else if (name === "paris" || name === "parissample" || (name === "sample" && Number(product.id) === 13)) {
    model = /silver|gray|grey/.test(shade) ? "paris-silver" : "paris-sample-rose-gold";
  }

  return model ? `/ar/${model}-demo.glb` : null;
}
