import { useData } from '../data.jsx';
import { totalAssets, formatPKR } from '../logic.js';
import { Header, Money, Empty, Icon } from '../ui.jsx';
import { href } from '../router.js';

const personPath = (name) => '/lent/' + encodeURIComponent(name.trim().toLowerCase());

// Total assets: money in hand (savings) + money others still owe you.
export function Assets() {
  const { sources, loans, repayments } = useData();
  const a = totalAssets(sources, loans, repayments);
  const pct = (n) => (a.total > 0 ? Math.round((n / a.total) * 100) : 0);

  return (
    <>
      <Header title="Total assets" back={href('/')} />
      <section class="card hero">
        <p class="label">Everything you own</p>
        <p class="big" data-testid="assets-total"><Money n={a.total} /></p>
        {a.total > 0 && (
          <div class="split-bar" role="img" aria-label={`${pct(a.inHand)}% in hand, ${a.property ? pct(a.property) + '% property, ' : ''}${pct(a.owed)}% owed to you`}>
            <span class="in-hand" style={{ width: pct(a.inHand) + '%' }} />
            {a.property > 0 && <span class="property" style={{ width: pct(a.property) + '%' }} />}
            <span class="owed" style={{ width: pct(a.owed) + '%' }} />
          </div>
        )}
        <p class="muted">
          <span class="nowrap"><span class="dot in-hand" /> In hand {formatPKR(a.inHand)}</span>
          {a.property > 0 && <> · <span class="nowrap"><span class="dot property" /> Property {formatPKR(a.property)}</span></>}
          {' · '}<span class="nowrap"><span class="dot owed" /> Owed to you {formatPKR(a.owed)}</span>
        </p>
      </section>

      {a.total === 0 && <Empty title="Nothing here yet">Add your bank accounts and wallets in Savings, and money you lent in Lent.</Empty>}

      <section class="group">
        <h3 class="group-head"><span>In hand (savings)</span><Money n={a.inHand} /></h3>
        <div class="list">
          {a.types.map((t) => (
            <a class="row" href={href('/savings')} key={t.id}>
              <span class="row-main"><span class="row-title">{t.label}</span></span>
              <Money n={t.value} class="row-amount" />
            </a>
          ))}
          {a.types.length === 0 && <a class="row" href={href('/savings')}><span class="row-main"><span class="row-title">Add a savings source</span></span><Icon name="next" size={18} /></a>}
        </div>
      </section>

      {a.properties.length > 0 && (
        <section class="group">
          <h3 class="group-head"><span>Property</span><Money n={a.property} /></h3>
          <div class="list">
            {a.properties.map((p) => (
              <a class="row" href={href('/savings/' + p.id)} key={p.id}>
                <span class="row-main">
                  <span class="row-title">{p.name}</span>
                  {p.platform && <span class="row-sub">{p.platform}</span>}
                </span>
                <Money n={p.value} class="row-amount" />
              </a>
            ))}
          </div>
        </section>
      )}

      <section class="group">
        <h3 class="group-head"><span>Owed to you (not in hand yet)</span><Money n={a.owed} /></h3>
        <div class="list">
          {a.people.map((p) => (
            <a class="row" href={href(personPath(p.person))} key={p.key}>
              <span class="row-main"><span class="row-title">{p.person}</span></span>
              <Money n={p.owed} class="row-amount" />
            </a>
          ))}
          {a.people.length === 0 && <p class="row muted">Nobody owes you money.</p>}
        </div>
      </section>
      <p class="footnote">Savings is money in your bank and wallets. Property counts at the worth you last entered. Money you lent is counted here, but not in Savings, until it is paid back.</p>
    </>
  );
}
