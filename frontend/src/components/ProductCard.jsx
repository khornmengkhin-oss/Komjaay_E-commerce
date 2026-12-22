const priceFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

function formatPrice(price) {
  const amount = Number(price);

  if (!Number.isFinite(amount)) {
    return "Price unavailable";
  }

  return priceFormatter.format(amount) + " ៛";
}

export default function ProductCard({ product }) {
  const options = product.options ?? [];
  const productDetails = (product.name || "") + " " + (product.category || "");
  const isWater = /water/i.test(productDetails);

  return (
    <article className="product-card">
      <div
        className={
          "product-art " +
          (isWater ? "product-art--water" : "product-art--cola")
        }
        aria-hidden="true"
      >
        <span className="product-art__halo" />
        <span className="product-art__bubble product-art__bubble--one" />
        <span className="product-art__bubble product-art__bubble--two" />
        <div className="product-art__drink">
          <span className="product-art__cap" />
          <span className="product-art__mark">K</span>
          <span className="product-art__label">REFRESH</span>
          <span className="product-art__detail">KOMJAAY</span>
        </div>
        <span className="product-art__caption">GOOD THINGS INSIDE</span>
      </div>

      <div className="product-card__body">
        <p className="product-category">{product.category}</p>
        <h3>{product.name}</h3>

        {product.description && (
          <p className="product-description">{product.description}</p>
        )}

        {options.length > 0 ? (
          <ul
            className="package-list"
            aria-label={product.name + " packaging options"}
          >
            {options.map((option) => (
              <li className="package-row" key={option.id}>
                <div className="package-details">
                  <p className="package-name">{option.name}</p>
                  <p className="package-size">
                    {option.package_size}{" "}
                    {option.package_size === 1 ? "unit" : "units"} per package
                  </p>
                  <p
                    className={
                      option.available
                        ? "availability availability--in-stock"
                        : "availability availability--out-of-stock"
                    }
                  >
                    {option.available
                      ? option.available_packages +
                        " package" +
                        (option.available_packages === 1 ? "" : "s") +
                        " available"
                      : "Out of stock"}
                  </p>
                </div>

                <p className="package-price">{formatPrice(option.price)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="no-options">No package options available.</p>
        )}
      </div>
    </article>
  );
}
