import { getProductImageSource } from "../utils/productPresentation.js";
import { getProductImageFramingStyle } from "../utils/productImageFraming.js";

export default function ProductImage({ product, className = "" }) {
  const wrapperClassName = ["product-image", className].filter(Boolean).join(" ");

  return (
    <div className={wrapperClassName} aria-hidden="true">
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
  );
}
