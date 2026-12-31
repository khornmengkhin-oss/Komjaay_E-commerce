import {
  formatPrice,
  getProductUnitPrice,
  shortenDescription,
} from "../utils/productPresentation.js";
import ProductImage from "./ProductImage.jsx";

export default function ProductCard({ product }) {
  const unitPrice = getProductUnitPrice(product.options);
  const description = shortenDescription(product.description);

  return (
    <a
      className="product-card"
      href={`/products/${product.id}`}
      aria-label={`View ${product.name} and its package options`}
    >
      <ProductImage product={product} />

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
