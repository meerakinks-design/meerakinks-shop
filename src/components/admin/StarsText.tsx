/** Étoiles en texte pour le back-office : « ★★★☆☆ », lues « 3 sur 5 ». */
export function StarsText({ value, label }: { value: number; label: string }) {
  return (
    <span className="stars-text" role="img" aria-label={`${label} : ${value} sur 5`}>
      <span aria-hidden="true">{'★'.repeat(value)}</span>
      <span aria-hidden="true" className="stars-text-off">{'☆'.repeat(5 - value)}</span>
    </span>
  );
}
