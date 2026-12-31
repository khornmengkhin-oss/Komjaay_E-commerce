import { useEffect, useState } from "react";
import { getProducts } from "../../api/client.js";
import DropdownSelect from "../../components/DropdownSelect.jsx";
import ProductCard from "../../components/ProductCard.jsx";

export default function Catalog() {
  const [products, setProducts] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let ignoreResult = false;

    async function loadProducts() {
      try {
        const productList = await getProducts();

        if (!ignoreResult) {
          setProducts(productList);
        }
      } catch (requestError) {
        if (!ignoreResult) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Please try again.",
          );
        }
      } finally {
        if (!ignoreResult) {
          setIsLoading(false);
        }
      }
    }

    loadProducts();

    return () => {
      ignoreResult = true;
    };
  }, []);

  const categories = Array.from(
    new Set(products.map((product) => product.category).filter(Boolean)),
  ).sort((first, second) => first.localeCompare(second));

  const normalizedSearch = searchTerm.trim().toLowerCase();

  const filteredProducts = products.filter((product) => {
    const matchesName = product.name.toLowerCase().includes(normalizedSearch);
    const matchesCategory =
      selectedCategory === "" || product.category === selectedCategory;

    return matchesName && matchesCategory;
  });

  return (
    <main className="catalog-page">
      <section className="hero-banner" aria-labelledby="catalog-title">
        <div className="hero-copy">
          <h1 id="catalog-title">
            Drinks for your
            <br />
            everyday
          </h1>
          <p className="hero-description">
            Singles, cartons, pickup and delivery across Phnom Penh.
          </p>
          <a className="hero-button" href="#product-catalog">
            Shop drinks
          </a>
        </div>

        <div className="hero-visual">
          <img
            src="/images/komjaay-roselle-love-basket.jpg"
            alt="Roselle Love drink bottles packed in a woven bicycle basket"
            width="1080"
            height="720"
            fetchPriority="high"
          />
        </div>
      </section>

      <section
        className="product-section"
        id="product-catalog"
        aria-labelledby="products-title"
      >
        <div className="section-heading">
          <div className="catalog-heading-copy">
            <p className="catalog-recommendation-pill">
              <span aria-hidden="true">♥</span> Recommended for you
            </p>
            <h2 id="products-title">Shop drinks</h2>
          </div>
          <p className="section-heading__note">
            Choose a drink to view package sizes and prices.
          </p>
        </div>

        <div className="catalog-controls" id="catalog-controls">
          <label className="catalog-field catalog-field--search">
            <span className="field-label">Search drinks</span>
            <span className="search-input-wrap">
              <svg
                className="search-icon"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle cx="10.8" cy="10.8" r="6.6" />
                <path d="m16 16 4.2 4.2" />
              </svg>
              <input
                id="catalog-search"
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search by drink name"
              />
            </span>
          </label>

          <label className="catalog-field catalog-field--category">
            <span className="field-label">Category</span>
            <DropdownSelect
              id="category-filter"
              value={selectedCategory}
              onChange={setSelectedCategory}
              options={[
                { value: "", label: "All categories" },
                ...categories.map((category) => ({
                  value: category,
                  label: category,
                })),
              ]}
            />
          </label>
        </div>

        {isLoading && (
          <div className="catalog-message" role="status">
            <span className="loading-dot" aria-hidden="true" />
            Loading drinks…
          </div>
        )}

        {!isLoading && error && (
          <p className="catalog-message catalog-message--error" role="alert">
            We couldn’t load the catalog: {error}
          </p>
        )}

        {!isLoading && !error && (
          <>
            {filteredProducts.length > 0 ? (
              <div className="product-grid">
                {filteredProducts.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <span className="empty-state__icon" aria-hidden="true">
                  ⌕
                </span>
                <h3>
                  {products.length === 0
                    ? "The shelves are getting ready."
                    : "No drinks found."}
                </h3>
                <p>
                  {products.length === 0
                    ? "Please check back soon for our drink selection."
                    : "Try another name or choose a different category."}
                </p>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
