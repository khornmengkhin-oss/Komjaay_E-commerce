export default function ProductCard({ product }) {
  return (
    <article className="section-card">
      <h2>{product.name}</h2>
      <p>{product.description}</p>
      {product.price != null && <p>${Number(product.price).toFixed(2)}</p>}
    </article>
  );
}
