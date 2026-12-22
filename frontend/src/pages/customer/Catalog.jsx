import { useEffect, useState } from "react";
import { getProducts } from "../../api/client.js";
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
          <p className="eyebrow">
            <span className="eyebrow__dash" aria-hidden="true" />
            Your neighborhood drink shop
          </p>
          <h1 id="catalog-title">
            Refresh your
            <br />
            everyday.
          </h1>
          <p className="hero-description">
            Discover the drinks you love, with clear prices for a single
            bottle or a carton.
          </p>
          <a className="hero-button" href="#product-catalog">
            Explore the catalog <span aria-hidden="true">↗</span>
          </a>

          <div className="hero-highlights" aria-label="Shop highlights">
            <span>Everyday favorites</span>
            <span>Single and carton options</span>
          </div>
        </div>

        <div className="hero-visual" aria-hidden="true">
          <span className="hero-orbit hero-orbit--large" />
          <span className="hero-orbit hero-orbit--small" />
          <span className="hero-spark hero-spark--one">✦</span>
          <span className="hero-spark hero-spark--two">✦</span>
          <div className="hero-can">
            <span className="hero-can__rim" />
            <span className="hero-can__logo">K</span>
            <span className="hero-can__label">
              GOOD
              <br />
              DRINKS
            </span>
            <span className="hero-can__bottom" />
          </div>
          <span className="hero-visual-note">A little refresh goes a long way</span>
        </div>
      </section>

      <section
        className="product-section"
        id="product-catalog"
        aria-labelledby="products-title"
      >
        <div className="section-heading">
          <div>
            <p className="eyebrow">Made for your day</p>
            <h2 id="products-title">Find your favorite</h2>
          </div>
          <p className="section-heading__note">
            Browse singles and cartons, all in one place.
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
            <select
              id="category-filter"
              value={selectedCategory}
              onChange={(event) => setSelectedCategory(event.target.value)}
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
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
            <div className="results-bar" role="status">
              <span>
                Showing <strong>{filteredProducts.length}</strong>{" "}
                {filteredProducts.length === 1 ? "drink" : "drinks"}
              </span>
              {selectedCategory && (
                <span className="active-filter">{selectedCategory}</span>
              )}
            </div>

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
