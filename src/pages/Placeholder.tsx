// Stand-in pages until each feature in the build order lands.
export function Placeholder({ title, note }: { title: string; note: string }) {
  return (
    <section className="page">
      <h1>{title}</h1>
      <p className="muted">{note}</p>
    </section>
  )
}
