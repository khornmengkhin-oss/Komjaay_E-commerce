const priceFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api";

export function formatPrice(price) {
  const amount = Number(price);
  return Number.isFinite(amount)
    ? `${priceFormatter.format(amount)} ៛`
    : "Price unavailable";
}

export function getProductImageSource(product) {
  if (typeof product?.image_url === "string" && product.image_url.trim()) {
    const imageUrl = product.image_url.trim();
    if (imageUrl.startsWith("/")) {
      return /^https?:\/\//i.test(API_BASE_URL)
        ? new URL(imageUrl, API_BASE_URL).toString()
        : imageUrl;
    }
    if (/^https?:\/\//i.test(imageUrl)) return imageUrl;
  }

  const productDetails = `${product?.name ?? ""} ${product?.category ?? ""}`;
  const isWater = /water/i.test(productDetails);
  const isCola = /cola/i.test(product?.name ?? "");
  const isKomreuk = /kom.?reuk|kamreuk/i.test(product?.name ?? "");

  if (isWater) return "/images/komjaay-generic-water.png";
  if (isCola) return "/images/komjaay-generic-red-can.png";
  if (isKomreuk) return "/images/komjaay-komreuk-roselle-bottle.jpg";
  return "/images/komjaay-generic-can.png";
}

export function getProductUnitPrice(options = []) {
  const singleUnitOption = options.find(
    (option) => Number(option.package_size) === 1,
  );

  if (singleUnitOption) {
    return { price: Number(singleUnitOption.price), label: "Single unit" };
  }

  const perUnitPrices = options
    .map((option) => {
      const size = Number(option.package_size);
      const price = Number(option.price);
      return size > 0 && Number.isFinite(price) ? price / size : null;
    })
    .filter((price) => price !== null);

  return perUnitPrices.length > 0
    ? { price: Math.min(...perUnitPrices), label: "Per unit" }
    : null;
}

export function shortenDescription(description, limit = 72) {
  const text = (description ?? "").trim().replace(/\s+/g, " ");
  if (text.length <= limit) return text;

  const clipped = text.slice(0, limit - 1);
  const wordBoundary = clipped.lastIndexOf(" ");
  const excerpt = wordBoundary >= Math.floor(limit * 0.65)
    ? clipped.slice(0, wordBoundary)
    : clipped;

  return `${excerpt.trimEnd()}…`;
}
