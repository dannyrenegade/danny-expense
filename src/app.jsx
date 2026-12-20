import { DataProvider } from './data.jsx';
import { useRoute, href } from './router.js';
import { useUpdate } from './pwa.js';
import { Icon, DialogHost, ToastHost } from './ui.jsx';
import { Home } from './screens/home.jsx';
import { Expenses } from './screens/expenses.jsx';
import { Lent, Person } from './screens/lent.jsx';
import { Savings, SourceDetail } from './screens/savings.jsx';
import { More, Backup, About } from './screens/more.jsx';
import { Income } from './screens/income.jsx';
import { Budgets, Categories } from './screens/categories.jsx';
import { Insights } from './screens/insights.jsx';
import { SortWithAi } from './screens/ai.jsx';
import { Assets } from './screens/assets.jsx';

const TABS = [
  ['/', 'home', 'Home'],
  ['/expenses', 'spend', 'Expenses'],
  ['/lent', 'lent', 'Lent'],
  ['/savings', 'savings', 'Savings'],
  ['/more', 'more', 'More'],
];

function pick(route) {
  const [first, second] = route.split('/').filter(Boolean);
  switch (first) {
    case undefined: return [<Home />, '/'];
    case 'expenses': return [<Expenses />, '/expenses'];
    case 'lent': return [second ? <Person key={second} personKey={second} /> : <Lent />, '/lent'];
    case 'savings': return [second ? <SourceDetail key={second} id={second} /> : <Savings />, '/savings'];
    case 'income': return [<Income />, '/more'];
    case 'budgets': return [<Budgets />, '/more'];
    case 'categories': return [<Categories />, '/more'];
    case 'insights': return [<Insights />, '/more'];
    case 'ai': return [<SortWithAi />, '/more'];
    case 'assets': return [<Assets />, '/'];
    case 'backup': return [<Backup />, '/more'];
    case 'about': return [<About />, '/more'];
    case 'more': return [<More />, '/more'];
    default: return [<Home />, '/'];
  }
}

function UpdateBanner() {
  const update = useUpdate();
  if (!update) return null;
  return (
    <div class="update-banner" role="status">
      <span>New version available</span>
      <button class="btn small light" onClick={() => update.apply()}>Reload</button>
    </div>
  );
}

function Shell() {
  const route = useRoute();
  const [screen, tab] = pick(route);
  return (
    <>
      <UpdateBanner />
      <main class="screen">{screen}</main>
      <nav class="tabbar" aria-label="Sections">
        {TABS.map(([path, icon, label]) => (
          <a href={href(path)} class={tab === path ? 'on' : ''} aria-current={tab === path ? 'page' : undefined} key={path}>
            <Icon name={icon} />
            <span>{label}</span>
          </a>
        ))}
      </nav>
      <DialogHost />
      <ToastHost />
    </>
  );
}

export function App() {
  return (
    <DataProvider>
      <Shell />
    </DataProvider>
  );
}
