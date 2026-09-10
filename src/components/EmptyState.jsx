export function EmptyState({ title, body, action }) {
  return (
    <section className="empty-card">
      <h2>{title}</h2>
      <p>{body}</p>
      {action}
    </section>
  );
}
