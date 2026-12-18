/** Text whose digits roll like a clock when it changes. Decorative: label the parent. */
export function Digits({ value }: { value: string }) {
  return (
    <span aria-hidden className="whitespace-nowrap">
      {[...value].map((ch, i) => {
        // Count from the right, so units keep their column when the number grows.
        const key = value.length - i;
        if (!/\d/.test(ch)) return <span key={`s${key}`}>{ch}</span>;
        return (
          <span key={key} className="digit">
            <b className="invisible font-[inherit]">0</b>
            <span style={{ transform: `translateY(-${Number(ch)}em)` }}>
              {Array.from({ length: 10 }, (_, d) => (
                <span key={d}>{d}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
