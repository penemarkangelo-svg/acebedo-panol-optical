const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const axisCurrency = new Intl.NumberFormat("en-PH", {
  style: "currency", currency: "PHP", notation: "compact", maximumFractionDigits: 2,
});
const number = new Intl.NumberFormat("en-PH");
const dailyLabel = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
const monthlyLabel = new Intl.DateTimeFormat("en-PH", { month: "short", timeZone: "Asia/Manila" });

const CATEGORY_COLORS = {
  eyeglasses: "#17684f",
  sunglasses: "#975214",
  accessory: "#315bbe",
  eyedrops: "#a0376a",
  uncategorized: "#60646c",
};

function getScale(maximum) {
  const interval = maximum ? Math.max(maximum / 4, 0.01) : 1;
  const magnitude = 10 ** Math.floor(Math.log10(interval));
  const step = [1, 2, 2.5, 5, 10].find((size) => size * magnitude >= interval) * magnitude;
  return Array.from({ length: 5 }, (_, index) => index * step);
}

function SalesPanel({ id, title, description, loading, sales, children }) {
  return (
    <section className="apo-super-panel" aria-labelledby={id} aria-busy={loading}>
      <header><h2 id={id}>{title}</h2><p>{description}</p></header>
      {loading ? <p className="apo-super-empty" role="status">Loading product sales.</p>
        : !sales ? <p className="apo-super-empty">Product sales are unavailable for this period.</p>
          : sales.products.length === 0 ? <p className="apo-super-empty">No product sales in this period.</p>
            : children}
    </section>
  );
}

function CategoryBars({ categories }) {
  const ranked = [...categories].sort((a, b) => b.amount - a.amount);
  const ticks = getScale(ranked[0].amount);
  const maximum = ticks.at(-1);

  return (
    <div className="apo-category-bars">
      <ul>
        {ranked.map(({ value, label, amount }) => (
          <li key={value}>
            <div className="apo-category-bar-label"><span>{label}</span><strong>{currency.format(amount)}</strong></div>
            <div className="apo-category-bar-track" aria-hidden="true">
              <span style={{ width: `${amount / maximum * 100}%`, backgroundColor: CATEGORY_COLORS[value] }} />
            </div>
          </li>
        ))}
      </ul>
      <div className="apo-category-bar-axis" aria-hidden="true">
        {ticks.map((tick, index) => <span key={index} style={{ left: `${index * 25}%` }}>{axisCurrency.format(tick)}</span>)}
      </div>
    </div>
  );
}

function CategoryTrend({ categories, periods, byMonth }) {
  const formatter = byMonth ? monthlyLabel : dailyLabel;
  const ticks = getScale(Math.max(...categories.flatMap(({ values }) => values)));
  const maximum = ticks.at(-1);
  const lastIndex = periods.length - 1;
  const labelCount = Math.min(periods.length, 5);
  const labels = Array.from({ length: labelCount }, (_, index) => Math.round(index * lastIndex / (labelCount - 1 || 1)));
  const x = (index) => lastIndex ? index / lastIndex * 100 : 50;
  const y = (amount) => 100 - amount / maximum * 100;

  return (
    <>
      <ul className="apo-category-legend">
        {categories.map(({ value, label }) => (
          <li key={value}>
            <span className="apo-category-swatch" style={{ backgroundColor: CATEGORY_COLORS[value] }} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
      <div className="apo-category-trend" aria-hidden="true">
        <div className="apo-category-trend-axis">
          {ticks.map((tick, index) => <span key={index} style={{ top: `${y(tick)}%` }}>{axisCurrency.format(tick)}</span>)}
        </div>
        <div className="apo-category-trend-plot">
          {ticks.slice(1).map((tick, index) => <i key={index} style={{ top: `${y(tick)}%` }} />)}
          {lastIndex ? (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
              {categories.map(({ value, values }) => (
                <polyline key={value} points={values.map((amount, index) => `${x(index)},${y(amount)}`).join(" ")}
                  fill="none" stroke={CATEGORY_COLORS[value]} strokeWidth="2.5" strokeLinecap="round"
                  strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              ))}
            </svg>
          ) : categories.map(({ value, values }) => (
            <b key={value} style={{ top: `${y(values[0])}%`, backgroundColor: CATEGORY_COLORS[value] }} />
          ))}
        </div>
        <div className="apo-category-trend-dates">
          {labels.map((index, position) => (
            <span key={index} className={labelCount > 3 && position % 2 === 1 && index !== lastIndex ? "is-secondary" : undefined}
              style={{ left: `${x(index)}%` }}>{formatter.format(periods[index].date)}</span>
          ))}
        </div>
      </div>
      <details className="apo-category-values">
        <summary>View category sales values</summary>
        <div className="apo-super-table-wrap" role="region" aria-label="Category sales values" tabIndex={0}>
          <table className="apo-super-table apo-report-table">
            <thead><tr>
              <th scope="col">{byMonth ? "Month" : "Date"}</th>
              {categories.map(({ value, label }) => <th scope="col" key={value}>{label}</th>)}
            </tr></thead>
            <tbody>{periods.map(({ key, date }, index) => (
              <tr key={key}>
                <th scope="row"><time dateTime={key}>{formatter.format(date)}</time></th>
                {categories.map(({ value, values }) => <td key={value}>{currency.format(values[index])}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export default function SuperAdminSalesReports({ sales, periods, byMonth, loading }) {
  const panelState = { sales, loading };
  return (
    <>
      <SalesPanel id="apo-report-items" title="Sales per item" description="Ranked by product sales. Categories follow the current catalog." {...panelState}>
        {sales && <div className="apo-super-table-wrap apo-report-items" role="region" aria-labelledby="apo-report-items" tabIndex={0}>
          <table className="apo-super-table apo-report-table">
            <thead><tr><th scope="col">Product</th><th scope="col">Category</th><th scope="col">Units sold</th><th scope="col">Product sales</th></tr></thead>
            <tbody>{sales.products.map(({ key, name, category, units, amount }) => (
              <tr key={key}>
                <th scope="row">{name}</th><td>{category}</td><td>{number.format(units)}</td><td>{currency.format(amount)}</td>
              </tr>
            ))}</tbody>
            <tfoot><tr><th scope="row" colSpan={2}>Total</th><td>{number.format(sales.units)}</td><td>{currency.format(sales.total)}</td></tr></tfoot>
          </table>
        </div>}
      </SalesPanel>
      <SalesPanel id="apo-report-category-sales" title="Sales by category" description="Product sales in Philippine pesos for the selected period." {...panelState}>
        <CategoryBars categories={sales?.categories} />
      </SalesPanel>
      <SalesPanel id="apo-report-category-trend" title="Category sales over time" description={`${byMonth ? "Monthly" : "Daily"} product sales in Philippine pesos, by payment date.`} {...panelState}>
        <CategoryTrend categories={sales?.categories} periods={periods} byMonth={byMonth} />
      </SalesPanel>
    </>
  );
}
