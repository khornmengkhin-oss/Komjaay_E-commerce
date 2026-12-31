import {
  formatPrice,
  getProductImageSource,
  getProductUnitPrice,
  shortenDescription,
} from "../utils/productPresentation.js";
import { getProductImageFramingStyle } from "../utils/productImageFraming.js";

export default function ProductCard({ product }) {
  const unitPrice = getProductUnitPrice(product.options);
  const description = shortenDescription(product.description);

  return (
    <a
      className="product-card"
      href={`/products/${product.id}`}
      aria-label={`View ${product.name} and its package options`}
    >
      <div className="product-image" aria-hidden="true">
        <img
          src={getProductImageSource(product)}
          alt=""
          width="512"
          height="768"
          loading="lazy"
          decoding="async"
          style={getProductImageFramingStyle(product)}
        />
      </div>

      <div className="product-card__body">
        <h3>{product.name}</h3>
        <p className="product-description">
          {description || "See the package options and prices."}
        </p>
        <p className="product-unit-price">
          <span>{unitPrice?.label ?? "Unit price"}</span>
          <strong>{unitPrice ? formatPrice(unitPrice.price) : "Ask in store"}</strong>
        </p>
      </div>
    </a>
  );
}
